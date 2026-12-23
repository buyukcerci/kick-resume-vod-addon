// Kick VOD "kaldığın yerden devam" içerik betiği.
// Kick tek sayfalık (SPA) bir uygulama olduğu için URL değişimlerini izler,
// VOD sayfasında oynatıcıyı bulur, kayıtlı konuma sarar ve ilerlemeyi kaydeder.
(() => {
  "use strict";

  const VOD_PATH_RE = /^\/([^/]+)\/videos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
  const KEY_PREFIX = "vod:";
  // Kullanıcı ayarları (common.js): popup'taki ayarlar ekranından değişir, anında uygulanır.
  let cfg = { ...DEFAULT_SETTINGS };
  const settingsReady = loadSettings().then((s) => { cfg = s; }).catch(() => {});
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[SETTINGS_KEY]) cfg = sanitizeSettings(changes[SETTINGS_KEY].newValue);
    });
  } catch { /* yok say */ }

  const SAVE_EVERY_MS = 5000;     // oynarken kaç ms'de bir kaydedilsin
  const RESTORE_WINDOW_MS = 10000;// oynatıcı konumu sıfırlarsa bu süre boyunca tekrar sarılır
  const UNMUTE_WINDOW_MS = 12000; // oynatıcı sesi tekrar kapatırsa bu süre boyunca yeniden aç
  const USER_INPUT_MS = 1500;     // bir olay, kullanıcı girdisinden bu kadar sonra gelirse kullanıcınındır
  const DRAG_MAX_MS = 30000;      // bırakma olayı kaçarsa sürükleme en geç bu kadar sonra bitmiş sayılır

  let session = null;
  let lastHref = "";
  let lastUserInput = 0;
  let pointerDownAt = 0;    // fare/parmak basılıysa basıldığı an, değilse 0
  // Kullanıcı sesi kendisi kapattı. VOD'a değil sayfaya bağlı: başka VOD'a geçince de
  // geçerli, kullanıcı sesi kendisi açana kadar dokunma.
  let userMuted = false;
  // Önceki VOD'un oynatıcısı: kaynağı değişmeden yeni VOD'a bağlanmasın.
  let staleVideo = null; // { el, src, dur, vodId }
  // Son ayrılan VOD'un oynatıcısı (serbest bırakıldıktan sonra da tutulur):
  // aynı öğe aynı kaynak ve süreyle hâlâ eski VOD'u taşıyor olabilir.
  let retiredVideo = null; // { el, src, dur, vodId } — vodId: öğedeki içeriğin ait olduğu VOD
  // Aynı VOD'un süresi yükleme sırasında birkaç saniye oynayabiliyor (ör. 20440 → 20410);
  // eski içerikten ayırmak için süre en az bu kadar farklı olmalı.
  const SAME_DURATION_TOLERANCE_SEC = 120;
  const FRESH_EVENTS = ["emptied", "loadstart", "loadedmetadata"]; // durationchange güvenilir değil
  const STALE_MAX_MS = 4000; // oynatıcı aynı öğe+kaynağı yeniden kullansa bile en geç bu kadar sonra bağlan

  // ---------- yardımcılar ----------

  const fmt = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  };

  const extAlive = () => {
    try { return !!chrome.runtime?.id; } catch { return false; }
  };

  // Videonun kaynağını tanımlayan değer. Kick, Media Source'u worker'dan srcObject
  // (MediaSourceHandle) olarak bağladığı için currentSrc boş olabilir; nesne kimliği kullanılır.
  const srcKey = (v) => v.currentSrc || v.srcObject || null;

  // Kaydırıcıyı sürüklemek uzun sürebilir: basılı tutulduğu sürece olaylar kullanıcınındır.
  const holdingPointer = () => pointerDownAt > 0 && Date.now() - pointerDownAt < DRAG_MAX_MS;
  const recentUserInput = () => holdingPointer() || Date.now() - lastUserInput < USER_INPUT_MS;

  // Tarayıcı sesli oynatmaya izin veriyor mu? Her tuş etkileşim sayılmaz (ör. Escape).
  const canPlaySound = () => !!navigator.userActivation?.hasBeenActive;

  async function getEntry(vodId) {
    if (!extAlive()) return null;
    try {
      const key = KEY_PREFIX + vodId;
      const res = await chrome.storage.local.get(key);
      return res[key] || null;
    } catch { return null; }
  }

  async function setEntry(vodId, entry) {
    if (!extAlive()) return;
    try {
      await chrome.storage.local.set({ [KEY_PREFIX + vodId]: entry });
    } catch { /* eklenti yeniden yüklendiyse sessizce geç */ }
  }

  async function pruneIfNeeded() {
    if (!extAlive()) return;
    try { await pruneEntries(); } catch { /* yok say */ }
  }

  function parseVod(url) {
    const u = new URL(url);
    const m = u.pathname.match(VOD_PATH_RE);
    if (!m) return null;
    return { channel: decodeURIComponent(m[1]), vodId: m[2].toLowerCase(), url: u.origin + u.pathname };
  }

  // Bu oturum hâlâ adres çubuğundaki VOD mu?
  const isCurrent = (s) => session === s && parseVod(location.href)?.vodId === s.vodId;

  // Sayfadaki asıl oynatıcıyı bul: kaynağı olan, görünür, en büyük <video>.
  // Önceki VOD'un hâlâ eski kaynağı oynatan oynatıcısı atlanır.
  function findMainVideo() {
    let best = null;
    let bestArea = 0;
    for (const v of document.querySelectorAll("video")) {
      const key = srcKey(v);
      if (!key) continue;
      // Öğe hâlâ önceki bir VOD'un içeriğini taşıyorsa atla; o VOD'a geri dönüldüyse atlama.
      if (staleVideo && v === staleVideo.el && key === staleVideo.src &&
          staleVideo.vodId !== session?.vodId) continue;
      const r = v.getBoundingClientRect();
      const area = r.width * r.height;
      if (r.width < 200 || r.height < 100) continue;
      if (area > bestArea) { best = v; bestArea = area; }
    }
    return best;
  }

  // Sekme başlığından VOD başlığını çıkar; işe yaramazsa boş döner.
  function readTitle() {
    const og = document.querySelector('meta[property="og:title"]')?.content;
    let t = (document.title || og || "").trim();
    // Kick biçimi: "Yayın başlığı - Kanal VOD on KICK"
    t = t.replace(/\s+[-|–]\s+[^-|–]*\bVOD on KICK\s*$/i, "")
         .replace(/\s*(?:\bon|[-|–])\s*KICK\s*$/i, "").trim();
    if (!t || /^kick$/i.test(t)) return "";
    return t.slice(0, 300);
  }

  // ---------- bildirim (toast) ----------

  function removeToast() {
    document.getElementById("kvr-toast")?.remove();
  }

  function showToast(text, actionLabel, onAction) {
    removeToast();
    const box = document.createElement("div");
    box.id = "kvr-toast";
    Object.assign(box.style, {
      position: "fixed", left: "50%", bottom: "32px", transform: "translateX(-50%)",
      zIndex: "2147483647", display: "flex", alignItems: "center", gap: "12px",
      padding: "10px 14px", borderRadius: "10px", background: "rgba(14,14,16,.94)",
      color: "#fff", font: "500 14px/1.3 system-ui, sans-serif",
      boxShadow: "0 6px 24px rgba(0,0,0,.45)", border: "1px solid #53fc18",
      transition: "opacity .3s", opacity: "1",
    });
    const span = document.createElement("span");
    span.textContent = text;
    box.appendChild(span);
    if (actionLabel) {
      const btn = document.createElement("button");
      btn.textContent = actionLabel;
      Object.assign(btn.style, {
        background: "#53fc18", color: "#000", border: "0", borderRadius: "6px",
        padding: "6px 10px", font: "600 13px system-ui, sans-serif", cursor: "pointer",
      });
      btn.addEventListener("click", () => { box.remove(); onAction(); });
      box.appendChild(btn);
    }
    document.body.appendChild(box);
    setTimeout(() => { box.style.opacity = "0"; }, 7000);
    setTimeout(() => box.remove(), 7400);
  }

  // ---------- oturum ----------

  function startSession(info, initialLoad) {
    session = {
      ...info,
      video: null,
      videoSrc: null,
      listeners: [],
      entry: null,
      entryLoaded: false,
      title: "",
      titleAtStart: document.title,
      initialLoad,         // sayfa doğrudan bu VOD'la açıldıysa başlık zaten doğrudur
      ready: false,        // true olunca ilerleme kaydedilebilir
      restoring: false,
      restoreTarget: 0,
      restoreStartedAt: 0,
      restoreUntil: 0,
      reachedAt: 0,
      lastGood: null,      // bu VOD'a ait olduğu doğrulanmış son konum { pos, dur }
      lastSave: 0,
      soundUntil: 0,       // otomatik ses açma bu zamana kadar denenir
      pendingUnmute: false,// tarayıcı izin vermediyse ilk etkileşimde açılacak
      seen: document.visibilityState === "visible", // sekme bu VOD'da en az bir kez öne geldi mi
      attachedAt: 0,
      awaitFreshMeta: false, // eski VOD'un oynatıcısına bağlandıysa yeni metadata beklenir
      toastShown: false,
    };
    const s = session;
    Promise.all([getEntry(info.vodId), settingsReady]).then(([entry]) => {
      if (session !== s) return;
      s.entry = entry;
      s.entryLoaded = true;
      tick();
    });
  }

  function endSession() {
    const s = session;
    if (!s) return;
    // Adres değişmiş olabilir; videoyu okumadan, son doğrulanmış konumu kaydet.
    saveNow(true);
    removeToast();
    if (s.video) {
      // Bu oturum hâlâ eski içeriği bekliyorduysa öğedeki içerik bu VOD'un değil, öncekinindir.
      const owner = s.awaitFreshMeta && retiredVideo ? retiredVideo.vodId : s.vodId;
      markStale(s.video, s.videoSrc, s.video.duration, owner);
    }
    detachVideo();
    session = null;
  }

  // Önceki VOD'un oynatıcısını, yeni içerik yüklediğine dair bir işaret gelene
  // ya da kısa bir süre geçene kadar atla. (Oynatıcı aynı <video> ve aynı kaynak
  // nesnesiyle yeni VOD'u yüklerse eklentinin hiç bağlanmaması önlenir.)
  function markStale(el, src, dur, vodId) {
    const stale = { el, src, dur, vodId };
    staleVideo = stale;
    retiredVideo = stale;
    const release = () => {
      if (staleVideo === stale) staleVideo = null;
      for (const ev of FRESH_EVENTS) el.removeEventListener(ev, release);
    };
    for (const ev of FRESH_EVENTS) el.addEventListener(ev, release);
    setTimeout(release, STALE_MAX_MS);
  }

  function detachVideo() {
    const s = session;
    if (!s?.video) return;
    for (const [ev, fn] of s.listeners) s.video.removeEventListener(ev, fn);
    s.listeners = [];
    s.video = null;
    s.videoSrc = null;
  }

  function attachVideo(video) {
    const s = session;
    s.video = video;
    s.videoSrc = srcKey(video);
    s.attachedAt = Date.now();
    if (staleVideo?.el === video) staleVideo = null;
    // Önceki VOD'un hâlâ aynı kaynağı taşıyan oynatıcısına bağlandıysak (ör. yavaş
    // bağlantıda 4 sn'lik süre doldu), yeni VOD'un metadata'sı gelene kadar karar verme.
    // Aynı VOD'a geri dönüldüyse (öğede zaten bu VOD varsa) bekleme.
    s.awaitFreshMeta = !!retiredVideo && retiredVideo.el === video &&
      srcKey(video) === retiredVideo.src && retiredVideo.vodId !== s.vodId;
    const freshMeta = () => { s.awaitFreshMeta = false; tryRestore(); };
    const on = (ev, fn) => { video.addEventListener(ev, fn); s.listeners.push([ev, fn]); };

    on("timeupdate", () => {
      if (!track(s)) return;
      if (Date.now() - s.lastSave >= SAVE_EVERY_MS) saveNow();
    });
    on("pause", () => { if (track(s)) saveNow(); });
    on("seeking", () => {
      // Sarma sürerken kullanıcı kendisi bir yere sardıysa ona bırak.
      if (s.restoring && recentUserInput() && lastUserInput > s.restoreStartedAt &&
          Math.abs(video.currentTime - s.restoreTarget) > 2 &&
          video.currentTime > 1) { // 0'a atlama oynatıcının sıfırlamasıdır; başa dönmek için "Baştan başla" var
        finishRestore(s);
      }
    });
    on("seeked", () => { if (track(s)) saveNow(); });
    on("ended", () => { if (isCurrent(s) && s.ready) saveNow(true, true); });
    for (const ev of FRESH_EVENTS) on(ev, freshMeta);
    on("volumechange", () => {
      // Oynatıcı bağlandıktan sonraki bir kullanıcı girdisinin hemen ardından gelen değişiklik
      // kullanıcının isteğidir. (VOD bağlantısına tıklamak gibi önceki girdiler sayılmaz.)
      if (lastUserInput <= s.attachedAt || !recentUserInput()) return;
      userMuted = video.muted || video.volume === 0;
      if (userMuted) s.pendingUnmute = false;
    });

    s.soundUntil = Date.now() + UNMUTE_WINDOW_MS;
    ensureSound();
    tryRestore();
  }

  // ---------- konum takibi ve kayıt ----------

  // Videodaki konum bu VOD'a aitse ve güvenilirse lastGood'a yaz.
  function track(s) {
    if (!isCurrent(s) || !s.ready || s.restoring || !s.video) return false;
    const v = s.video;
    if (srcKey(v) !== s.videoSrc) return false;
    const dur = v.duration;
    if (!isFinite(dur) || dur <= 0 || !isFinite(v.currentTime)) return false;
    s.lastGood = { pos: v.currentTime, dur };
    return true;
  }

  function saveNow(force = false, ended = false) {
    const s = session;
    if (!s?.ready) return;
    track(s);
    const g = s.lastGood;
    if (!g) return;
    const dur = g.dur;
    const pos = ended ? dur : g.pos;

    const prev = s.entry?.position ?? 0;
    // Oynatıcının yükleme/geçiş sırasında konumu sıfırlaması kayıtlı ilerlemeyi silmesin.
    // Kullanıcı kendisi başa sardıysa (yakın zamanda girdi varsa) yazılır.
    const minSec = Math.max(cfg.minResumeSec, 1);
    if (!ended && pos < minSec && prev >= minSec && Date.now() - lastUserInput > 3000) return;
    if (!force && !ended && Math.abs(pos - prev) < 1) { s.lastSave = Date.now(); return; }

    const entry = {
      vodId: s.vodId,
      channel: s.channel,
      url: s.url,
      title: s.title || s.entry?.title || `${s.channel} yayını`,
      position: pos,
      duration: dur,
      finished: ended || pos >= dur - cfg.finishedMarginSec,
      firstWatchedAt: s.entry?.firstWatchedAt || Date.now(),
      updatedAt: Date.now(),
    };
    s.entry = entry;
    s.lastSave = Date.now();
    setEntry(s.vodId, entry);
  }

  // Başlık, bu VOD'un sayfası yüklendikten sonra bir kez okunur ve oturumda saklanır;
  // sayfadan ayrılırken bir sonraki sayfanın başlığı yazılmaz.
  function captureTitle(s) {
    if (!isCurrent(s)) return;
    if (!s.initialLoad && document.title === s.titleAtStart) return; // Kick henüz başlığı değiştirmedi
    const t = readTitle();
    if (t) s.title = t;
  }

  // ---------- ses ----------

  function unmute(v) {
    v.muted = false;
    if (v.volume === 0) v.volume = cfg.defaultVolume / 100;
  }

  function ensureSound() {
    const s = session;
    if (!cfg.autoUnmute || !s?.video || userMuted || s.pendingUnmute) return;
    const v = s.video;
    if (!v.muted && v.volume > 0) return;

    if (!canPlaySound()) {
      // Kullanıcı sayfayla etkileşmeden ses açılırsa tarayıcı videoyu durdurur;
      // sessiz oynamaya devam et, ilk tıklama/tuşta aç. (Süre sınırı yok: arka plan sekmeleri de.)
      s.pendingUnmute = true;
      return;
    }
    if (Date.now() > s.soundUntil) return;

    const wasPlaying = !v.paused;
    unmute(v);
    if (wasPlaying && v.paused) {
      v.play().catch(() => {
        v.muted = true;
        v.play().catch(() => {});
        s.pendingUnmute = true;
      });
    }
  }

  function onUserInput() {
    lastUserInput = Date.now();
    const s = session;
    if (!s?.pendingUnmute) return;
    s.pendingUnmute = false;
    // Kick'in kendi ses düğmesine basıldıysa önce onun işini bitirmesini bekle
    setTimeout(() => {
      if (session !== s || !s.video || userMuted) return;
      // Girdi etkileşim sayılmadıysa (ör. Escape) bir sonrakini bekle; yoksa video durur.
      if (!canPlaySound()) { s.pendingUnmute = true; return; }
      if (s.video.muted || s.video.volume === 0) unmute(s.video);
    }, 300);
  }

  // ---------- kaldığı yere sarma ----------

  function finishRestore(s) {
    s.restoring = false;
    s.ready = true;
  }

  function tryRestore() {
    const s = session;
    if (!s?.video || !s.entryLoaded || s.ready || s.restoring) return;
    const v = s.video;
    const dur = v.duration;
    if (!(v.readyState >= 1) || !isFinite(dur) || dur <= 0) return; // metadata bekleniyor
    // Eski VOD'un oynatıcısı: süre hâlâ eski VOD'unkiyse yeni içerik yüklenmemiştir.
    if (s.awaitFreshMeta && retiredVideo &&
        Math.abs(dur - retiredVideo.dur) < SAME_DURATION_TOLERANCE_SEC) return;
    s.awaitFreshMeta = false;

    const e = s.entry;
    const urlT = new URL(location.href).searchParams.get("t");
    const shouldResume = cfg.autoResume && !urlT && e && !e.finished &&
      e.position >= cfg.minResumeSec && e.position < dur - cfg.finishedMarginSec;

    if (!shouldResume) {
      s.ready = true;
      return;
    }

    s.restoring = true;
    s.restoreTarget = Math.min(e.position, dur - 5);
    s.restoreStartedAt = Date.now();
    s.restoreUntil = Date.now() + RESTORE_WINDOW_MS;
    s.reachedAt = 0;
    v.currentTime = s.restoreTarget;

    if (s.toastShown || !cfg.showToast) return; // aynı VOD'da yeniden bağlanmada bildirimi tekrar gösterme
    s.toastShown = true;
    showToast(`⏯ Kaldığın yerden devam: ${fmt(s.restoreTarget)}`, "Baştan başla", () => {
      if (!isCurrent(s) || !s.video) return;
      finishRestore(s);
      lastUserInput = Date.now(); // başa sarmanın kaydedilmesine izin ver
      s.video.currentTime = 0;
      s.lastGood = { pos: 0, dur: s.video.duration };
      saveNow(true);
    });
  }

  // Kick oynatıcısı yükleme sırasında konumu sıfırlayabilir; kısa bir süre boyunca düzelt.
  function guardRestore() {
    const s = session;
    if (!s?.restoring || !s.video) return;
    const v = s.video;
    if (Date.now() > s.restoreUntil) { finishRestore(s); return; }
    if (v.seeking) return;
    if (v.currentTime < s.restoreTarget - 10) {
      s.reachedAt = 0; // oynatıcı geri attı; hedefe yeniden ulaşmayı bekle
      v.currentTime = s.restoreTarget;
    } else if (Math.abs(v.currentTime - s.restoreTarget) <= 10 && v.readyState >= 3) {
      // hedefe ulaşıldı ve oynatılabilir durumda; bir süre sabit kalırsa bitir
      if (!s.reachedAt) s.reachedAt = Date.now();
      if (Date.now() - s.reachedAt > 2500) finishRestore(s);
    }
  }

  // ---------- ana döngü ----------

  function tick() {
    if (!extAlive()) { clearInterval(loop); return; }

    if (location.href !== lastHref) {
      const initialLoad = lastHref === "";
      lastHref = location.href;
      const info = parseVod(location.href);
      if (!session || !info || info.vodId !== session.vodId) {
        endSession();
        if (info) { startSession(info, initialLoad); pruneIfNeeded(); }
      }
    }
    const s = session;
    if (!s) return;

    // Oynatıcı kaldırıldıysa ya da kaynağı değiştiyse yeniden bağlan
    if (s.video && (!s.video.isConnected || srcKey(s.video) !== s.videoSrc)) {
      // Doğrulanmış son konumu kaydet, sonra yeni kaynak için her şeyi baştan yap:
      // yanlış kaynağa bağlanılmışsa bile yeni kaynakta sarma ve kayıt yeniden kurulur.
      saveNow(true);
      detachVideo();
      s.ready = false;
      s.restoring = false;
      s.reachedAt = 0;
      s.lastGood = null;
    }
    if (!s.video) {
      const v = findMainVideo();
      if (v) attachVideo(v);
    }

    captureTitle(s);
    ensureSound();
    tryRestore();
    guardRestore();
  }

  const loop = setInterval(tick, 500);
  tick();

  // Navigation API destekleniyorsa URL değişimini beklemeden yakala.
  try { window.navigation?.addEventListener("currententrychange", () => tick()); } catch { /* yok */ }

  document.addEventListener("pointerdown", (ev) => {
    if (!ev.button) pointerDownAt = Date.now(); // yalnızca sol tuş/dokunma sürükler
    onUserInput();
  }, true);
  // Sürüklemenin bittiği an da kullanıcı girdisidir.
  document.addEventListener("pointerup", () => { pointerDownAt = 0; onUserInput(); }, true);
  document.addEventListener("pointercancel", () => { pointerDownAt = 0; }, true);
  window.addEventListener("blur", () => { pointerDownAt = 0; });
  document.addEventListener("keydown", onUserInput, true);

  window.addEventListener("pagehide", () => saveNow(true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      saveNow(true);
    } else if (session && !session.seen) {
      // Arka planda açılan sekme ilk kez öne gelince ses açma penceresini yeniden başlat
      session.seen = true;
      session.soundUntil = Date.now() + UNMUTE_WINDOW_MS;
      ensureSound();
    }
  });
})();
