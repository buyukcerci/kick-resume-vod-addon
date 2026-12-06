"use strict";

const result = document.getElementById("result");

function show(text, cls) {
  result.textContent = text;
  result.className = cls;
}

document.getElementById("import").addEventListener("change", async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data)) throw new Error("format");
    const current = await chrome.storage.local.get(null);
    const toSet = {};
    let skipped = 0;
    for (const raw of data) {
      const e = sanitizeEntry(raw);
      if (!e) { skipped++; continue; }
      const key = KEY_PREFIX + e.vodId;
      const existing = toSet[key] || current[key];
      if (!existing || e.updatedAt > (existing.updatedAt || 0)) toSet[key] = e;
    }
    await chrome.storage.local.set(toSet);
    await pruneEntries();
    const n = Object.keys(toSet).length;
    show(`${n} VOD içe aktarıldı.` + (skipped ? ` ${skipped} geçersiz kayıt atlandı.` : ""), "ok");
  } catch {
    show("Dosya okunamadı. Bu eklentiden dışa aktarılmış bir JSON dosyası seç.", "err");
  }
});
