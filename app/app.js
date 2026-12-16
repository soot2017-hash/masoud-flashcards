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

let db = null;

function openDb() {
  return new Promise((resolve) => {
    if (!("indexedDB" in window)) return resolve(null);
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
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
function showStatus(message) {
  const el = document.getElementById("status");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    el.hidden = true;
  }, 2500);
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

async function exportData() {
  if (!db) return showStatus("پایگاه داده در دسترس نیست");
  const dump = { app: "ielts-coach", version: DB_VERSION, stores: {} };
  const names = [...db.objectStoreNames];
  await Promise.all(
    names.map(
      (name) =>
        new Promise((resolve) => {
          const tx = db.transaction(name, "readonly");
          const store = tx.objectStore(name);
          const out = [];
          const cursorReq = store.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (cursor) {
              out.push({ key: cursor.key, value: cursor.value });
              cursor.continue();
            } else resolve();
          };
          cursorReq.onerror = () => resolve();
          tx.oncomplete = () => {
            dump.stores[name] = out;
            resolve();
          };
        })
    )
  );
  const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ielts-coach-export.json";
  a.click();
  URL.revokeObjectURL(url);
  showStatus("خروجی ذخیره شد");
}

function importData(file) {
  if (!db) return showStatus("پایگاه داده در دسترس نیست");
  const reader = new FileReader();
  reader.onload = async () => {
    let dump;
    try {
      dump = JSON.parse(reader.result);
    } catch {
      return showStatus("فایل معتبر نیست");
    }
    if (dump.app !== "ielts-coach" || typeof dump.stores !== "object") {
      return showStatus("فایل معتبر نیست");
    }
    for (const [name, rows] of Object.entries(dump.stores)) {
      if (!db.objectStoreNames.contains(name) || !Array.isArray(rows)) continue;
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
  };
  reader.readAsText(file);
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
    err.innerHTML = '<p class="empty-title">بارگذاری منابع ناموفق بود</p><p class="muted">اتصال را بررسی کنید و دوباره تلاش کنید.</p>';
    list.append(err);
  }
}

async function init() {
  db = await openDb();
  await loadTheme();
  bindOfflineBanner();
  await loadSources();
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

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
