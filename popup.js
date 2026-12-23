"use strict";

const ago = (ts) => {
  if (!ts) return "tarihi bilinmiyor"; // zamansız içe aktarılmış kayıt
  const d = (Date.now() - ts) / 1000;
  if (d < 60) return "az önce";
  if (d < 3600) return `${Math.floor(d / 60)} dk önce`;
  if (d < 86400) return `${Math.floor(d / 3600)} sa önce`;
  if (d < 86400 * 30) return `${Math.floor(d / 86400)} gün önce`;
  return new Date(ts).toLocaleDateString("tr-TR");
};

const PAGE_SIZE = 100; // listeye bir seferde eklenen satır

let entries = [];
let shown = [];   // aramayla eşleşenler
let drawn = 0;    // bunlardan listeye çizilenler

const searchText = (e) => `${e.channel} ${e.title}`.toLocaleLowerCase("tr-TR");

async function load() {
  entries = (await loadEntries()).map((e) => ({ ...e, search: searchText(e) }));
  render();
}

function render() {
  const q = $("search").value.trim().toLocaleLowerCase("tr-TR");
  shown = q ? entries.filter((e) => e.search.includes(q)) : entries;
  drawn = 0;
  $("list").textContent = "";
  $("list").scrollTop = 0;
  drawMore();
  updateSummary();
}

// Uzun geçmişte bütün satırları baştan çizmek yavaş; kaydırdıkça ekle.
function drawMore() {
  const next = shown.slice(drawn, drawn + PAGE_SIZE);
  $("list").append(...next.map(row));
  drawn += next.length;
}

function updateSummary() {
  const searching = $("search").value.trim() !== "";
  $("empty").hidden = entries.length > 0;
  $("no-match").hidden = !entries.length || shown.length > 0;
  $("count").textContent = !entries.length ? ""
    : searching ? `${shown.length} / ${entries.length} VOD` : `${entries.length} VOD`;
}

function row(e) {
  const li = document.createElement("li");
  if (e.finished) li.className = "done";

  const info = document.createElement("a");
  info.className = "info";
  info.href = e.url;
  info.target = "_blank";
  info.rel = "noopener";
  info.title = e.previousPosition ? `${e.url}\nÖnceki konum: ${fmt(e.previousPosition)}` : e.url;
  info.addEventListener("click", (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return; // yeni sekme/pencere isteğini tarayıcıya bırak
    ev.preventDefault();
    openVod(e);
  });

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
  del.setAttribute("aria-label", `Geçmişten sil: ${title.textContent}`);
  del.textContent = "✕";
  del.addEventListener("click", async () => {
    await chrome.storage.local.remove(KEY_PREFIX + e.vodId);
    entries = entries.filter((x) => x !== e);
    if (shown.includes(e)) { shown = shown.filter((x) => x !== e); drawn--; }
    // Listeyi baştan çizme: kaydırma yeri ve klavye odağı kalsın
    const near = li.nextElementSibling || li.previousElementSibling;
    li.remove();
    if (drawn < shown.length) $("list").append(row(shown[drawn++])); // silinenin yerini doldur
    (near?.querySelector(".del") || $("search")).focus();
    updateSummary();
  });

  li.append(info, del);
  return li;
}

// VOD bir sekmede zaten açıksa yenisini açma, ona geç: aynı VOD iki sekmede oynamasın.
// Sekmelerin adresini okumak ek izin isterdi; onun yerine içerik betiğine sorulur.
async function openVod(e) {
  try {
    const { tab, mini } = await findOpenTab(e.vodId);
    // Video mini oynatıcıdaysa sekmeyi VOD sayfasına geri götür
    await chrome.tabs.update(tab.id, { active: true, ...(mini ? { url: e.url } : {}) });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch { // açık değil ya da sekme bu arada kapandı
    await chrome.tabs.create({ url: e.url });
  }
  window.close();
}

async function findOpenTab(vodId) {
  const tabs = await chrome.tabs.query({ discarded: false });
  const timeout = new Promise((resolve) => setTimeout(resolve, 300)); // donmuş sekme cevap vermeyebilir
  const answers = await Promise.all(tabs.map((tab) => Promise.race([
    chrome.tabs.sendMessage(tab.id, { type: "kvr-which-vod" })
      .then((r) => (r?.vodId === vodId ? { tab, mini: r.mini } : null))
      .catch(() => null), // Kick sekmesi değil
    timeout,
  ])));
  const hits = answers.filter(Boolean);
  return hits.find((h) => !h.mini) || hits[0] || null;
}

$("search").addEventListener("input", render);
$("list").addEventListener("scroll", () => {
  const list = $("list");
  if (drawn < shown.length && list.scrollTop + list.clientHeight > list.scrollHeight - 300) drawMore();
});

$("clear").addEventListener("click", async () => {
  // Popup'ta gösterilemeyen (geçersiz) kayıtlar dahil tüm VOD kayıtlarını sil
  const keys = await entryKeys();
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
  const blob = new Blob([JSON.stringify(entries.map(({ search, ...e }) => e), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `kick-izleme-gecmisi-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// Dosya seçme penceresi Chromium'da popup'ı kapattığı için içe aktarma ayrı sekmede yapılır.
$("import").addEventListener("click", () =>
  chrome.tabs.create({ url: chrome.runtime.getURL("options.html#ice-aktar") }));

load();

// ---------- ayarlar ekranı ----------

const fillSettings = setupSettings({ onPruned: load });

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
