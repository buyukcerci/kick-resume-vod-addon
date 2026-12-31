"use strict";
// Arayüzün bütün metinleri ve dil seçimi. Popup, seçenekler sayfası ve içerik betiği kullanır.
// Yeni bir metin iki dile de eklenmeli. Değişken içeren metinler işlevdir.
// Eklentinin adı ve açıklaması burada değil, _locales klasöründedir: onları tarayıcı okur
// ve her zaman kendi dilinde gösterir.

// İngilizcede sayıya göre tekil ya da çoğul yazar.
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const vods = (n) => plural(n, "VOD", "VODs");

const MESSAGES = {
  tr: {
    // ortak
    untitled: (channel) => `${channel} yayını`,
    settings: "Ayarlar",
    cancel: "Vazgeç",

    // video üstündeki bildirimler
    resumed: (at) => `⏯ Kaldığın yerden devam: ${at}`,
    startOver: "Baştan başla",
    backTo: (at) => `${at} konumuna dön`,
    leftOffAt: (at) => `Daha önce ${at} konumunda kalmıştın.`,
    watchedInOtherTab: (at) => `Bu VOD'u başka sekmede ${at} konumuna kadar izledin.`,
    goThere: "Oraya dön",
    entryDeleted: "Bu VOD geçmişten silindi, ilerlemen artık kaydedilmiyor.",
    saveAgain: "Yeniden kaydet",
    extensionUpdated: "Eklenti güncellendi. İlerlemenin kaydedilmesi için sayfayı yenile.",
    reloadPage: "Sayfayı yenile",
    close: "Kapat",

    // geçmiş penceresi
    historyPage: "Kick izleme geçmişi",
    history: "İzleme geçmişi",
    search: "Kanal veya başlık ara",
    searchPlaceholder: "Kanal veya başlık ara…",
    historyEmpty: "Henüz kayıtlı bir VOD yok. Kick'te bir yayın geçmişi izlemeye başla, ilerlemen burada görünecek.",
    noMatch: "Sonuç yok. Başka bir kanal ya da başlık dene.",
    count: (n) => `${n} VOD`,
    countFound: (n, total) => `${n} / ${total} VOD`,
    dateUnknown: "tarihi bilinmiyor",
    justNow: "az önce",
    minutesAgo: (n) => `${n} dk önce`,
    hoursAgo: (n) => `${n} sa önce`,
    daysAgo: (n) => `${n} gün önce`,
    date: (ts) => new Date(ts).toLocaleDateString("tr-TR"),
    watched: "✓ İzlendi",
    previousPosition: (at) => `Önceki konum: ${at}`,
    remove: "Geçmişten sil",
    removeTitle: (title) => `Geçmişten sil: ${title}`,
    exportHistory: "Dışa aktar",
    exportHint: "Geçmişi JSON olarak indir",
    exportFile: "kick-izleme-gecmisi",
    importHistory: "İçe aktar",
    importHint: "JSON dosyasından geçmişi yükle (yeni sekmede açılır)",
    clear: "Tümünü sil",
    clearAsk: "Tüm geçmiş silinsin mi?",
    clearText: (n) => `${n} VOD'un izleme ilerlemesi kalıcı olarak silinecek. Bu işlem geri alınamaz.`,

    // ayarlar
    back: "Geri",
    language: "Dil",
    languageHint: "Otomatik, tarayıcının dilini kullanır.",
    languageAuto: "Otomatik",
    resumeSection: "Kaldığın yerden devam",
    autoResume: "Otomatik devam et",
    autoResumeHint: "VOD açılınca kaldığın yere sarar.",
    showToast: "Bildirimi göster",
    showToastHint: "\"Kaldığın yerden devam\" ve \"Baştan başla\" düğmesi.",
    minResume: "En az ilerleme",
    minResumeHint: "Bundan az izlenen VOD'lar baştan başlar.",
    finishedMargin: "İzlendi sayılma",
    finishedMarginHint: "Sonuna bu kadar kala VOD izlenmiş sayılır.",
    seconds: "sn",
    soundSection: "Ses",
    autoUnmute: "Sesi otomatik aç",
    autoUnmuteHint: "Tarayıcı izin vermezse ilk tıklamada açılır.",
    volume: "Ses seviyesi",
    volumeHint: "Ses tamamen kısıksa bu seviyeye getirilir.",
    percent: (n) => `%${n}`,
    historySection: "Geçmiş",
    maxEntries: "En fazla kayıt",
    maxEntriesHint: "Aşılınca en eski VOD'lar silinir.",
    maxEntriesUnit: "VOD",
    savedInstantly: "Değişiklikler anında kaydedilir.",
    resetSettings: "Varsayılanlara dön",
    saved: "Kaydedildi",
    saveFailed: "Kaydedilemedi",
    pressEnter: "Uygulamak için Enter'a bas",
    pruneAsk: (n) => `${n} eski kayıt silinsin mi?`,
    pruneText: (n, max) => `Yeni sınır ${max} kayıt. Sınırı aşan en eski ${n} VOD'un izleme ilerlemesi kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
    pruneOk: (n) => `${n} kaydı sil`,

    // seçenekler sayfası: içe aktarma
    optionsPage: "Kick VOD – Ayarlar ve içe aktarma",
    importTitle: "Geçmişi içe aktar",
    importHelp: "Bu eklentiden dışa aktardığın JSON dosyasını seç. Aynı VOD zaten kayıtlıysa daha yeni olan kayıt tutulur.",
    chooseFile: "Dosya seç",
    importPruneText: (n, max) => `Dosyadakilerle birlikte ${max} kayıt sınırı aşılıyor. Yer açmak için geçmişindeki en eski ${n} kayıt kalıcı olarak silinecek. İstemiyorsan vazgeç ve önce yukarıdan sınırı artır.`,
    importPruneOk: "Sil ve aktar",
    importCancelled: "İçe aktarılmadı, geçmişin değişmedi.",
    imported: (n) => `${n} VOD içe aktarıldı.`,
    importNothingNew: "Yeni kayıt eklenmedi.",
    importNoneValid: "Dosyada geçerli kayıt yok.",
    importOverLimit: (n, max) => `${max} kayıt sınırına sığmayan en eski ${n} kayıt alınmadı.`,
    importUpToDate: "Geçmişin zaten güncel.",
    importInvalid: (n) => `${n} geçersiz kayıt atlandı.`,
    importUnreadable: "Dosya okunamadı. Bu eklentiden dışa aktarılmış bir JSON dosyası seç.",
    importWriteFailed: "Kayıtlar yazılamadı, geçmişin değişmedi. Tarayıcının eklentiye ayırdığı alan dolmuş olabilir.",
  },

  en: {
    // ortak
    untitled: (channel) => `${channel} stream`,
    settings: "Settings",
    cancel: "Cancel",

    // video üstündeki bildirimler
    resumed: (at) => `⏯ Resumed where you left off: ${at}`,
    startOver: "Start over",
    backTo: (at) => `Go back to ${at}`,
    leftOffAt: (at) => `You left off at ${at} last time.`,
    watchedInOtherTab: (at) => `You watched this VOD up to ${at} in another tab.`,
    goThere: "Go there",
    entryDeleted: "This VOD was removed from your history, so your progress is no longer saved.",
    saveAgain: "Save again",
    extensionUpdated: "The extension was updated. Reload the page to keep saving your progress.",
    reloadPage: "Reload page",
    close: "Close",

    // geçmiş penceresi
    historyPage: "Kick watch history",
    history: "Watch history",
    search: "Search channels or titles",
    searchPlaceholder: "Search channels or titles…",
    historyEmpty: "No saved VODs yet. Start watching a past broadcast on Kick and your progress will show up here.",
    noMatch: "No results. Try another channel or title.",
    count: vods,
    countFound: (n, total) => `${n} / ${vods(total)}`,
    dateUnknown: "date unknown",
    justNow: "just now",
    minutesAgo: (n) => `${n} min ago`,
    hoursAgo: (n) => `${n} hr ago`,
    daysAgo: (n) => `${plural(n, "day", "days")} ago`,
    // Ay adıyla yazılır: 3/4/2026 her ülkede aynı gün anlaşılmaz.
    date: (ts) => new Date(ts).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }),
    watched: "✓ Watched",
    previousPosition: (at) => `Previous position: ${at}`,
    remove: "Remove from history",
    removeTitle: (title) => `Remove from history: ${title}`,
    exportHistory: "Export",
    exportHint: "Download your history as JSON",
    exportFile: "kick-watch-history",
    importHistory: "Import",
    importHint: "Load history from a JSON file (opens in a new tab)",
    clear: "Delete all",
    clearAsk: "Delete your entire history?",
    clearText: (n) => `Your progress in ${vods(n)} will be permanently deleted. This can't be undone.`,

    // ayarlar
    back: "Back",
    language: "Language",
    languageHint: "Automatic follows your browser's language.",
    languageAuto: "Automatic",
    resumeSection: "Resume where you left off",
    autoResume: "Resume automatically",
    autoResumeHint: "Jumps to where you left off when a VOD opens.",
    showToast: "Show notification",
    showToastHint: "\"Resumed where you left off\" and \"Start over\".",
    minResume: "Minimum progress",
    minResumeHint: "VODs watched for less than this start over.",
    finishedMargin: "Counts as watched",
    finishedMarginHint: "When this much or less is left of a VOD.",
    seconds: "sec",
    soundSection: "Sound",
    autoUnmute: "Unmute automatically",
    autoUnmuteHint: "On your first click if the browser blocks it.",
    volume: "Volume",
    volumeHint: "Used when the volume is at zero.",
    percent: (n) => `${n}%`,
    historySection: "History",
    maxEntries: "Maximum entries",
    maxEntriesHint: "Past this, the oldest VODs are deleted.",
    maxEntriesUnit: "VODs",
    savedInstantly: "Changes are saved instantly.",
    resetSettings: "Reset to defaults",
    saved: "Saved",
    saveFailed: "Couldn't save",
    pressEnter: "Press Enter to apply",
    pruneAsk: (n) => `Delete ${plural(n, "old entry", "old entries")}?`,
    pruneText: (n, max) => `The new limit is ${max} entries. Your progress in the ${n === 1 ? "oldest VOD" : `${n} oldest VODs`} over the limit will be permanently deleted. This can't be undone.`,
    pruneOk: (n) => `Delete ${plural(n, "entry", "entries")}`,

    // seçenekler sayfası: içe aktarma
    optionsPage: "Kick VOD – Settings and import",
    importTitle: "Import history",
    importHelp: "Choose a JSON file you exported from this extension. If a VOD is already saved, the newer entry is kept.",
    chooseFile: "Choose file",
    importPruneText: (n, max) => `Together with the file, you'd be over the limit of ${max} entries. To make room, the ${n === 1 ? "oldest entry" : `${n} oldest entries`} in your history will be permanently deleted. If you don't want that, cancel and raise the limit above first.`,
    importPruneOk: "Delete and import",
    importCancelled: "Nothing was imported and your history hasn't changed.",
    imported: (n) => `Imported ${vods(n)}.`,
    importNothingNew: "No new entries were added.",
    importNoneValid: "The file has no valid entries.",
    importOverLimit: (n, max) => `Left out the ${n === 1 ? "oldest entry" : `${n} oldest entries`} that didn't fit the limit of ${max}.`,
    importUpToDate: "Your history is already up to date.",
    importInvalid: (n) => `Skipped ${plural(n, "invalid entry", "invalid entries")}.`,
    importUnreadable: "Couldn't read the file. Choose a JSON file exported from this extension.",
    importWriteFailed: "Couldn't save the entries, so your history hasn't changed. The browser's storage for this extension may be full.",
  },
};

// "auto" için tarayıcının dili. Baştan okunur: eklenti güncellenince açık sekmede chrome.* çalışmaz.
const BROWSER_LANGUAGE = /^tr\b/i.test(chrome.i18n.getUILanguage()) ? "tr" : "en";
let language = BROWSER_LANGUAGE;

// choice: "auto", "tr" ya da "en" (ayarlardaki değer). Dil değiştiyse true döner.
function setLanguage(choice) {
  const next = choice === "auto" ? BROWSER_LANGUAGE : choice;
  const changed = next !== language;
  language = next;
  return changed;
}

function t(key, ...args) {
  const message = MESSAGES[language][key];
  return typeof message === "function" ? message(...args) : message;
}

// Başlığı okunamayan VOD'a verilen ad mı? Kayıt başka dildeyken yazılmış olabilir.
const isUntitled = (title, channel) =>
  Object.values(MESSAGES).some((m) => m.untitled(channel) === title);

// Aramada büyük/küçük harf farkını kaldırır. İngilizcede I, İ, ı ve i aynı harf sayılır.
const foldCase = (text) => (language === "tr" ? text.toLocaleLowerCase("tr-TR")
  : text.toLowerCase().replace(/\u0307/g, "").replace(/ı/g, "i"));
