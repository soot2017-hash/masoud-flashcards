"use strict";

const SCREENS = ["today", "vocab", "skills", "progress", "sources", "settings"];
const NAV_ROOTS = ["today", "vocab", "skills", "progress"];
const TITLES = {
  today: "مسیر امروز",
  vocab: "واژگان",
  skills: "مهارت‌ها",
  progress: "پیشرفت",
  sources: "منابع",
  settings: "تنظیمات",
};

const DB_NAME = "ielts-coach";
const DB_VERSION = 1;
const MIGRATIONS = {
  1: (db) => {
    if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
  },
};
const BACKUP_INTERVAL_DAYS = 7;

let db = null;

function openDb() {
  return new Promise((resolve) => {
    if (!("indexedDB" in window)) return resolve(null);
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const target = req.result;
      for (let v = event.oldVersion + 1; v <= DB_VERSION; v++) {
        if (MIGRATIONS[v]) MIGRATIONS[v](target);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
}

function kvGet(key) {
  return new Promise((resolve) => {
    if (!db) return resolve(null);
    const tx = db.transaction("kv", "readonly");
    const req = tx.objectStore("kv").get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => resolve(null);
  });
}

function kvSet(key, value) {
  return new Promise((resolve) => {
    if (!db) return resolve(false);
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(value, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === "light" || theme === "dark") root.dataset.theme = theme;
  else delete root.dataset.theme;
}

async function loadTheme() {
  applyTheme(await kvGet("theme"));
}

async function cycleTheme() {
  const current = (await kvGet("theme")) || "system";
  const next = current === "system" ? "light" : current === "light" ? "dark" : "system";
  applyTheme(next);
  await kvSet("theme", next);
  showStatus(next === "system" ? "پوسته: مطابق سیستم" : next === "light" ? "پوسته: روشن" : "پوسته: تیره");
}

let statusTimer = null;
function showStatus(message, millis) {
  const el = document.getElementById("status");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    el.hidden = true;
  }, millis || 2500);
}

function currentScreen() {
  const hash = location.hash.replace(/^#\/?/, "") || "today";
  return SCREENS.includes(hash) ? hash : "today";
}

function render() {
  const screen = currentScreen();
  for (const name of SCREENS) {
    document.getElementById("screen-" + name).hidden = name !== screen;
  }
  document.getElementById("screen-title").textContent = TITLES[screen];
  const back = document.getElementById("back");
  back.hidden = !["sources", "settings"].includes(screen);
  for (const btn of document.querySelectorAll("nav button")) {
    const target = btn.dataset.nav.replace("#/", "");
    if (target === screen) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }
}

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function readAllRows(store) {
  return new Promise((resolve, reject) => {
    const rows = [];
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        rows.push({ key: cursor.key, value: cursor.value });
        cursor.continue();
      } else resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

async function exportData() {
  if (!db) return showStatus("پایگاه داده در دسترس نیست");
  const dump = { app: "ielts-coach", schemaVersion: DB_VERSION, stores: {} };
  for (const name of db.objectStoreNames) {
    const tx = db.transaction(name, "readonly");
    dump.stores[name] = await readAllRows(tx.objectStore(name));
  }
  const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ielts-coach-export.json";
  a.click();
  URL.revokeObjectURL(url);
  await kvSet("last-backup", new Date().toISOString());
  showStatus("خروجی ذخیره شد");
}

function validateDump(dump) {
  if (!dump || dump.app !== "ielts-coach" || typeof dump.stores !== "object") return false;
  if (!Number.isInteger(dump.schemaVersion) || dump.schemaVersion < 1 || dump.schemaVersion > DB_VERSION) {
    return false;
  }
  return Object.values(dump.stores).every(
    (rows) =>
      Array.isArray(rows) &&
      rows.every((row) => row !== null && typeof row === "object" && row.key !== undefined && "value" in row)
  );
}

async function importData(file) {
  if (!db) return showStatus("پایگاه داده در دسترس نیست");
  const text = await file.text();
  let dump;
  try {
    dump = JSON.parse(text);
  } catch {
    return showStatus("فایل معتبر نیست");
  }
  if (!validateDump(dump)) return showStatus("فایل معتبر نیست");
  const ok = confirm(
    "بازیابی، همه‌ی داده‌های فعلی این برنامه را بازنویسی می‌کند. ادامه می‌دهید؟"
  );
  if (!ok) return showStatus("بازیابی لغو شد");
  for (const [name, rows] of Object.entries(dump.stores)) {
    if (!db.objectStoreNames.contains(name)) continue;
    await new Promise((resolve) => {
      const tx = db.transaction(name, "readwrite");
      const store = tx.objectStore(name);
      store.clear();
      for (const row of rows) store.put(row.value, row.key);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  }
  await loadTheme();
  showStatus("بازیابی انجام شد");
}

async function maybeRemindBackup() {
  const last = await kvGet("last-backup");
  const due =
    !last ||
    Date.now() - new Date(last).getTime() > BACKUP_INTERVAL_DAYS * 24 * 60 * 60 * 1000;
  if (due) {
    showStatus("وقت پشتیبان‌گیری است؛ از تنظیمات، خروجی JSON بگیرید.", 6000);
  }
}

function bindUpdateBanner() {
  const banner = document.getElementById("update-banner");
  const button = document.getElementById("update-btn");
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").then((registration) => {
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          banner.hidden = false;
        }
      });
    });
  });
  button.addEventListener("click", () => {
    navigator.serviceWorker.controller.postMessage({ type: "SKIP_WAITING" });
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!banner.hidden) location.reload();
  });
}

function bindOfflineBanner() {
  const banner = document.getElementById("offline-banner");
  const update = () => {
    banner.hidden = navigator.onLine;
  };
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  update();
}

async function loadSources() {
  const list = document.getElementById("sources-list");
  try {
    const res = await fetch("./data/sources.json");
    if (!res.ok) throw new Error("bad status");
    const sources = await res.json();
    list.textContent = "";
    for (const s of sources) {
      const card = document.createElement("div");
      card.className = "source-card";
      const b = document.createElement("b");
      b.textContent = s.name;
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = s.use;
      const licence = document.createElement("p");
      licence.className = "licence";
      licence.textContent = "مجوز: " + s.licence;
      const a = document.createElement("a");
      a.href = s.url;
      a.rel = "noopener";
      a.textContent = s.url;
      card.append(b, p, licence, a);
      list.append(card);
    }
  } catch {
    list.textContent = "";
    const err = document.createElement("div");
    err.className = "empty-state";
    const title = document.createElement("p");
    title.className = "empty-title";
    title.textContent = "بارگذاری منابع ناموفق بود";
    const hint = document.createElement("p");
    hint.className = "muted";
    hint.textContent = "اتصال را بررسی کنید و دوباره تلاش کنید.";
    err.append(title, hint);
    list.append(err);
  }
}

async function requestPersistentStorage() {
  if (navigator.storage && navigator.storage.persist) {
    await navigator.storage.persist();
  }
}

async function init() {
  db = await openDb();
  await loadTheme();
  bindOfflineBanner();
  bindUpdateBanner();
  await requestPersistentStorage();
  await loadSources();
  await maybeRemindBackup();
  render();
}

document.addEventListener("DOMContentLoaded", () => {
  window.addEventListener("hashchange", render);
  document.getElementById("back").addEventListener("click", () => history.back());
  document.getElementById("theme-toggle").addEventListener("click", cycleTheme);
  document.getElementById("export-btn").addEventListener("click", exportData);
  document.getElementById("add-word").addEventListener("click", () => showStatus("افزودن واژه در فاز ۲ فعال می‌شود"));
  for (const btn of document.querySelectorAll("[data-nav]")) {
    btn.addEventListener("click", () => navigate(btn.dataset.nav));
  }
  for (const btn of document.querySelectorAll(".skill-list [data-soon]")) {
    btn.addEventListener("click", () => showStatus("این بخش در فازهای بعدی ساخته می‌شود"));
  }
  const importBtn = document.getElementById("import-btn");
  const importFile = document.getElementById("import-file");
  importBtn.addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", () => {
    if (importFile.files[0]) importData(importFile.files[0]);
    importFile.value = "";
  });
  fetch("./build-info.json")
    .then((r) => r.json())
    .then((info) => {
      document.getElementById("build-info").textContent = "IELTS Coach — build " + info.build_id;
    })
    .catch(() => {});
  init();
});
