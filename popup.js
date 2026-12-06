"use strict";

const $ = (id) => document.getElementById(id);

const ago = (ts) => {
  const d = (Date.now() - ts) / 1000;
  if (d < 60) return "az önce";
  if (d < 3600) return `${Math.floor(d / 60)} dk önce`;
  if (d < 86400) return `${Math.floor(d / 3600)} sa önce`;
  if (d < 86400 * 30) return `${Math.floor(d / 86400)} gün önce`;
  return new Date(ts).toLocaleDateString("tr-TR");
};

let entries = [];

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

async function load() {
  entries = await loadEntries();
  render();
}

function render() {
  const q = $("search").value.trim().toLocaleLowerCase("tr-TR");
  const list = $("list");
  list.textContent = "";
  const shown = entries.filter((e) =>
    !q || `${e.channel} ${e.title}`.toLocaleLowerCase("tr-TR").includes(q));

  for (const e of shown) {
    const li = document.createElement("li");
    if (e.finished) li.className = "done";

    const info = document.createElement("div");
    info.className = "info";
    info.title = e.url;
    info.addEventListener("click", () => chrome.tabs.create({ url: e.url }));

    const title = document.createElement("div");
    title.className = "title";
    title.textContent = e.title || e.vodId;

    const meta = document.createElement("div");
    meta.className = "meta";
    const left = document.createElement("span");
    left.textContent = `${e.channel} · ${ago(e.updatedAt)}`;
    const right = document.createElement("span");
    if (e.finished) {
      right.className = "badge";
      right.textContent = "✓ İzlendi";
    } else {
      right.textContent = `${fmt(e.position)} / ${fmt(e.duration)}`;
    }
    meta.append(left, right);

    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("div");
    const pct = e.finished ? 100 : Math.min(100, (e.position / (e.duration || 1)) * 100);
    fill.style.width = `${pct}%`;
    bar.appendChild(fill);

    info.append(title, meta, bar);

    const del = document.createElement("button");
    del.className = "del";
    del.title = "Geçmişten sil";
    del.textContent = "✕";
    del.addEventListener("click", async () => {
      await chrome.storage.local.remove(KEY_PREFIX + e.vodId);
      load();
    });

    li.append(info, del);
    list.appendChild(li);
  }

  $("empty").hidden = entries.length > 0;
  $("count").textContent = entries.length ? `${entries.length} VOD` : "";
}

$("search").addEventListener("input", render);

$("clear").addEventListener("click", async () => {
  // Popup'ta gösterilemeyen (geçersiz) kayıtlar dahil tüm VOD kayıtlarını sil
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith(KEY_PREFIX));
  if (!keys.length) return;
  const ok = await confirmDialog({
    title: "Tüm geçmiş silinsin mi?",
    text: `${keys.length} VOD'un izleme ilerlemesi kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
    okLabel: "Tümünü sil",
  });
  if (!ok) return;
  await chrome.storage.local.remove(keys);
  load();
});

$("export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(entries, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `kick-izleme-gecmisi-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// Dosya seçme penceresi Chromium'da popup'ı kapattığı için içe aktarma ayrı sekmede yapılır.
$("import").addEventListener("click", () => chrome.runtime.openOptionsPage());

load();

// ---------- ayarlar ekranı ----------

const form = $("settings");
let savedTimer = 0;

function fillSettings(cfg) {
  for (const [k, v] of Object.entries(cfg)) {
    const el = form.elements[k];
    if (!el) continue;
    if (el.type === "checkbox") el.checked = v;
    else el.value = v;
  }
  syncSettingsUi();
}

function readSettings() {
  const out = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    const el = form.elements[k];
    if (!el) continue;
    if (el.type === "checkbox") out[k] = el.checked;
    else if (el.value !== "") out[k] = Number(el.value);
  }
  return out;
}

// Bağımlı satırları ve gösterilen değerleri güncelle
function syncSettingsUi() {
  $("volume-out").textContent = `%${form.elements.defaultVolume.value}`;
  $("volume-row").classList.toggle("disabled", !form.elements.autoUnmute.checked);
}

async function persist({ normalize = false } = {}) {
  const clean = await saveSettings(readSettings());
  if (normalize) fillSettings(clean); // sınır dışı değerleri düzeltilmiş haliyle göster
  pruneEntries().then(load); // kayıt sınırı düşürüldüyse fazlalığı hemen sil
  const s = $("saved");
  s.textContent = "Kaydedildi";
  s.classList.add("show");
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => s.classList.remove("show"), 1200);
}

form.addEventListener("input", (ev) => {
  syncSettingsUi();
  // Sayı alanlarını yazarken değil, alandan çıkınca kaydet (ara değerler sınırlanmasın)
  if (ev.target.type !== "number") persist();
});
form.addEventListener("change", (ev) => {
  if (ev.target.type === "number") persist({ normalize: true });
});
form.addEventListener("submit", (ev) => { ev.preventDefault(); persist({ normalize: true }); });

$("reset-settings").addEventListener("click", async () => {
  fillSettings(DEFAULT_SETTINGS);
  await persist();
});

function showSettings(open) {
  $("main-view").hidden = open;
  $("settings-view").hidden = !open;
  (open ? $("close-settings") : $("open-settings")).focus();
}

$("open-settings").addEventListener("click", async () => {
  fillSettings(await loadSettings());
  showSettings(true);
});
$("close-settings").addEventListener("click", () => showSettings(false));
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && !$("settings-view").hidden && !$("confirm").open) {
    ev.preventDefault();
    showSettings(false);
  }
});
