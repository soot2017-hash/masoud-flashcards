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
const DB_VERSION = 2;
const MIGRATIONS = {
  1: (db) => {
    if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
  },
  2: (db) => {
    if (!db.objectStoreNames.contains("cards")) db.createObjectStore("cards", { keyPath: "word" });
  },
};
const BACKUP_INTERVAL_DAYS = 7;
const POS_ORDER = ["n", "v", "a", "s", "r"];
const POS_LABELS = { n: "noun", v: "verb", a: "adjective", s: "adjective", r: "adverb" };
const TRANSLATE_URL = "https://translate.google.com/?sl=en&tl=fa&text=";

const shardCache = new Map();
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

function requestStore(name, mode) {
  return db ? db.transaction(name, mode).objectStore(name) : null;
}

function storeRequest(store, method, ...args) {
  return new Promise((resolve) => {
    if (!store) return resolve(null);
    const req = store[method](...args);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => resolve(null);
  });
}

function kvGet(key) {
  return storeRequest(requestStore("kv", "readonly"), "get", key);
}

function kvSet(key, value) {
  return new Promise((resolve) => {
    const store = requestStore("kv", "readwrite");
    if (!store) return resolve(false);
    store.put(value, key);
    store.transaction.oncomplete = () => resolve(true);
    store.transaction.onerror = () => resolve(false);
  });
}

function cardsStore(mode) {
  return requestStore("cards", mode);
}

function getCard(word) {
  return storeRequest(cardsStore("readonly"), "get", word);
}

function putCard(card) {
  return new Promise((resolve) => {
    const store = cardsStore("readwrite");
    if (!store) return resolve(false);
    store.put(card);
    store.transaction.oncomplete = () => resolve(true);
    store.transaction.onerror = () => resolve(false);
  });
}

function deleteCard(word) {
  return new Promise((resolve) => {
    const store = cardsStore("readwrite");
    if (!store) return resolve(false);
    store.delete(word);
    store.transaction.oncomplete = () => resolve(true);
    store.transaction.onerror = () => resolve(false);
  });
}

function getAllCards() {
  return storeRequest(cardsStore("readonly"), "getAll");
}

function localDay(date) {
  const d = date || new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return d.getFullYear() + "-" + month + "-" + day;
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

function currentRoute() {
  const hash = location.hash.replace(/^#\/?/, "");
  const parts = hash.split("/").filter(Boolean);
  const name = parts[0] || "today";
  const screen = SCREENS.includes(name) ? name : "today";
  return { screen: screen, arg: parts.slice(1).map(decodeURIComponent).join("/") };
}

function render() {
  const route = currentRoute();
  for (const name of SCREENS) {
    document.getElementById("screen-" + name).hidden = name !== route.screen;
  }
  document.getElementById("screen-title").textContent = TITLES[route.screen];
  const subScreens = ["sources", "settings"];
  if (route.screen === "vocab" && route.arg) subScreens.push("vocab");
  document.getElementById("back").hidden = !subScreens.includes(route.screen);
  for (const btn of document.querySelectorAll("nav button")) {
    const target = btn.dataset.nav.replace("#/", "");
    if (target === route.screen) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }
  if (route.screen === "vocab") renderVocab(route.arg);
}

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

async function loadShard(letter) {
  if (shardCache.has(letter)) return shardCache.get(letter);
  const res = await fetch("./data/vocab/" + letter + ".json");
  if (!res.ok) throw new Error("shard missing");
  const text = await res.text();
  const data = JSON.parse(text).words;
  shardCache.set(letter, data);
  return data;
}

function renderVocab(arg) {
  const home = document.getElementById("vocab-home");
  const cardView = document.getElementById("vocab-card");
  if (arg.startsWith("day/")) {
    home.hidden = false;
    cardView.hidden = true;
    showDay(arg.slice(4));
    return;
  }
  if (arg) {
    home.hidden = true;
    cardView.hidden = false;
    renderWordCard(arg);
    return;
  }
  home.hidden = false;
  cardView.hidden = true;
  document.getElementById("day-cards").hidden = true;
  refreshDaysList();
}

async function refreshDaysList() {
  const cards = (await getAllCards()) || [];
  const empty = document.getElementById("cards-empty");
  const list = document.getElementById("days-list");
  list.textContent = "";
  empty.hidden = cards.length > 0;
  const byDay = new Map();
  for (const card of cards) {
    if (!byDay.has(card.day)) byDay.set(card.day, []);
    byDay.get(card.day).push(card);
  }
  for (const day of [...byDay.keys()].sort().reverse()) {
    const li = document.createElement("li");
    li.style.setProperty("--c", "var(--vocab)");
    const btn = document.createElement("button");
    btn.className = "task";
    const title = document.createElement("b");
    title.textContent = "روز " + day;
    const meta = document.createElement("span");
    meta.className = "muted";
    meta.textContent = byDay.get(day).length + " کارت";
    btn.append(title, meta);
    btn.addEventListener("click", () => navigate("#/vocab/day/" + day));
    li.append(btn);
    list.append(li);
  }
}

async function showDay(day) {
  const daysList = document.getElementById("days-list");
  const dayCards = document.getElementById("day-cards");
  daysList.hidden = true;
  document.getElementById("cards-empty").hidden = true;
  dayCards.hidden = false;
  document.getElementById("day-title").textContent = "روز " + day;
  const list = document.getElementById("day-list");
  list.textContent = "";
  const cards = (await getAllCards()) || [];
  for (const card of cards.filter((c) => c.day === day).sort((a, b) => a.word.localeCompare(b.word))) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "task";
    btn.style.setProperty("--c", "var(--vocab)");
    const title = document.createElement("b");
    title.textContent = card.word;
    const meta = document.createElement("span");
    meta.className = "muted";
    meta.textContent = "مرور: " + card.reviewCount + " بار";
    btn.append(title, meta);
    btn.addEventListener("click", () => navigate("#/vocab/" + encodeURIComponent(card.word)));
    li.append(btn);
    list.append(li);
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function chipRow(labelText, items, makeCard) {
  if (!items || !items.length) return null;
  const wrap = el("div", "chips");
  wrap.append(el("span", "chips-label", labelText));
  for (const item of items) {
    const chip = el("button", "chip", item);
    chip.type = "button";
    chip.addEventListener("click", () => {
      if (makeCard) {
        makeCard(item);
      } else {
        navigate("#/vocab/" + encodeURIComponent(item.toLowerCase()));
      }
    });
    wrap.append(chip);
  }
  return wrap;
}

let cardOpenState = null;

async function renderWordCard(word) {
  const loading = document.getElementById("card-loading");
  const missing = document.getElementById("card-missing");
  const card = document.getElementById("word-card");
  loading.hidden = false;
  missing.hidden = true;
  card.hidden = true;
  cardOpenState = { word: word, revealed: false, reviewed: false, spellCorrect: false };

  const letter = word[0] ? word[0].toLowerCase() : "";
  let entry = null;
  if (letter >= "a" && letter <= "z") {
    try {
      const words = await loadShard(letter);
      entry = words[word.toLowerCase()] || null;
    } catch {
      loading.hidden = true;
      missing.hidden = false;
      return;
    }
  }
  loading.hidden = true;
  if (!entry) {
    missing.hidden = false;
    return;
  }

  card.hidden = false;
  document.getElementById("card-word").textContent = word.toLowerCase();
  document.getElementById("card-pron").textContent = entry.pron || "";

  const sensesBox = document.getElementById("card-senses");
  sensesBox.textContent = "";
  let clozeExample = null;
  for (const pos of POS_ORDER) {
    const senses = entry.pos[pos];
    if (!senses) continue;
    sensesBox.append(el("h4", "pos-label", POS_LABELS[pos]));
    for (const sense of senses) {
      const item = el("div", "sense");
      item.append(el("p", "sense-def", sense.def));
      for (const example of sense.ex) {
        if (!clozeExample && matchesWord(example, word)) clozeExample = example;
        item.append(el("p", "sense-ex", example));
      }
      const syn = chipRow("≈", sense.syn, null);
      if (syn) item.append(syn);
      const ant = chipRow("≠", sense.ant, null);
      if (ant) item.append(ant);
      sensesBox.append(item);
    }
  }

  const spellBtn = document.getElementById("spell-btn");
  const clozeBtn = document.getElementById("cloze-btn");
  spellBtn.hidden = false;
  document.getElementById("spell-box").hidden = true;
  document.getElementById("spell-result").textContent = "";
  document.getElementById("spell-input").value = "";
  if (clozeExample) {
    clozeBtn.hidden = false;
    const blanked = clozeExample.replace(wordPattern(word), "_____");
    document.getElementById("cloze-sentence").textContent = blanked;
    document.getElementById("cloze-input").value = "";
    document.getElementById("cloze-result").textContent = "";
    document.getElementById("cloze-box").hidden = true;
  } else {
    clozeBtn.hidden = true;
  }

  const familyBox = document.getElementById("family-box");
  const familyList = document.getElementById("family-list");
  familyList.textContent = "";
  if (entry.family.length) {
    familyBox.hidden = false;
    for (const member of entry.family) {
      const li = document.createElement("li");
      const name = el("button", "chip", member);
      name.type = "button";
      name.addEventListener("click", () => navigate("#/vocab/" + encodeURIComponent(member)));
      const make = el("button", "chip make", "+ کارت");
      make.type = "button";
      make.addEventListener("click", () => addCard(member));
      li.append(name, make);
      familyList.append(li);
    }
  } else {
    familyBox.hidden = true;
  }

  const translate = document.getElementById("translate-link");
  translate.href = TRANSLATE_URL + encodeURIComponent(word.toLowerCase());

  const existing = await getCard(word.toLowerCase());
  document.getElementById("add-card-btn").hidden = !!existing;
  document.getElementById("edit-note-btn").hidden = !existing;
  const note = document.getElementById("card-note");
  if (existing && existing.note) {
    note.textContent = "یادداشت: " + existing.note;
    note.hidden = false;
  } else {
    note.hidden = true;
  }
  document.getElementById("card-meta").textContent = existing
    ? "مرور: " + existing.reviewCount + " بار — اضافه‌شده در روز " + existing.day
    : "این واژه در کارت‌های شما نیست";
  sensesBox.hidden = true;
  document.getElementById("reveal-btn").hidden = false;
}

function wordPattern(word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("\\b" + escaped + "\\w*\\b", "gi");
}

function matchesWord(sentence, word) {
  return wordPattern(word).test(sentence);
}

async function countReview() {
  if (!cardOpenState || cardOpenState.reviewed) return;
  cardOpenState.reviewed = true;
  const card = await getCard(cardOpenState.word);
  if (!card) return;
  card.reviewCount += 1;
  card.lastReviewAt = new Date().toISOString();
  await putCard(card);
  document.getElementById("card-meta").textContent =
    "مرور: " + card.reviewCount + " بار — اضافه‌شده در روز " + card.day;
}

async function addCard(word) {
  const normalized = (word || "").trim().toLowerCase();
  if (!normalized) return;
  const existing = await getCard(normalized);
  if (existing) {
    showStatus("این واژه از قبل در کارت‌ها هست (هشدار تکراری)");
    return;
  }
  await putCard({
    word: normalized,
    day: localDay(),
    addedAt: new Date().toISOString(),
    reviewCount: 0,
    note: "",
  });
  showStatus("«" + normalized + "» به کارت‌ها اضافه شد");
  document.getElementById("add-card-btn").hidden = true;
  document.getElementById("edit-note-btn").hidden = false;
  document.getElementById("card-meta").textContent =
    "مرور: 0 بار — اضافه‌شده در روز " + localDay();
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
  refreshDaysList();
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
      const card = el("div", "source-card");
      card.append(
        el("b", null, s.name),
        el("p", "muted", s.use),
        el("p", "licence", "مجوز: " + s.licence)
      );
      const a = document.createElement("a");
      a.href = s.url;
      a.rel = "noopener";
      a.textContent = s.url;
      card.append(a);
      list.append(card);
    }
  } catch {
    list.textContent = "";
    const err = el("div", "empty-state");
    err.append(
      el("p", "empty-title", "بارگذاری منابع ناموفق بود"),
      el("p", "muted", "اتصال را بررسی کنید و دوباره تلاش کنید.")
    );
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
  for (const btn of document.querySelectorAll("[data-nav]")) {
    btn.addEventListener("click", () => navigate(btn.dataset.nav));
  }
  for (const btn of document.querySelectorAll(".skill-list [data-soon]")) {
    btn.addEventListener("click", () => showStatus("این بخش در فازهای بعدی ساخته می‌شود"));
  }

  const search = document.getElementById("vocab-search");
  const startFrom = document.getElementById("start-from");
  const lookup = async (input) => {
    const word = input.value.trim().toLowerCase();
    if (!word) return;
    navigate("#/vocab/" + encodeURIComponent(word));
    input.value = "";
  };
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      lookup(search);
    }
  });
  startFrom.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      lookup(startFrom);
    }
  });

  document.getElementById("day-back").addEventListener("click", () => {
    document.getElementById("day-cards").hidden = true;
    document.getElementById("days-list").hidden = false;
    refreshDaysList();
  });

  document.getElementById("reveal-btn").addEventListener("click", () => {
    const senses = document.getElementById("card-senses");
    senses.hidden = false;
    document.getElementById("reveal-btn").hidden = true;
    countReview();
  });

  document.getElementById("add-card-btn").addEventListener("click", () => {
    if (cardOpenState) addCard(cardOpenState.word);
  });
  document.getElementById("manual-add").addEventListener("click", () => {
    if (cardOpenState) addCard(cardOpenState.word);
  });
  document.getElementById("edit-note-btn").addEventListener("click", async () => {
    if (!cardOpenState) return;
    const card = await getCard(cardOpenState.word);
    if (!card) return;
    const note = prompt("یادداشت برای این واژه (می‌توانید خالی بگذارید):", card.note || "");
    if (note === null) return;
    card.note = note.trim();
    await putCard(card);
    const noteEl = document.getElementById("card-note");
    noteEl.textContent = card.note ? "یادداشت: " + card.note : "";
    noteEl.hidden = !card.note;
  });

  document.getElementById("spell-btn").addEventListener("click", () => {
    const box = document.getElementById("spell-box");
    box.hidden = !box.hidden;
    if (!box.hidden) document.getElementById("spell-input").focus();
  });
  document.getElementById("spell-input").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !cardOpenState) return;
    event.preventDefault();
    const guess = document.getElementById("spell-input").value.trim().toLowerCase();
    const ok = guess === cardOpenState.word.toLowerCase();
    document.getElementById("spell-result").textContent = ok
      ? "درست ✓"
      : "نادرست ✗ — دوباره تلاش کنید";
    if (ok) {
      cardOpenState.spellCorrect = true;
      countReview();
    }
  });

  document.getElementById("cloze-btn").addEventListener("click", () => {
    const box = document.getElementById("cloze-box");
    box.hidden = !box.hidden;
    if (!box.hidden) document.getElementById("cloze-input").focus();
  });
  document.getElementById("cloze-input").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !cardOpenState) return;
    event.preventDefault();
    const guess = document.getElementById("cloze-input").value.trim().toLowerCase();
    const match = document.getElementById("cloze-sentence").textContent;
    const ok = guess.length > 0 && new RegExp("^" + cardOpenState.word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\w*$").test(guess);
    document.getElementById("cloze-result").textContent = ok
      ? "درست ✓"
      : "نادرست ✗";
    if (ok) countReview();
  });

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
