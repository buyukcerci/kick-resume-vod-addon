"use strict";
// popup, seçenekler sayfası ve içerik betiğinin ortak yardımcıları. Metinler i18n.js'ten gelir.

const KEY_PREFIX = "vod:";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// ---------- ayarlar ----------
const SETTINGS_KEY = "settings";
const DEFAULT_SETTINGS = Object.freeze({
  language: "auto",        // arayüz dili; "auto" tarayıcının dili
  autoResume: true,        // VOD açılınca kaldığı yere sar
  showToast: true,         // "Kaldığın yerden devam" bildirimini göster
  autoUnmute: true,        // sesi otomatik aç
  defaultVolume: 50,       // ses 0 ise bu seviyeye getir (%)
  minResumeSec: 15,        // bundan kısa ilerleme için sarma yapılmaz
  finishedMarginSec: 60,   // sona bu kadar kala "izlendi" sayılır (en çok sürenin %10'u)
  maxEntries: 1000,        // en fazla bu kadar VOD saklanır
});
// Sayısal ayarların sınırları
const SETTING_LIMITS = Object.freeze({
  defaultVolume: [1, 100],
  minResumeSec: [0, 600],
  finishedMarginSec: [0, 1800],
  maxEntries: [50, 10000],
});

// Seçmeli ayarların alabileceği değerler
const SETTING_CHOICES = Object.freeze({
  language: ["auto", ...Object.keys(MESSAGES)],
});

function sanitizeSettings(raw) {
  const out = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== "object") return out;
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    const def = DEFAULT_SETTINGS[k];
    const v = raw[k];
    if (SETTING_CHOICES[k]) {
      if (SETTING_CHOICES[k].includes(v)) out[k] = v;
    } else if (typeof def === "boolean") {
      if (typeof v === "boolean") out[k] = v;
    } else if (typeof v === "number" && isFinite(v)) {
      const [lo, hi] = SETTING_LIMITS[k];
      out[k] = Math.round(Math.min(hi, Math.max(lo, v)));
    }
  }
  return out;
}

async function loadSettings() {
  const res = await chrome.storage.local.get(SETTINGS_KEY);
  return sanitizeSettings(res[SETTINGS_KEY]);
}

async function saveSettings(settings) {
  const clean = sanitizeSettings(settings);
  await chrome.storage.local.set({ [SETTINGS_KEY]: clean });
  return clean;
}
const CHANNEL_RE = /^[A-Za-z0-9_.-]{1,64}$/;

const fmt = (sec) => {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

// Sona ne kadar kala "izlendi" sayılacağı. Kısa VOD'lar daha başında izlenmiş sayılmasın
// diye pay, sürenin %10'unu geçemez.
const finishedMargin = (dur, marginSec) => Math.min(marginSec, dur * 0.1);

const num = (x, def = 0) => (typeof x === "number" && isFinite(x) && x >= 0 ? x : def);

// Adres kayıtta tutulmaz; her zaman kanal + VOD id'den kurulur.
const vodUrl = (e) => `https://kick.com/${e.channel}/videos/${e.vodId}`;

// Bir kaydı doğrula ve eksiklerini tamamla. Geçersizse null döner.
function sanitizeEntry(e) {
  if (!e || typeof e !== "object") return null;
  const vodId = String(e.vodId || "").toLowerCase();
  const channel = String(e.channel || "");
  if (!UUID_RE.test(vodId) || !CHANNEL_RE.test(channel)) return null;
  const duration = num(e.duration);
  const position = Math.min(num(e.position), duration || Infinity);
  const now = Date.now();
  // Zamanı bilinmeyen kayıt en eski sayılır (0); daha yeni bir ilerlemenin yerine geçmesin.
  const updatedAt = Math.min(num(e.updatedAt), now);
  const previousPosition = Math.min(num(e.previousPosition), duration || Infinity);
  const given = typeof e.title === "string" ? e.title.trim().slice(0, 300) : "";
  const title = given && !isUntitled(given, channel) ? given : t("untitled", channel);
  return {
    vodId,
    channel,
    title,
    position,
    duration,
    finished: e.finished === true,
    firstWatchedAt: Math.min(num(e.firstWatchedAt, updatedAt), updatedAt),
    updatedAt,
    ...(previousPosition ? { previousPosition } : {}),
    ...(typeof e.viaT === "string" && /^\w{1,16}$/.test(e.viaT) ? { viaT: e.viaT } : {}),
  };
}

// VOD kayıtlarının anahtarları. Tarayıcı destekliyorsa kayıtların içeriği hiç okunmaz.
async function entryKeys() {
  const keys = chrome.storage.local.getKeys
    ? await chrome.storage.local.getKeys()
    : Object.keys(await chrome.storage.local.get(null));
  return keys.filter((k) => k.startsWith(KEY_PREFIX));
}

// En fazla maxEntries kayıt tut; en eski güncellenenleri sil. Silinen anahtarları döndürür.
async function pruneEntries() {
  const { maxEntries } = await loadSettings();
  if ((await entryKeys()).length <= maxEntries) return [];
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith(KEY_PREFIX));
  keys.sort((a, b) => (all[a]?.updatedAt || 0) - (all[b]?.updatedAt || 0));
  const old = keys.slice(0, Math.max(0, keys.length - maxEntries));
  await chrome.storage.local.remove(old);
  return old;
}

async function loadEntries() {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([k]) => k.startsWith(KEY_PREFIX))
    .map(([, v]) => sanitizeEntry(v))
    .filter(Boolean)
    .map((e) => ({ ...e, url: vodUrl(e) }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
