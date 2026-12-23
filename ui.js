"use strict";
// Geçmiş penceresi (popup) ile seçenekler sayfasının ortak arayüz parçaları:
// onay penceresi ve ayar formu. İkisinin de HTML'i popup.html'dedir.

const $ = (id) => document.getElementById(id);

// Tarayıcının confirm() penceresi küçük popup'ta kesildiği için temaya uygun kendi penceremiz.
function confirmDialog({ title, text, okLabel = "Sil" }) {
  const dlg = $("confirm");
  $("confirm-title").textContent = title;
  $("confirm-text").textContent = text;
  $("confirm-ok").textContent = okLabel;
  document.body.classList.add("dialog-open");
  dlg.returnValue = "";
  dlg.showModal();
  $("confirm-cancel").focus(); // yanlışlıkla Enter'a basınca silinmesin
  return new Promise((resolve) => {
    dlg.addEventListener("close", () => {
      document.body.classList.remove("dialog-open");
      resolve(dlg.returnValue === "ok");
    }, { once: true });
  });
}

// Ayar formunu çalıştırır; formu dolduran işlevi döndürür.
// onPruned: kayıt sınırı düşürülüp eski kayıtlar silinince çağrılır.
function setupSettings({ onPruned = () => {} } = {}) {
  const TYPING_MS = 500; // yazma bitince bu kadar sonra kaydet
  const form = $("settings");
  let savedTimer = 0;
  let typingTimer = 0;
  let queue = Promise.resolve();

  function fill(cfg) {
    for (const [k, v] of Object.entries(cfg)) {
      const el = form.elements[k];
      if (!el) continue;
      if (el.type === "checkbox") el.checked = v;
      else el.value = v;
    }
    syncUi();
  }

  // Bağımlı satırları ve gösterilen değerleri güncelle
  function syncUi() {
    $("volume-out").textContent = `%${form.elements.defaultVolume.value}`;
    $("volume-row").classList.toggle("disabled", !form.elements.autoUnmute.checked);
  }

  function read() {
    const out = {};
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      const el = form.elements[k];
      if (!el) continue;
      if (el.type === "checkbox") out[k] = el.checked;
      else if (el.value !== "") out[k] = Number(el.value);
    }
    return out;
  }

  function status(text, { keep = false } = {}) {
    const s = $("saved");
    s.textContent = text;
    s.classList.add("show");
    clearTimeout(savedTimer);
    if (!keep) savedTimer = setTimeout(() => s.classList.remove("show"), 1200);
  }

  // Yeni sınıra sığmadığı için silinecek kayıt sayısı
  async function overflow(maxEntries, stored) {
    if (maxEntries >= stored.maxEntries) return 0;
    return Math.max(0, (await entryKeys()).length - maxEntries);
  }

  const askPrune = (count, max) => confirmDialog({
    title: `${count} eski kayıt silinsin mi?`,
    text: `Yeni sınır ${max} kayıt. Sınırı aşan en eski ${count} VOD'un izleme ilerlemesi kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
    okLabel: `${count} kaydı sil`,
  });

  async function store(settings, stored) {
    await saveSettings(settings);
    if (settings.maxEntries < stored.maxEntries && (await pruneEntries()).length) onPruned();
    status("Kaydedildi");
  }

  // Alandan çıkınca, Enter'da ya da anahtar/kaydırıcı değişince: her şeyi kaydet.
  async function commit({ normalize }) {
    const stored = await loadSettings();
    const next = sanitizeSettings({ ...stored, ...read() });
    const extra = await overflow(next.maxEntries, stored);
    if (extra && !(await askPrune(extra, next.maxEntries))) {
      next.maxEntries = stored.maxEntries;
      form.elements.maxEntries.value = stored.maxEntries;
    }
    await store(next, stored);
    if (normalize) fill(next); // sınır dışı değerleri düzeltilmiş haliyle göster
  }

  // Sayı yazılırken: yalnızca geçerli değerleri kaydet; alana dokunma, bir şey silme.
  async function commitTyping() {
    const stored = await loadSettings();
    const next = { ...stored, ...read() };
    for (const [k, [lo, hi]] of Object.entries(SETTING_LIMITS)) {
      if (!(next[k] >= lo && next[k] <= hi)) next[k] = stored[k];
    }
    const deletes = await overflow(next.maxEntries, stored);
    if (deletes) next.maxEntries = stored.maxEntries;
    await store(sanitizeSettings(next), stored);
    if (deletes) status("Uygulamak için Enter'a bas", { keep: true });
  }

  async function reset() {
    const stored = await loadSettings();
    const extra = await overflow(DEFAULT_SETTINGS.maxEntries, stored);
    if (extra && !(await askPrune(extra, DEFAULT_SETTINGS.maxEntries))) return;
    fill(DEFAULT_SETTINGS);
    await store({ ...DEFAULT_SETTINGS }, stored);
  }

  // Sırayla çalıştır: Enter hem "change" hem "submit" üretir, onay iki kez sorulmasın.
  const run = (job) => {
    clearTimeout(typingTimer);
    queue = queue.then(job).catch(() => status("Kaydedilemedi", { keep: true }));
  };

  form.addEventListener("input", (ev) => {
    syncUi();
    if (ev.target.type !== "number") { run(() => commit({ normalize: false })); return; }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => run(commitTyping), TYPING_MS);
  });
  form.addEventListener("change", (ev) => {
    if (ev.target.type === "number") run(() => commit({ normalize: true }));
  });
  form.addEventListener("submit", (ev) => { ev.preventDefault(); run(() => commit({ normalize: true })); });
  $("reset-settings").addEventListener("click", () => run(reset));

  return fill;
}
