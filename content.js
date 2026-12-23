// Kick VOD "kaldığın yerden devam" içerik betiği.
// Kick tek sayfalık (SPA) bir uygulama olduğu için URL değişimlerini izler,
// VOD sayfasında oynatıcıyı bulur, kayıtlı konuma sarar ve ilerlemeyi kaydeder.
// Ortak yardımcılar (KEY_PREFIX, fmt, ayarlar…) common.js'ten gelir.
(() => {
  "use strict";

  const VOD_PATH_RE = /^\/([^/]+)\/videos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
  // Bu sekmenin yazdığı kayıtlar, başka sekmeninkilerden bununla ayrılır.
  const TAB_ID = Math.random().toString(36).slice(2, 10);
  // Kullanıcı ayarları (common.js): popup'taki ayarlar ekranından değişir, anında uygulanır.
  let cfg = { ...DEFAULT_SETTINGS };
  const settingsReady = loadSettings().then((s) => { cfg = s; }).catch(() => {});
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[SETTINGS_KEY]) cfg = sanitizeSettings(changes[SETTINGS_KEY].newValue);
      const c = session && changes[KEY_PREFIX + session.vodId];
      if (c && c.newValue?.by !== TAB_ID) onForeignChange(session, c.newValue || null);
    });
    // Geçmiş penceresi, VOD zaten açıksa yeni sekme açmak yerine bu sekmeye geçer.
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === "kvr-which-vod") sendResponse({ vodId: session?.vodId ?? null, mini: !!session?.mini });
    });
  } catch { /* yok say */ }

  const SAVE_EVERY_MS = 5000;     // oynarken kaç ms'de bir kaydedilsin
  const RESTORE_WINDOW_MS = 10000;// oynatıcı konumu sıfırlarsa bu süre boyunca tekrar sarılır
  const UNMUTE_WINDOW_MS = 12000; // oynatıcı sesi tekrar kapatırsa bu süre boyunca yeniden aç
  const USER_INPUT_MS = 1500;     // bir olay, kullanıcı girdisinden bu kadar sonra gelirse kullanıcınındır
  const NEW_ENTRY_SEC = 5;        // bundan kısa bakılan VOD geçmişe eklenmez
  const FAR_SEC = 60;             // kayıttan bu kadar uzaktaki konum "başka bir yer" sayılır
  const TAKEOVER_SEC = 60;        // başka bir yer, bu kadar izlenince kaydın yerine geçer
  const MINI_WAIT_MS = 10000;     // sayfadan çıkınca mini oynatıcı bu süre içinde görünmezse takibi bırak
  const SHORT_CLIP_SEC = 180;     // reklam ya da klip olabilecek en uzun video
  const TITLE_WAIT_MS = 5000;     // sekme başlığı hiç değişmediyse bu süreden sonra yeni VOD'un sayılır
  const TITLE_SETTLE_MS = 15000;  // başlık bu süreden sonra artık okunmaz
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
  const FRESH_WAIT_MS = 10000; // bağlandıktan sonra yeni içerik işareti en fazla bu kadar beklenir

  // ---------- yardımcılar ----------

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

  // Eklenti güncellenince açık sekmedeki bu betik depoya artık yazamaz. Son ilerlemeyi sekmenin
  // geçici deposuna bırakır; sayfa yenilenince yeni betik onu alıp kaydeder.
  const HANDOFF_KEY = "kvr-handoff";

  async function setEntry(vodId, entry) {
    try {
      if (extAlive()) await chrome.storage.local.set({ [KEY_PREFIX + vodId]: entry });
      else sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(entry));
    } catch { /* yok say */ }
  }

  const handoffReady = (async () => {
    try {
      const raw = sessionStorage.getItem(HANDOFF_KEY);
      if (!raw) return;
      sessionStorage.removeItem(HANDOFF_KEY);
      const entry = sanitizeEntry(JSON.parse(raw));
      if (!entry) return;
      const current = await getEntry(entry.vodId);
      if (!current || entry.updatedAt > current.updatedAt) await setEntry(entry.vodId, { ...entry, by: TAB_ID });
    } catch { /* yok say */ }
  })();

  async function pruneIfNeeded() {
    if (!extAlive()) return;
    try { await pruneEntries(); } catch { /* yok say */ }
  }

  function parseVod(url) {
    const u = new URL(url);
    const m = u.pathname.match(VOD_PATH_RE);
    if (!m) return null;
    return { channel: decodeURIComponent(m[1]), vodId: m[2].toLowerCase() };
  }

  // Adresteki ?t= değeri; Kick videoyu bu saniyeden başlatır.
  const urlTime = () => (new URL(location.href).searchParams.get("t") || "").slice(0, 16);

  // Oturum hâlâ geçerli mi: VOD'un kendi sayfasındayız ya da VOD olmayan bir sayfada
  // mini oynatıcıda sürüyor.
  function isCurrent(s) {
    if (session !== s) return false;
    const info = parseVod(location.href);
    return info ? info.vodId === s.vodId : !!s.mini;
  }

  // Kullanıcı son `ms` içinde bu sayfada bir şey yaptı mı? Sayfaya gelmek için yapılan
  // tıklama sayılmaz; o, oynatıcıya dokunmak değildir.
  const userActed = (s, ms) => holdingPointer() ||
    (lastUserInput > s.navAt && Date.now() - lastUserInput < ms);

  // Süre, bilinen konumun süresiyle aynı içeriği mi gösteriyor? Süren yayının kaydı uzayabilir.
  const sameLength = (dur, known) => isFinite(dur) && dur > known.dur - SAME_DURATION_TOLERANCE_SEC &&
    dur < known.dur + SAME_DURATION_TOLERANCE_SEC + (Date.now() - known.at) / 1000;

  // Kayıtlı VOD'dan çok kısa bir video: araya giren reklam ya da klip. (VOD sonradan bu kadar kısalmaz.)
  const isShortClip = (dur, rec) => dur <= SHORT_CLIP_SEC &&
    (rec?.duration || 0) > dur + SAME_DURATION_TOLERANCE_SEC;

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
      if (isShortClip(v.duration, session?.entry)) continue;
      const r = v.getBoundingClientRect();
      const area = r.width * r.height;
      if (r.width < 200 || r.height < 100) continue;
      if (area > bestArea) { best = v; bestArea = area; }
    }
    return best;
  }

  // Mini oynatıcı: bilinen öğe ya da aynı uzunlukta ve aynı yerde oynayan video.
  function findMiniVideo(s) {
    for (const v of document.querySelectorAll("video")) {
      const key = srcKey(v);
      if (!key || !s.lastGood || !sameLength(v.duration, s.lastGood)) continue;
      if (v === s.lastEl?.el && key === s.lastEl.src) return v;
      if (Math.abs(v.currentTime - s.lastGood.pos) < 30) return v;
    }
    return null;
  }

  // Sayfadaki ya da sekmedeki başlıktan VOD başlığını çıkar; işe yaramazsa boş döner.
  function readTitle() {
    // Sayfadaki başlık en temizi; yalnızca sekme başlığı da onunla başlıyorsa güvenilir.
    const h1 = document.querySelector("main h1")?.textContent?.trim();
    if (h1 && document.title.startsWith(`${h1} - `)) return h1.slice(0, 300);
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

  // actions: [[etiket, işlev], …]; ilki öne çıkar. sticky: kendiliğinden kapanmaz.
  function showToast(text, actions = [], { sticky = false } = {}) {
    removeToast();
    const box = document.createElement("div");
    box.id = "kvr-toast";
    box.setAttribute("role", "status"); // ekran okuyucu duyursun
    Object.assign(box.style, {
      position: "fixed", left: "50%", bottom: "32px", transform: "translateX(-50%)",
      width: "max-content", maxWidth: "calc(100vw - 32px)", boxSizing: "border-box",
      zIndex: "2147483647", display: "flex", alignItems: "center", gap: "12px",
      padding: "10px 14px", borderRadius: "10px", background: "rgba(14,14,16,.94)",
      color: "#fff", font: "500 14px/1.3 system-ui, sans-serif",
      boxShadow: "0 6px 24px rgba(0,0,0,.45)", border: "1px solid #53fc18",
      transition: "opacity .3s", opacity: "1",
    });
    const span = document.createElement("span");
    span.textContent = text;
    box.appendChild(span);
    actions.forEach(([label, onAction], i) => {
      const btn = document.createElement("button");
      btn.textContent = label;
      Object.assign(btn.style, {
        background: i ? "transparent" : "#53fc18", color: i ? "#fff" : "#000",
        border: i ? "1px solid #53fc18" : "0", borderRadius: "6px", whiteSpace: "nowrap",
        padding: "6px 10px", font: "600 13px system-ui, sans-serif", cursor: "pointer",
      });
      btn.addEventListener("click", () => { box.remove(); onAction(); });
      box.appendChild(btn);
    });
    document.body.appendChild(box);
    if (sticky) return;
    setTimeout(() => { box.style.opacity = "0"; }, 7000);
    setTimeout(() => box.remove(), 7400);
  }

  // ---------- oturum ----------

  function startSession(info, initialLoad) {
    session = {
      ...info,
      video: null,
      videoSrc: null,
      lastEl: null,        // mini oynatıcıda en son izlenen öğe { el, src }
      listeners: [],
      mini: null,          // VOD sayfasından çıkıldı, video mini oynatıcıda: { seenAt }
      navAt: Date.now(),   // bu sayfaya gelindiği an
      urlT: urlTime(),
      // Sayfa yenilendi ya da Geri ile dönüldü: kullanıcı aynı yerden sürdürmek ister.
      revisit: initialLoad &&
        ["reload", "back_forward"].includes(performance.getEntriesByType?.("navigation")[0]?.type),
      entry: null,         // depodaki kaydın bilinen son hali
      loadedEntry: null,   // VOD açıldığındaki kayıt
      entryLoaded: false,
      title: "",
      titleAtStart: document.title,
      titleSettled: false,
      startedAt: Date.now(),
      initialLoad,         // sayfa doğrudan bu VOD'la açıldıysa başlık zaten doğrudur
      ready: false,        // true olunca ilerleme kaydedilebilir
      restoring: false,
      restoreTarget: 0,
      restoreStartedAt: 0,
      restoreUntil: 0,
      reachedAt: 0,
      lastGood: null,      // bu VOD'a ait olduğu doğrulanmış son konum { pos, dur, at }
      carry: null,         // kaynak değişince yeni kaynakta sürdürülecek konum { pos, dur, at }
      lastSave: 0,
      basePos: 0,          // bu sekmenin en son yazdığı ya da başladığı konum
      following: false,    // kayıt bu sekmenin izlediği yer mi (öyleyse her konum yazılır)
      watched: 0,          // kayıttan uzakta izlenen süre (sn)
      superseded: false,   // arkadayken aynı VOD başka sekmede izlendi; öne gelene kadar yazma
      deleted: false,      // kayıt geçmişten silindi; kullanıcı sürdürene kadar yazma
      soundUntil: 0,       // otomatik ses açma bu zamana kadar denenir
      pendingUnmute: false,// tarayıcı izin vermediyse ilk etkileşimde açılacak
      seen: document.visibilityState === "visible", // sekme bu VOD'da en az bir kez öne geldi mi
      attachedAt: 0,
      awaitFreshMeta: false, // eski VOD'un oynatıcısına bağlandıysa yeni metadata beklenir
      toastShown: false,
    };
    const s = session;
    Promise.all([handoffReady.then(() => getEntry(info.vodId)), settingsReady]).then(([entry]) => {
      if (session !== s) return;
      s.entry = s.loadedEntry = entry;
      s.entryLoaded = true;
      tick();
    });
  }

  function endSession() {
    const s = session;
    if (!s) return;
    // Adres değişmiş olabilir; o durumda videoyu okumadan son doğrulanmış konumu kaydeder.
    saveNow();
    removeToast();
    if (s.video) {
      // Bu oturum hâlâ eski içeriği bekliyorduysa öğedeki içerik bu VOD'un değil, öncekinindir.
      const owner = s.awaitFreshMeta && retiredVideo ? retiredVideo.vodId : s.vodId;
      markStale(s.video, s.videoSrc, s.video.duration, owner);
    } else if (s.lastEl) {
      markStale(s.lastEl.el, s.lastEl.src, s.lastGood?.dur, s.vodId);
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

  // Kaynak değişti: doğrulanmış son konumu kaydet, yeni kaynakta her şeyi baştan kur.
  // Yanlış kaynağa bağlanılmışsa bile yeni kaynakta sarma ve kayıt yeniden kurulur.
  function loseContent(s) {
    saveNow();
    if (s.lastGood) s.carry = s.lastGood;
    detachVideo();
    s.ready = false;
    s.restoring = false;
    s.reachedAt = 0;
    s.lastGood = null;
  }

  // ---------- mini oynatıcı ----------

  // Kick, VOD sayfasından çıkınca videoyu köşedeki mini oynatıcıda sürdürür.
  // Video bulunamazsa MINI_WAIT_MS sonra oturum kapanır.
  function enterMini(s) {
    saveNow(); // s.mini'den önce: burada video okunmaz, son doğrulanmış konum yazılır
    removeToast();
    if (s.title) s.titleSettled = true;
    s.mini = { seenAt: Date.now() };
  }

  function followMini(s) {
    const v = s.video;
    if (v) {
      const dur = v.duration;
      const same = Number.isNaN(dur) || (s.lastGood ? sameLength(dur, s.lastGood) : isFinite(dur));
      if (v.isConnected && srcKey(v) === s.videoSrc && same) {
        s.mini.seenAt = Date.now();
        guardRestore();
        return;
      }
      dropMini(s);
    }
    const found = findMiniVideo(s);
    if (found) attachVideo(found);
    else if (Date.now() - s.mini.seenAt > MINI_WAIT_MS) endSession();
  }

  function dropMini(s) {
    saveNow();
    s.lastEl = { el: s.video, src: s.videoSrc };
    detachVideo();
  }

  // ---------- başka sekmeler ve silme ----------

  // Bu VOD'un kaydını başka bir sekme, geçmiş penceresi ya da içe aktarma değiştirdi.
  function onForeignChange(s, entry) {
    if (!s.entryLoaded) return;
    s.entry = entry;
    s.following = false;
    s.watched = 0;
    s.deleted = !entry;
    s.superseded = !!entry && document.visibilityState === "hidden";
    if (s.deleted && document.visibilityState === "visible") noticeDeleted(s);
  }

  function noticeDeleted(s) {
    if (!s.ready || !s.video || s.video.paused) return; // duran video zaten kaydedilmiyor
    showToast("Bu VOD geçmişten silindi, ilerlemen artık kaydedilmiyor.",
      [["Yeniden kaydet", () => resumeRecording(s)]]);
  }

  // Silinen kayıt kendiliğinden geri gelmez; kullanıcı videoyu sürdürürse yeniden başlar.
  function resumeRecording(s) {
    s.deleted = false;
    s.basePos = -Infinity; // ilk kaydı hemen yaz
    saveNow();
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
    s.awaitFreshMeta = !s.mini && !!retiredVideo && retiredVideo.el === video &&
      srcKey(video) === retiredVideo.src && retiredVideo.vodId !== s.vodId;
    const freshMeta = () => { s.awaitFreshMeta = false; tryRestore(); };
    const on = (ev, fn) => { video.addEventListener(ev, fn); s.listeners.push([ev, fn]); };

    on("timeupdate", () => {
      if (!track(s)) return;
      if (Date.now() - s.lastSave >= SAVE_EVERY_MS) saveNow();
    });
    on("pause", () => { if (track(s)) saveNow(); });
    on("play", () => { if (s.deleted && recentUserInput()) resumeRecording(s); });
    on("emptied", () => {
      // Aynı öğeye yeni içerik yükleniyor (kaynak nesnesi değişmese bile).
      if (!s.ready && !s.restoring) return;
      if (s.mini) dropMini(s);
      else if (isCurrent(s)) loseContent(s);
    });
    on("seeking", () => {
      // Sarma sürerken kullanıcı kendisi bir yere sardıysa ona bırak.
      if (s.restoring && recentUserInput() && lastUserInput > s.restoreStartedAt &&
          Math.abs(video.currentTime - s.restoreTarget) > 2 &&
          video.currentTime > 1) { // 0'a atlama oynatıcının sıfırlamasıdır; başa dönmek için "Baştan başla" var
        finishRestore(s, true);
      }
    });
    on("seeked", () => {
      if (s.deleted && recentUserInput()) resumeRecording(s);
      else if (track(s)) saveNow();
    });
    on("ended", () => { if (isCurrent(s) && s.ready) saveNow({ ended: true }); });
    for (const ev of FRESH_EVENTS) on(ev, freshMeta);
    on("volumechange", () => {
      // Oynatıcı bağlandıktan sonraki bir kullanıcı girdisinin hemen ardından gelen değişiklik
      // kullanıcının isteğidir. (VOD bağlantısına tıklamak gibi önceki girdiler sayılmaz.)
      if (lastUserInput <= s.attachedAt || !recentUserInput()) return;
      userMuted = video.muted || video.volume === 0;
      if (userMuted) s.pendingUnmute = false;
    });

    s.soundUntil = Date.now() + UNMUTE_WINDOW_MS;
    if (!s.mini) ensureSound();
    tryRestore();
  }

  // ---------- konum takibi ve kayıt ----------

  // Videodaki konum bu VOD'a aitse ve güvenilirse lastGood'a yaz.
  function track(s) {
    if (!isCurrent(s) || !s.ready || s.restoring || !s.video) return false;
    const v = s.video;
    if (srcKey(v) !== s.videoSrc) return false;
    const dur = v.duration;
    const pos = v.currentTime;
    if (!isFinite(dur) || dur <= 0 || !isFinite(pos)) return false;
    const last = s.lastGood;
    if (last) {
      if (s.mini && !sameLength(dur, last)) return false;
      const step = pos - last.pos;
      if (step > 0) s.watched += Math.min(step, 5);
      // Kullanıcı dokunmadan geriye sıçradıysa oynatıcı konumu sıfırlamıştır; kaydı koru.
      if (step < -FAR_SEC && !userActed(s, 3000)) { s.following = false; s.watched = 0; }
    }
    s.lastGood = { pos, dur, at: Date.now() };
    return true;
  }

  // Kayıt başka bir yere taşınırken eski yeri hatırla; oraya yeniden gelinince unut.
  function previousPosition(rec, pos, takeover) {
    if (!rec) return 0;
    let prev = rec.previousPosition || 0;
    if (prev && (Math.abs(pos - prev) <= FAR_SEC || (rec.position < prev) !== (pos < prev))) prev = 0;
    const left = rec.position;
    const moved = Math.abs(pos - left) > FAR_SEC && (takeover || pos < left);
    if (moved && !rec.finished && left >= FAR_SEC) prev = Math.max(prev, left);
    return prev;
  }

  // explicit: kullanıcı bildirimdeki bir düğmeyle konum seçti, koşulsuz yaz.
  function saveNow({ explicit = false, ended = false } = {}) {
    const s = session;
    if (!s?.ready || s.deleted) return;
    track(s);
    const g = s.lastGood;
    if (!g) return;
    s.lastSave = Date.now();
    const dur = g.dur;
    const pos = ended ? dur : g.pos;
    const rec = s.entry;
    // Kayıttan uzaktayız ve kayıt bu sekmenin değil: ?t= bağlantısı, kapalı otomatik devam,
    // başka sekmede ilerlemiş VOD ya da oynatıcının sıfırlaması.
    const elsewhere = !!rec && !s.following && Math.abs(pos - rec.position) > FAR_SEC;

    if (!explicit) {
      // Bu sekmede ilerleme olmadıysa yazma: duran sekme, başka sekmenin kaydını ezmesin.
      if (!ended && Math.abs(pos - s.basePos) < (rec ? 1 : NEW_ENTRY_SEC)) return;
      if (s.superseded) return;
      // Oynatıcının yükleme/geçiş sırasında konumu sıfırlaması kayıtlı ilerlemeyi silmesin.
      // Kullanıcı kendisi başa sardıysa (yakın zamanda girdi varsa) yazılır.
      const minSec = Math.max(cfg.minResumeSec, 1);
      if (!ended && pos < minSec && (rec?.position ?? 0) >= minSec && !userActed(s, 3000)) return;
      // Kısa bir bakış eski ilerlemeyi silmesin; gerçekten buradan izlenirse kayıt taşınır.
      if (elsewhere && s.watched < TAKEOVER_SEC) return;
    }

    const entry = {
      vodId: s.vodId,
      channel: s.channel,
      title: s.title || rec?.title || `${s.channel} yayını`,
      position: pos,
      duration: dur,
      finished: ended || pos >= dur - finishedMargin(dur, cfg.finishedMarginSec),
      firstWatchedAt: rec?.firstWatchedAt || Date.now(),
      updatedAt: Date.now(),
      by: TAB_ID,
    };
    const prev = previousPosition(rec, pos, elsewhere);
    if (prev) entry.previousPosition = prev;
    if (s.urlT) entry.viaT = s.urlT; // bu bağlantıyla izlendi; sayfa yenilenirse kayıt geçerli
    s.entry = entry;
    s.basePos = pos;
    s.following = true;
    const written = setEntry(s.vodId, entry);
    if (!rec) written.then(pruneIfNeeded); // kayıt sayısı yalnızca yeni kayıtla artar
  }

  // Başlık yarım saniyede bir okunur: Kick, sayfa içi geçişte başlığı gecikmeli değiştirir.
  // Oturuşunca bırakılır; sayfadan ayrılırken bir sonraki sayfanın başlığı yazılmaz.
  function captureTitle(s) {
    if (s.titleSettled || !isCurrent(s)) return;
    const waited = Date.now() - s.startedAt;
    const unchanged = !s.initialLoad && document.title === s.titleAtStart;
    // Değişmediyse Kick henüz güncellememiştir ya da iki VOD'un başlığı aynıdır.
    if (unchanged && (waited < TITLE_WAIT_MS || !/\bVOD on KICK\s*$/i.test(document.title))) return;
    const t = readTitle();
    if (t) s.title = t;
    if (t && !unchanged && waited > TITLE_SETTLE_MS) s.titleSettled = true;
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
      if (s.mini || !canPlaySound()) { s.pendingUnmute = true; return; }
      if (s.video.muted || s.video.volume === 0) unmute(s.video);
    }, 300);
  }

  // ---------- kaldığı yere sarma ----------

  // byUser: kullanıcı sarma sürerken kendisi bir yer seçti.
  function finishRestore(s, byUser = false) {
    if (s.restoring) {
      // Oynatıcı hedefe gitmediyse kayıt bu sekmenin izlediği yer değildir.
      s.following = byUser || (s.following && Math.abs(s.video.currentTime - s.restoreTarget) <= FAR_SEC);
      s.watched = 0;
    }
    s.restoring = false;
    s.ready = true;
    s.carry = null;
  }

  // Bildirimdeki düğmeyle seçilen konuma git ve hemen kaydet.
  function jumpTo(s, pos) {
    if (!isCurrent(s) || !s.video) return;
    finishRestore(s, true);
    lastUserInput = Date.now(); // başa sarmanın kaydedilmesine izin ver
    s.video.currentTime = pos;
    s.lastGood = { pos, dur: s.video.duration, at: Date.now() };
    saveNow({ explicit: true });
  }

  // Kayıtlı yere sarılmadıysa oraya dönmeyi öner.
  function offerRecord(s, text) {
    const v = s.video;
    if (!cfg.showToast || !s.entry || !v) return;
    const target = [s.entry.position, s.entry.previousPosition].find((p) =>
      p >= Math.max(cfg.minResumeSec, 1) && p < v.duration - 5);
    if (!target) return;
    // Zaten oradaysak ya da ?t= oraya götürüyorsa gerek yok
    if ([v.currentTime, Number(s.urlT)].some((p) => Math.abs(target - p) <= FAR_SEC)) return;
    showToast(text(fmt(target)), [["Oraya dön", () => jumpTo(s, target)]]);
  }

  function tryRestore() {
    const s = session;
    if (!s?.video || !s.entryLoaded || s.ready || s.restoring) return;
    const v = s.video;
    const dur = v.duration;
    if (!(v.readyState >= 1) || !isFinite(dur) || dur <= 0) return; // metadata bekleniyor
    // Eski VOD'un oynatıcısı: süre hâlâ eski VOD'unkiyse yeni içerik yüklenmemiştir.
    // İşaret kaçmış olabilir; sonsuza kadar bekleme.
    if (s.awaitFreshMeta && retiredVideo && Date.now() - s.attachedAt < FRESH_WAIT_MS &&
        Math.abs(dur - retiredVideo.dur) < SAME_DURATION_TOLERANCE_SEC) return;
    s.awaitFreshMeta = false;
    if (isShortClip(dur, s.entry)) { detachVideo(); return; } // asıl videoyu bekle

    // Kaynak izlerken değiştiyse ve içerik aynıysa olduğu yerden sürer.
    const carry = s.carry && sameLength(dur, s.carry) ? s.carry : null;
    // Önce kısa bir reklama bağlanılmışsa ondan kalan kaydı sayma.
    if (s.carry && !carry && isShortClip(s.carry.dur, { duration: dur }) && s.entry?.by === TAB_ID) {
      s.entry = s.loadedEntry;
    }

    // "İzlendi" işaretine değil konuma bakılır: süren yayının kaydı sonradan uzamış olabilir.
    // Sayfa yenilenince sona yakın olsa da aynı yerden sürer.
    const e = s.entry;
    const margin = s.revisit ? 5 : finishedMargin(dur, cfg.finishedMarginSec);
    const viaSameLink = s.revisit && e?.viaT === s.urlT; // yenilemede ?t= yerine kayıt geçerli
    const canResume = cfg.autoResume && e && (!s.urlT || viaSameLink) &&
      e.position >= Math.max(cfg.minResumeSec, 1) && e.position < dur - margin;

    if (!carry && !canResume) {
      s.ready = true;
      s.basePos = v.currentTime;
      s.watched = 0;
      if (!s.toastShown) {
        s.toastShown = true;
        offerRecord(s, (at) => `Daha önce ${at} konumunda kalmıştın.`);
      }
      return;
    }

    if (!carry) s.following = true;
    s.restoring = true;
    s.restoreTarget = Math.min(carry ? carry.pos : e.position, dur - 5);
    s.restoreStartedAt = Date.now();
    s.restoreUntil = Date.now() + RESTORE_WINDOW_MS;
    s.reachedAt = 0;
    s.basePos = s.restoreTarget;
    if (Math.abs(v.currentTime - s.restoreTarget) > 3) v.currentTime = s.restoreTarget;

    if (carry || s.toastShown || !cfg.showToast) return; // yeniden bağlanmada bildirimi tekrar gösterme
    s.toastShown = true;
    const actions = [["Baştan başla", () => jumpTo(s, 0)]];
    const prev = e.previousPosition;
    if (prev && prev < dur - 5) actions.push([`${fmt(prev)} konumuna dön`, () => jumpTo(s, prev)]);
    showToast(`⏯ Kaldığın yerden devam: ${fmt(s.restoreTarget)}`, actions);
  }

  // Kick oynatıcısı yükleme sırasında konumu sıfırlayabilir; kısa bir süre boyunca düzelt.
  function guardRestore() {
    const s = session;
    if (!s?.restoring || !s.video) return;
    const v = s.video;
    if (Date.now() > s.restoreUntil) { finishRestore(s); return; }
    if (v.seeking) return;
    // ?t= bağlantısı yenilendiyse Kick hedefin ilerisine de atabilir.
    if (v.currentTime < s.restoreTarget - 10 || (s.urlT && v.currentTime > s.restoreTarget + 10)) {
      s.reachedAt = 0; // oynatıcı geri attı; hedefe yeniden ulaşmayı bekle
      v.currentTime = s.restoreTarget;
    } else if (Math.abs(v.currentTime - s.restoreTarget) <= 10 && v.readyState >= 3) {
      // hedefe ulaşıldı ve oynatılabilir durumda; bir süre sabit kalırsa bitir
      if (!s.reachedAt) s.reachedAt = Date.now();
      if (Date.now() - s.reachedAt > 2500) finishRestore(s);
    }
  }

  // ---------- ana döngü ----------

  // Eklenti güncellendi ya da kaldırıldı; bu sekmedeki betik artık kaydedemez.
  function warnDead() {
    clearInterval(loop);
    if (deadWarned) return;
    deadWarned = true;
    showToast("Eklenti güncellendi. İlerlemenin kaydedilmesi için sayfayı yenile.",
      [["Sayfayı yenile", () => location.reload()], ["Kapat", () => {}]], { sticky: true });
  }

  function onHrefChange() {
    const initialLoad = lastHref === "";
    lastHref = location.href;
    const info = parseVod(location.href);
    const s = session;
    if (s && info?.vodId === s.vodId) { // mini oynatıcıdan dönüldü ya da yalnızca sorgu değişti
      if (s.mini) {
        s.mini = null;
        s.navAt = s.startedAt = Date.now();
        // Sekmede hâlâ öbür sayfanın başlığı var; değişmesini bekle
        s.titleAtStart = document.title;
        s.initialLoad = false;
      }
      s.urlT = urlTime();
    } else if (s && !info && (s.mini || s.ready || s.restoring)) {
      if (!s.mini) enterMini(s);
      s.navAt = Date.now();
    } else {
      endSession();
      if (info) startSession(info, initialLoad);
    }
  }

  function tick() {
    if (!extAlive()) {
      if (session || parseVod(location.href)) warnDead(); // VOD açılana kadar rahatsız etme
      return;
    }

    if (location.href !== lastHref) onHrefChange();
    const s = session;
    if (!s) return;
    if (s.mini) { followMini(s); return; }

    // Oynatıcı kaldırıldıysa ya da kaynağı değiştiyse yeniden bağlan
    // (mini oynatıcı kapatılıp VOD'a dönüldüyse bağlı oynatıcı hiç yoktur)
    const lost = s.video ? !s.video.isConnected || srcKey(s.video) !== s.videoSrc : s.ready || s.restoring;
    if (lost) loseContent(s);
    if (!s.video) {
      const v = findMainVideo();
      if (v) attachVideo(v);
    }

    captureTitle(s);
    ensureSound();
    tryRestore();
    guardRestore();
  }

  let deadWarned = false;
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

  window.addEventListener("pagehide", () => saveNow());
  document.addEventListener("visibilitychange", () => {
    const s = session;
    if (document.visibilityState === "hidden") {
      saveNow();
      return;
    }
    if (!s) return;
    if (!s.seen) {
      // Arka planda açılan sekme ilk kez öne gelince ses açma penceresini yeniden başlat
      s.seen = true;
      s.soundUntil = Date.now() + UNMUTE_WINDOW_MS;
      if (!s.mini) ensureSound();
    }
    if (s.deleted) noticeDeleted(s);
    else if (s.superseded) {
      s.superseded = false;
      s.watched = 0;
      if (!s.mini) offerRecord(s, (at) => `Bu VOD'u başka sekmede ${at} konumuna kadar izledin.`);
    }
  });
})();
