"use strict";

// Ayar formu ve onay penceresi tek yerde, popup.html'de durur; bu sayfa onları oradan alır.
async function mountSettings() {
  await loadLanguage();
  const html = await (await fetch("popup.html")).text();
  const popup = new DOMParser().parseFromString(html, "text/html");
  $("settings-slot").replaceWith(document.importNode(popup.getElementById("settings"), true));
  document.body.append(document.importNode(popup.getElementById("confirm"), true));
  translatePage(); // yeni eklenen form ve pencere için
  const fill = setupSettings({ onLanguage: () => show("", "") }); // eski dildeki sonuç yazısı kalmasın
  fill(await loadSettings());
}

const ready = mountSettings().then(() => {
  // Geçmiş penceresindeki "İçe aktar" doğrudan bu bölüme gelir
  if (location.hash !== "#ice-aktar") return;
  $("ice-aktar").scrollIntoView({ block: "center" });
  $("import").focus();
});

function show(text, cls) {
  $("result").textContent = text;
  $("result").className = cls;
}

async function readEntries(file) {
  const data = JSON.parse(await file.text());
  if (!Array.isArray(data)) throw new Error("format");
  return data;
}

// Dosyadaki kayıtları geçmişe ekler, kullanıcıya gösterilecek özeti döndürür.
async function importEntries(data) {
  const { maxEntries } = await loadSettings();
  const stored = await chrome.storage.local.get(null);
  const all = Object.fromEntries(Object.entries(stored).filter(([k]) => k.startsWith(KEY_PREFIX)));
  const before = Object.keys(all);
  const fresh = new Set(); // dosyadan gelen, geçmiştekinden yeni kayıtlar
  let invalid = 0;
  for (const raw of data) {
    const e = sanitizeEntry(raw);
    if (!e) { invalid++; continue; }
    const key = KEY_PREFIX + e.vodId;
    if (all[key] && e.updatedAt <= (all[key].updatedAt || 0)) continue;
    all[key] = e;
    fresh.add(key);
  }
  const valid = data.length - invalid;

  // Sınıra sığmayan en eski kayıtlar yazılmaz; geçmişten silinecek varsa önce sor.
  const keep = new Set(Object.keys(all)
    .sort((a, b) => (all[b].updatedAt || 0) - (all[a].updatedAt || 0)).slice(0, maxEntries));
  const dropped = before.filter((k) => !keep.has(k));
  if (fresh.size && dropped.length) {
    const ok = await confirmDialog({
      title: t("pruneAsk", dropped.length),
      text: t("importPruneText", dropped.length, maxEntries),
      okLabel: t("importPruneOk"),
    });
    if (!ok) return t("importCancelled");
  }

  const added = [...fresh].filter((k) => keep.has(k));
  if (added.length) await chrome.storage.local.set(Object.fromEntries(added.map((k) => [k, all[k]])));
  if (fresh.size && dropped.length) await chrome.storage.local.remove(dropped);

  const left = fresh.size - added.length;
  const parts = [added.length ? t("imported", added.length)
    : t(valid ? "importNothingNew" : "importNoneValid")];
  if (left) parts.push(t("importOverLimit", left, maxEntries));
  if (valid && !fresh.size) parts.push(t("importUpToDate"));
  if (invalid && valid) parts.push(t("importInvalid", invalid));
  return parts.join(" ");
}

$("import").addEventListener("change", async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  let data;
  try {
    data = await readEntries(file);
  } catch {
    show(t("importUnreadable"), "err");
    return;
  } finally {
    ev.target.value = ""; // aynı dosya yeniden seçilebilsin
  }
  try {
    await ready;
    show(await importEntries(data), "ok");
  } catch {
    show(t("importWriteFailed"), "err");
  }
});
