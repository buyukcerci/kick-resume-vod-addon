"use strict";
// popup ve seçenekler sayfasının ortak yardımcıları.

const KEY_PREFIX = "vod:";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_ENTRIES = 1000; // content.js ile aynı olmalı
const CHANNEL_RE = /^[A-Za-z0-9_.-]{1,64}$/;

const fmt = (sec) => {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

const num = (x, def = 0) => (typeof x === "number" && isFinite(x) && x >= 0 ? x : def);

// Bir kaydı doğrula ve eksiklerini tamamla. Geçersizse null döner.
// URL hiçbir zaman kayıttan alınmaz; her zaman kanal + VOD id'den kick.com adresi kurulur.
function sanitizeEntry(e) {
  if (!e || typeof e !== "object") return null;
  const vodId = String(e.vodId || "").toLowerCase();
  const channel = String(e.channel || "");
  if (!UUID_RE.test(vodId) || !CHANNEL_RE.test(channel)) return null;
  const duration = num(e.duration);
  const position = Math.min(num(e.position), duration || Infinity);
  const now = Date.now();
  const updatedAt = Math.min(num(e.updatedAt, now), now);
  const title = typeof e.title === "string" && e.title.trim() ? e.title.trim().slice(0, 300) : `${channel} yayını`;
  return {
    vodId,
    channel,
    url: `https://kick.com/${channel}/videos/${vodId}`,
    title,
    position,
    duration,
    finished: e.finished === true,
    firstWatchedAt: Math.min(num(e.firstWatchedAt, updatedAt), updatedAt),
    updatedAt,
  };
}

// En fazla MAX_ENTRIES kayıt tut; en eski güncellenenleri sil.
async function pruneEntries() {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith(KEY_PREFIX));
  if (keys.length <= MAX_ENTRIES) return;
  keys.sort((a, b) => (all[a]?.updatedAt || 0) - (all[b]?.updatedAt || 0));
  await chrome.storage.local.remove(keys.slice(0, keys.length - MAX_ENTRIES));
}

async function loadEntries() {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([k]) => k.startsWith(KEY_PREFIX))
    .map(([, v]) => sanitizeEntry(v))
    .filter(Boolean)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
