"use strict";

const SCREENS = ["today", "vocab", "grammar", "dictation", "writing", "speaking", "skills", "progress", "sources", "settings"];
const NAV_ROOTS = ["today", "vocab", "grammar", "dictation", "writing", "speaking", "skills", "progress"];
const TITLES = {
  today: "مسیر امروز",
  vocab: "واژگان",
  grammar: "گرامر",
  dictation: "شنیدن و دیکته",
  writing: "نوشتن",
  speaking: "صحبت کردن",
  skills: "مهارت‌ها",
  progress: "پیشرفت",
  sources: "منابع",
  settings: "تنظیمات",
};

const DB_NAME = "ielts-coach";
const DB_VERSION = 4;
const MIGRATIONS = {
  1: (db) => {
    if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
  },
  2: (db) => {
    if (!db.objectStoreNames.contains("cards")) db.createObjectStore("cards", { keyPath: "word" });
  },
  3: (db) => {
    if (!db.objectStoreNames.contains("mistakes")) db.createObjectStore("mistakes", { keyPath: "id" });
  },
  4: (db) => {
    if (!db.objectStoreNames.contains("attempts")) db.createObjectStore("attempts", { keyPath: "id" });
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

function mistakesStore(mode) {
  if (!db || !db.objectStoreNames.contains("mistakes")) return null;
  return db.transaction("mistakes", mode).objectStore("mistakes");
}

function getAllMistakes() {
  return storeRequest(mistakesStore("readonly"), "getAll");
}

function putMistake(record) {
  return new Promise((resolve) => {
    const store = mistakesStore("readwrite");
    if (!store) return resolve(false);
    store.put(record);
    store.transaction.oncomplete = () => resolve(true);
    store.transaction.onerror = () => resolve(false);
  });
}

function deleteMistake(id) {
  return new Promise((resolve) => {
    const store = mistakesStore("readwrite");
    if (!store) return resolve(false);
    store.delete(id);
    store.transaction.oncomplete = () => resolve(true);
    store.transaction.onerror = () => resolve(false);
  });
}

function attemptsStore(mode) {
  if (!db || !db.objectStoreNames.contains("attempts")) return null;
  return db.transaction("attempts", mode).objectStore("attempts");
}

function getAllAttempts() {
  return storeRequest(attemptsStore("readonly"), "getAll");
}

function putAttempt(record) {
  return new Promise((resolve) => {
    const store = attemptsStore("readwrite");
    if (!store) return resolve(false);
    store.put(record);
    store.transaction.oncomplete = () => resolve(true);
    store.transaction.onerror = () => resolve(false);
  });
}

function deleteAttempt(id) {
  return new Promise((resolve) => {
    const store = attemptsStore("readwrite");
    if (!store) return resolve(false);
    store.delete(id);
    store.transaction.oncomplete = () => resolve(true);
    store.transaction.onerror = () => resolve(false);
  });
}

async function recordMistakeResult(id, correct, payload) {
  const today = localDay();
  if (!correct) {
    const existing = ((await getAllMistakes()) || []).find((m) => m.id === id);
    await putMistake(Object.assign({}, existing, payload, { id: id, okStreak: 0, lastOkDay: null }));
    return;
  }
  const record = ((await getAllMistakes()) || []).find((m) => m.id === id);
  if (!record) return;
  if (record.lastOkDay !== today) {
    record.okStreak += 1;
    record.lastOkDay = today;
  }
  if (record.okStreak >= 2) await deleteMistake(id);
  else await putMistake(record);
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
  if (route.screen === "grammar" && route.arg) subScreens.push("grammar");
  if (route.screen === "dictation" && route.arg) subScreens.push("dictation");
  if (route.screen === "writing" && route.arg) subScreens.push("writing");
  if (route.screen === "speaking" && route.arg) subScreens.push("speaking");
  document.getElementById("back").hidden = !subScreens.includes(route.screen);
  for (const btn of document.querySelectorAll("nav button")) {
    const target = btn.dataset.nav.replace("#/", "");
    if (target === route.screen) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }
  if (route.screen === "vocab") renderVocab(route.arg);
  if (route.screen === "grammar") renderGrammar(route.arg);
  if (route.screen === "dictation") renderDictation(route.arg);
  if (route.screen === "writing") renderWriting(route.arg);
  if (route.screen === "speaking") renderSpeaking(route.arg);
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

const grammarCache = { topics: null };

async function loadGrammarTopics() {
  if (grammarCache.topics) return grammarCache.topics;
  const res = await fetch("./data/grammar-1.json");
  if (!res.ok) throw new Error("grammar data missing");
  const data = await res.json();
  grammarCache.topics = data.topics;
  return data.topics;
}

function shuffledOrder(n) {
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
  }
  return order;
}

let quizState = null;

function renderGrammar(arg) {
  const home = document.getElementById("grammar-home");
  const quizView = document.getElementById("grammar-quiz");
  if (!arg) {
    home.hidden = false;
    quizView.hidden = true;
    quizState = null;
    refreshGrammarHome();
    return;
  }
  if (arg === "review") {
    home.hidden = true;
    quizView.hidden = false;
    startReviewQuiz();
    return;
  }
  home.hidden = true;
  quizView.hidden = false;
  startTopicQuiz(arg);
}

async function refreshGrammarHome() {
  const list = document.getElementById("grammar-topics");
  list.textContent = "";
  let topics = [];
  try {
    topics = await loadGrammarTopics();
  } catch {
    const li = el("li");
    li.append(el("p", "empty-title", "بارگذاری داده‌ی گرامر ناموفق بود"));
    list.append(li);
    return;
  }
  for (const topic of topics) {
    const li = document.createElement("li");
    li.style.setProperty("--c", "var(--grammar)");
    const btn = document.createElement("button");
    btn.className = "task";
    btn.append(el("b", null, topic.title), el("span", "muted", topic.questions.length + " سؤال"));
    btn.addEventListener("click", () => navigate("#/grammar/" + topic.id));
    li.append(btn);
    list.append(li);
  }
  const mistakes = ((await getAllMistakes()) || []).filter((m) => m.kind === "grammar");
  const count = document.getElementById("grammar-review-count");
  count.textContent = mistakes.length
    ? mistakes.length + " سؤال برای مرور"
    : "هنوز اشتباهی ثبت نشده";
}

function showQuizStep() {
  const state = quizState;
  const item = state.items[state.index];
  if (!item) {
    finishQuiz();
    return;
  }
  document.getElementById("quiz-title").textContent = state.title;
  document.getElementById("quiz-progress").textContent =
    "سؤال " + (state.index + 1) + " از " + state.items.length + " — درست: " + state.score;
  document.getElementById("quiz-question").textContent = item.q;
  const options = document.getElementById("quiz-options");
  options.textContent = "";
  document.getElementById("quiz-feedback").textContent = "";
  for (const i of shuffledOrder(item.options.length)) {
    const btn = el("button", "option", item.options[i]);
    btn.type = "button";
    btn.addEventListener("click", () => handleQuizAnswer(i, btn));
    options.append(btn);
  }
}

function handleQuizAnswer(choice, chosen) {
  const state = quizState;
  const item = state.items[state.index];
  const correct = choice === item.answer;
  for (const btn of document.querySelectorAll("#quiz-options .option")) {
    btn.disabled = true;
    if (btn.textContent === item.options[item.answer]) btn.classList.add("correct");
  }
  if (!correct) chosen.classList.add("wrong");
  const feedback = document.getElementById("quiz-feedback");
  feedback.textContent = (correct ? "درست ✓ — " : "نادرست ✗ — ") + item.explain;
  if (correct) state.score += 1;
  recordMistakeResult(item.key, correct, {
    kind: "grammar",
    question: item,
    topicId: state.topicId,
    title: state.title,
  });
  state.index += 1;
  setTimeout(showQuizStep, 350);
}

async function startTopicQuiz(topicId) {
  let topic = null;
  try {
    topic = (await loadGrammarTopics()).find((t) => t.id === topicId) || null;
  } catch {
    topic = null;
  }
  if (!topic) {
    navigate("#/grammar");
    return;
  }
  const items = topic.questions.map((q, i) => Object.assign({}, q, { key: topic.id + ":" + i }));
  quizState = { kind: "topic", title: topic.title, topicId: topic.id, items: items, index: 0, score: 0 };
  document.getElementById("quiz-rule").textContent = topic.rule;
  const examples = document.getElementById("quiz-examples");
  examples.textContent = "";
  for (const example of topic.examples) examples.append(el("p", "sense-ex", example));
  document.getElementById("quiz-result").hidden = true;
  showQuizStep();
}

async function startReviewQuiz() {
  const mistakes = ((await getAllMistakes()) || []).filter((m) => m.kind === "grammar");
  if (!mistakes.length) {
    navigate("#/grammar");
    return;
  }
  const items = mistakes.map((m) => Object.assign({}, m.question, { key: m.id }));
  quizState = { kind: "review", title: "مرور اشتباه‌ها", topicId: null, items: items, index: 0, score: 0 };
  document.getElementById("quiz-rule").textContent =
    "سؤال‌هایی که اشتباه زده‌اید. دو پاسخ درست در دو روز متفاوت آن‌ها را از فهرست خارج می‌کند.";
  document.getElementById("quiz-examples").textContent = "";
  document.getElementById("quiz-result").hidden = true;
  showQuizStep();
}

function finishQuiz() {
  const state = quizState;
  document.getElementById("quiz-question").textContent = "";
  document.getElementById("quiz-options").textContent = "";
  document.getElementById("quiz-feedback").textContent = "";
  document.getElementById("quiz-progress").textContent = "";
  document.getElementById("quiz-result").hidden = false;
  document.getElementById("quiz-score").textContent =
    "نتیجه: " + state.score + " از " + state.items.length;
  document.getElementById("quiz-score-note").textContent =
    state.score === state.items.length ? "عالی! همه درست بود." : "اشتباه‌ها برای مرور ذخیره شدند.";
  if (state.kind === "review") refreshGrammarHome();
}

const writingCache = { data: null };

async function loadWritingData() {
  if (writingCache.data) return writingCache.data;
  const res = await fetch("./data/writing-1.json");
  if (!res.ok) throw new Error("writing data missing");
  const data = await res.json();
  writingCache.data = data;
  return data;
}

const WRITING_SECONDS = 40 * 60;

let writingState = null;
let writingTimer = null;

function writingClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return "زمان: " + m + ":" + String(s).padStart(2, "0");
}

function stopWritingTimer() {
  clearInterval(writingTimer);
  writingTimer = null;
}

function countWords(text) {
  const matches = text.trim().match(/\S+/g);
  return matches ? matches.length : 0;
}

function persianNumber(n) {
  return String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

function renderWriting(arg) {
  const home = document.getElementById("writing-home");
  const editor = document.getElementById("writing-editor");
  if (!arg) {
    home.hidden = false;
    editor.hidden = true;
    writingState = null;
    stopWritingTimer();
    refreshWritingHome();
    return;
  }
  home.hidden = true;
  editor.hidden = false;
  startWritingEditor(arg);
}

async function refreshWritingHome() {
  let mode = await kvGet("exam-module");
  if (mode !== "academic" && mode !== "general") mode = "academic";
  document.getElementById("mode-academic").classList.toggle("chip-on", mode === "academic");
  document.getElementById("mode-general").classList.toggle("chip-on", mode === "general");
  let data = null;
  try {
    data = await loadWritingData();
  } catch {
    const list = document.getElementById("writing-prompts");
    list.textContent = "";
    const li = el("li");
    li.append(el("p", "empty-title", "بارگذاری داده‌ی نوشتن ناموفق بود"));
    list.append(li);
    return;
  }
  const prompts = data.task2.concat(mode === "general" ? data.task1_general : data.task1_academic);
  const list = document.getElementById("writing-prompts");
  list.textContent = "";
  for (const p of prompts) {
    const li = document.createElement("li");
    li.style.setProperty("--c", "var(--write)");
    const btn = document.createElement("button");
    btn.className = "task";
    btn.append(
      el("b", null, p.type === "letter" ? "نامه" : p.type.replace("-", " ")),
      el("span", "muted", p.prompt.slice(0, 90) + "…")
    );
    btn.addEventListener("click", () => navigate("#/writing/" + p.id));
    li.append(btn);
    list.append(li);
  }
  const attempts = ((await getAllAttempts()) || []).filter((a) => a.kind === "writing");
  const alist = document.getElementById("writing-attempts");
  alist.textContent = "";
  document.getElementById("writing-empty").hidden = attempts.length > 0;
  for (const a of attempts.sort((x, y) => y.createdAt.localeCompare(x.createdAt))) {
    const li = document.createElement("li");
    li.style.setProperty("--c", "var(--write)");
    const btn = document.createElement("button");
    btn.className = "task";
    btn.append(
      el("b", null, a.title),
      el("span", "muted", a.words + " کلمه — " + a.createdAt.slice(0, 10))
    );
    btn.addEventListener("click", () => navigate("#/writing/attempt:" + a.id));
    li.append(btn);
    const del = el("button", "chip", "حذف");
    del.type = "button";
    del.addEventListener("click", async () => {
      await deleteAttempt(a.id);
      refreshWritingHome();
    });
    li.append(del);
    alist.append(li);
  }
}

async function startWritingEditor(arg) {
  if (arg.startsWith("attempt:")) {
    const attempt = ((await getAllAttempts()) || []).find((a) => a.id === arg.slice(8));
    if (!attempt) {
      navigate("#/writing");
      return;
    }
    writingState = {
      promptId: attempt.promptId,
      title: attempt.title,
      prompt: "",
      minWords: attempt.minWords || 0,
      seconds: attempt.seconds || 0,
      existingId: null,
    };
    document.getElementById("writing-prompt").textContent = "متن ذخیره‌شده — " + attempt.title;
    document.getElementById("writing-text").value = attempt.text;
    renderWritingChecklist(attempt.checked || []);
    updateWritingCount();
    return;
  }
  let prompt = null;
  try {
    const data = await loadWritingData();
    prompt = data.task2.concat(data.task1_academic, data.task1_general).find((p) => p.id === arg) || null;
  } catch {
    prompt = null;
  }
  if (!prompt) {
    navigate("#/writing");
    return;
  }
  writingState = { promptId: prompt.id, title: "", prompt: prompt.prompt, minWords: prompt.minWords, seconds: 0, existingId: null };
  document.getElementById("writing-prompt").textContent = prompt.prompt;
  document.getElementById("writing-minwords").textContent = "حداقل " + persianNumber(prompt.minWords) + " کلمه";
  document.getElementById("writing-text").value = "";
  document.getElementById("writing-saved-note").hidden = true;
  renderWritingChecklist([]);
  updateWritingCount();
  document.getElementById("writing-timer").textContent = writingClock(0);
  stopWritingTimer();
  const started = Date.now();
  writingTimer = setInterval(() => {
    writingState.seconds = Math.floor((Date.now() - started) / 1000);
    document.getElementById("writing-timer").textContent = writingClock(writingState.seconds);
  }, 1000);
}

function renderWritingChecklist(checked) {
  const box = document.getElementById("writing-checklist");
  box.textContent = "";
  loadWritingData().then((data) => {
    for (let i = 0; i < data.checklist.length; i++) {
      const label = el("label", "check-item");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = checked.includes(i);
      input.addEventListener("change", updateWritingCount);
      label.append(input, document.createTextNode(" " + data.checklist[i]));
      box.append(label);
    }
  });
}

function updateWritingCount() {
  const words = countWords(document.getElementById("writing-text").value);
  document.getElementById("writing-count").textContent = persianNumber(words) + " کلمه";
}

async function saveWritingAttempt() {
  if (!writingState) return;
  const text = document.getElementById("writing-text").value.trim();
  if (!text) {
    showStatus("متن خالی است");
    return;
  }
  const checked = [];
  document.querySelectorAll("#writing-checklist label input").forEach((input, i) => {
    if (input.checked) checked.push(i);
  });
  const minWords = writingState.minWords;
  const ok = minWords ? countWords(text) >= minWords : true;
  let title = writingState.title || writingState.promptId;
  if (!writingState.title) {
    try {
      const data = await loadWritingData();
      const p = data.task2.concat(data.task1_academic, data.task1_general).find((x) => x.id === writingState.promptId);
      if (p) title = p.id;
    } catch {}
  }
  const record = {
    id: "w-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36),
    kind: "writing",
    promptId: writingState.promptId,
    title: title,
    text: text,
    words: countWords(text),
    minWords: minWords,
    seconds: writingState.seconds,
    checked: checked,
    createdAt: new Date().toISOString(),
  };
  await putAttempt(record);
  stopWritingTimer();
  document.getElementById("writing-saved-note").hidden = false;
  showStatus(ok ? "ذخیره شد ✓" : "ذخیره شد — به حداقل کلمه نرسیده است");
}

const speakingCache = { data: null };

async function loadSpeakingData() {
  if (speakingCache.data) return speakingCache.data;
  const res = await fetch("./data/speaking-1.json");
  if (!res.ok) throw new Error("speaking data missing");
  const data = await res.json();
  speakingCache.data = data;
  return data;
}

const SPEAKING_PARTS = { part1: "بخش ۱", part2: "بخش ۲", part3: "بخش ۳" };

let speakingState = null;
let speakingTimer = null;

function stopSpeakingTimer() {
  clearInterval(speakingTimer);
  speakingTimer = null;
}

function speakingClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m + ":" + String(s).padStart(2, "0");
}

function renderSpeaking(arg) {
  const home = document.getElementById("speaking-home");
  const drill = document.getElementById("speaking-drill");
  if (!arg) {
    home.hidden = false;
    drill.hidden = true;
    document.getElementById("speaking-items").hidden = true;
    speakingState = null;
    stopSpeakingTimer();
    refreshSpeakingAttempts();
    return;
  }
  const [part, itemId] = arg.split("/");
  if (!SPEAKING_PARTS[part]) {
    navigate("#/speaking");
    return;
  }
  if (!itemId) {
    home.hidden = false;
    drill.hidden = true;
    speakingState = null;
    stopSpeakingTimer();
    refreshSpeakingItems(part);
    return;
  }
  home.hidden = true;
  drill.hidden = false;
  startSpeakingDrill(part, itemId);
}

async function refreshSpeakingItems(part) {
  const list = document.getElementById("speaking-items");
  list.hidden = false;
  list.textContent = "";
  let data = null;
  try {
    data = await loadSpeakingData();
  } catch {
    const li = el("li");
    li.append(el("p", "empty-title", "بارگذاری داده‌ی صحبت کردن ناموفق بود"));
    list.append(li);
    return;
  }
  for (const item of data[part]) {
    const li = document.createElement("li");
    li.style.setProperty("--c", "var(--speak)");
    const btn = document.createElement("button");
    btn.className = "task";
    const title = item.title || item.topic;
    btn.append(el("b", null, title), el("span", "muted", (item.questions || item.bullets || []).length + " مورد"));
    btn.addEventListener("click", () => navigate("#/speaking/" + part + "/" + item.id));
    li.append(btn);
    list.append(li);
  }
  refreshSpeakingAttempts();
}

async function refreshSpeakingAttempts() {
  const attempts = ((await getAllAttempts()) || []).filter((a) => a.kind === "speaking");
  const alist = document.getElementById("speaking-attempts");
  alist.textContent = "";
  document.getElementById("speaking-empty").hidden = attempts.length > 0;
  for (const a of attempts.sort((x, y) => y.createdAt.localeCompare(x.createdAt))) {
    const li = document.createElement("li");
    li.style.setProperty("--c", "var(--speak)");
    const btn = document.createElement("button");
    btn.className = "task";
    btn.append(el("b", null, a.title), el("span", "muted", a.createdAt.slice(0, 10) + (a.notes ? " — " + a.notes.slice(0, 40) + "…" : "")));
    li.append(btn);
    const del = el("button", "chip", "حذف");
    del.type = "button";
    del.addEventListener("click", async () => {
      await deleteAttempt(a.id);
      refreshSpeakingAttempts();
    });
    li.append(del);
    alist.append(li);
  }
}

async function startSpeakingDrill(part, itemId) {
  let item = null;
  try {
    item = (await loadSpeakingData())[part].find((x) => x.id === itemId) || null;
  } catch {
    item = null;
  }
  if (!item) {
    navigate("#/speaking/" + part);
    return;
  }
  speakingState = { part: part, itemId: item.id, title: SPEAKING_PARTS[part] + " — " + (item.title || item.topic), phase: null, remaining: 0, seconds: 0 };
  document.getElementById("speaking-title").textContent = speakingState.title;
  const qbox = document.getElementById("speaking-questions");
  qbox.textContent = "";
  const list = item.questions || item.bullets || [];
  const ordered = document.createElement("ol");
  ordered.className = "guide";
  for (const line of list) {
    const li = document.createElement("li");
    li.textContent = line;
    ordered.append(li);
  }
  qbox.append(ordered);
  const timerbox = document.getElementById("speaking-timerbox");
  if (part === "part2") {
    timerbox.hidden = false;
    beginSpeakingPhase("prep");
  } else {
    timerbox.hidden = true;
  }
  document.getElementById("speaking-notes").value = "";
  document.getElementById("speaking-saved-note").hidden = true;
  setupRecording();
  refreshSpeakingAttempts();
}

function beginSpeakingPhase(phase) {
  stopSpeakingTimer();
  const state = speakingState;
  state.phase = phase;
  state.remaining = phase === "prep" ? 60 : 120;
  state.seconds = 0;
  document.getElementById("speaking-timer-label").textContent =
    phase === "prep" ? "آماده‌سازی (۱ دقیقه)" : "صحبت کنید (۲ دقیقه)";
  document.getElementById("speaking-timer").textContent = speakingClock(state.remaining);
  const started = Date.now();
  speakingTimer = setInterval(() => {
    state.remaining -= 1;
    state.seconds += 1;
    document.getElementById("speaking-timer").textContent = speakingClock(Math.max(state.remaining, 0));
    if (state.remaining <= 0) {
      if (state.phase === "prep") {
        beginSpeakingPhase("speak");
        showStatus("آماده‌سازی تمام شد — حالا صحبت کنید");
      } else {
        stopSpeakingTimer();
        showStatus("دو دقیقه تمام شد ✓");
      }
    }
  }, 1000);
}

function recordingSupported() {
  return typeof window.MediaRecorder !== "undefined" && navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
}

let recorder = null;
let recorderChunks = [];

function setupRecording() {
  const box = document.getElementById("recording-box");
  const note = document.getElementById("recording-note");
  const start = document.getElementById("record-start");
  const stop = document.getElementById("record-stop");
  const play = document.getElementById("record-play");
  const audio = document.getElementById("record-audio");
  start.disabled = false;
  stop.disabled = true;
  play.disabled = true;
  audio.hidden = true;
  audio.src = "";
  if (recordingSupported()) {
    box.hidden = false;
    note.textContent = "صدا فقط روی همین دستگاه ضبط و پخش می‌شود و جایی ارسال نمی‌شود.";
  } else {
    box.hidden = false;
    note.textContent = "مرورگر شما اجازه‌ی ضبط ندارد. به‌جای ضبط، از یادداشت متنی زیر استفاده کنید.";
  }
}

async function startRecording() {
  if (!recordingSupported()) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorderChunks = [];
    recorder = new window.MediaRecorder(stream);
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) recorderChunks.push(event.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(recorderChunks, { type: "audio/webm" });
      const audio = document.getElementById("record-audio");
      audio.src = URL.createObjectURL(blob);
      audio.hidden = false;
      document.getElementById("record-play").disabled = false;
      for (const track of stream.getTracks()) track.stop();
    };
    recorder.start();
    document.getElementById("record-start").disabled = true;
    document.getElementById("record-stop").disabled = false;
  } catch {
    document.getElementById("recording-note").textContent = "دسترسی به میکروفون داده نشد. از یادداشت متنی استفاده کنید.";
  }
}

function stopRecording() {
  if (recorder && recorder.state === "recording") recorder.stop();
  document.getElementById("record-start").disabled = false;
  document.getElementById("record-stop").disabled = true;
}

async function saveSpeakingAttempt() {
  if (!speakingState) return;
  const notes = document.getElementById("speaking-notes").value.trim();
  if (!notes) {
    showStatus("یادداشت خالی است");
    return;
  }
  const record = {
    id: "s-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36),
    kind: "speaking",
    part: speakingState.part,
    itemId: speakingState.itemId,
    title: speakingState.title,
    notes: notes,
    seconds: speakingState.seconds || 0,
    createdAt: new Date().toISOString(),
  };
  await putAttempt(record);
  document.getElementById("speaking-saved-note").hidden = false;
  showStatus("ذخیره شد ✓");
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

const DICTATION_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DICTATION_NAMES = [
  "Sophia", "Alexander", "Charlotte", "Mohammad", "Zahra", "Katherine",
  "Nathaniel", "Yasamin", "Christopher", "Elizabeth", "Dariush", "Penelope",
];
const DICTATION_SENTENCES = [
  "The library closes at nine on weekdays.",
  "She has been studying for the exam since March.",
  "The meeting was postponed until Thursday morning.",
  "He takes the train to work every day.",
  "Our flight leaves at half past six.",
  "They are renovating the old university building.",
  "I would like to confirm my appointment for Friday.",
  "The results will be announced next week.",
  "Students must submit their essays before midnight.",
  "The museum is closed on public holidays.",
  "We are looking forward to hearing from you.",
  "This course covers both listening and speaking.",
];

let dictationState = null;

function renderDictation(arg) {
  const home = document.getElementById("dictation-home");
  const drill = document.getElementById("dictation-drill");
  if (!arg) {
    home.hidden = false;
    drill.hidden = true;
    dictationState = null;
    return;
  }
  home.hidden = true;
  drill.hidden = false;
  startDictationDrill(arg);
}

function speechAvailable() {
  return typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance !== "undefined";
}

function speakDictation(text, rate) {
  if (!speechAvailable()) return false;
  const utterance = new window.SpeechSynthesisUtterance(text);
  utterance.lang = "en-GB";
  utterance.rate = rate;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function makeDictationItem(kind) {
  if (kind === "numbers") {
    const n = Math.floor(Math.random() * 10000);
    return { text: String(n), hint: "عدد را با رقم بنویسید", key: "dictation:numbers" };
  }
  if (kind === "dates") {
    const day = 1 + Math.floor(Math.random() * 28);
    const year = 1900 + Math.floor(Math.random() * 130);
    const text = day + " " + pickRandom(DICTATION_MONTHS) + " " + year;
    return { text: text, hint: "تاریخ را به شکل 12 March 1998 بنویسید", key: "dictation:dates" };
  }
  if (kind === "names") {
    const name = pickRandom(DICTATION_NAMES);
    return { text: name, hint: "نام را حرف‌به‌حرف می‌شنوید", spell: true, key: "dictation:name:" + name };
  }
  const sentence = pickRandom(DICTATION_SENTENCES);
  return { text: sentence, hint: "جمله را کامل بنویسید", key: "dictation:sentence:" + sentence };
}

function startDictationDrill(kind) {
  dictationState = { kind: kind, item: null, revealed: false, checked: false };
  nextDictationItem();
}

function nextDictationItem() {
  const state = dictationState;
  if (!state) return;
  state.item = makeDictationItem(state.kind);
  state.revealed = false;
  state.checked = false;
  window.__dictationItem = state.item.text;
  document.getElementById("dictation-input").value = "";
  document.getElementById("dictation-diff").textContent = "";
  document.getElementById("dictation-check").disabled = false;
  const suffix = speechAvailable() ? "" : " — مرورگر شما پخش صدا ندارد؛ پس از اولین تلاش، متن نمایش داده می‌شود.";
  document.getElementById("dictation-hint").textContent = state.item.hint + suffix;
}

function playDictation() {
  const state = dictationState;
  if (!state || !state.item) return;
  const rate = parseFloat(document.getElementById("dictation-rate").value) || 0.9;
  const spoken = speakDictation(state.item.spell ? state.item.text.split("").join(", ") : state.item.text, rate);
  if (!spoken && !state.revealed) {
    state.revealed = true;
    document.getElementById("dictation-hint").textContent = "حالت بدون صدا — متن: " + state.item.text;
  }
}

function checkDictation() {
  const state = dictationState;
  if (!state || !state.item || state.checked) return;
  const guess = document.getElementById("dictation-input").value.trim();
  if (!guess) return;
  state.checked = true;
  const target = state.item.text.toLowerCase();
  const typed = guess.toLowerCase();
  const correct = typed === target;
  const diff = document.getElementById("dictation-diff");
  diff.textContent = "";
  const tWords = target.split(/\s+/);
  const gWords = typed.split(/\s+/);
  for (let i = 0; i < Math.max(tWords.length, gWords.length); i++) {
    if (i < gWords.length) {
      const okWord = i < tWords.length && gWords[i] === tWords[i];
      diff.append(el("span", okWord ? "diff-ok" : "diff-bad", gWords[i]), document.createTextNode(" "));
    }
    if (i >= gWords.length) {
      diff.append(el("span", "diff-miss", tWords[i]), document.createTextNode(" "));
    }
  }
  recordMistakeResult(state.item.key, correct, {
    kind: "dictation",
    question: { q: state.item.text, options: [], answer: 0, explain: state.item.hint },
    topicId: null,
    title: "دیکته: " + state.kind,
  });
  showStatus(correct ? "درست ✓" : "نادرست ✗ — کلمات نادرست زیر خط کشیده شده‌اند");
}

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
  document.getElementById("grammar-review-btn").addEventListener("click", () => {
    navigate("#/grammar/review");
  });
  document.getElementById("quiz-again").addEventListener("click", () => {
    const state = quizState;
    if (state && state.kind === "topic" && state.topicId) navigate("#/grammar/" + state.topicId);
    else navigate("#/grammar/review");
  });
  document.getElementById("quiz-back").addEventListener("click", () => navigate("#/grammar"));
  for (const btn of document.querySelectorAll("[data-drill]")) {
    btn.addEventListener("click", () => navigate("#/dictation/" + btn.dataset.drill));
  }
  document.getElementById("dictation-play").addEventListener("click", playDictation);
  document.getElementById("dictation-repeat").addEventListener("click", playDictation);
  document.getElementById("dictation-check").addEventListener("click", checkDictation);
  document.getElementById("dictation-next").addEventListener("click", () => nextDictationItem());
  document.getElementById("mode-academic").addEventListener("click", async () => {
    await kvSet("exam-module", "academic");
    refreshWritingHome();
  });
  document.getElementById("mode-general").addEventListener("click", async () => {
    await kvSet("exam-module", "general");
    refreshWritingHome();
  });
  document.getElementById("writing-save").addEventListener("click", saveWritingAttempt);
  document.getElementById("writing-cancel").addEventListener("click", () => navigate("#/writing"));
  document.getElementById("writing-text").addEventListener("input", updateWritingCount);
  for (const btn of document.querySelectorAll("[data-speak]")) {
    btn.addEventListener("click", () => navigate("#/speaking/" + btn.dataset.speak));
  }
  document.getElementById("speaking-timer-start").addEventListener("click", () => {
    if (speakingState && !speakingTimer) beginSpeakingPhase(speakingState.phase || "prep");
  });
  document.getElementById("speaking-timer-stop").addEventListener("click", () => {
    stopSpeakingTimer();
    showStatus("تایمر متوقف شد");
  });
  document.getElementById("record-start").addEventListener("click", startRecording);
  document.getElementById("record-stop").addEventListener("click", stopRecording);
  document.getElementById("record-play").addEventListener("click", () => {
    const audio = document.getElementById("record-audio");
    if (audio.src) audio.play();
  });
  document.getElementById("speaking-save").addEventListener("click", saveSpeakingAttempt);
  document.getElementById("speaking-back").addEventListener("click", () => {
    const state = speakingState;
    navigate(state && state.part ? "#/speaking/" + state.part : "#/speaking");
  });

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
