"use strict";
/* ON-TIME Student Edition
   1. Rules (pure functions)   2. Saved state   3. AI call (the only one)   4. Screens */

// ---------- 1. RULES ----------
const MAX_MESSAGE = 500;

function toLatinDigits(text) {
  return String(text).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
}

function formatTime(minutes, lang = "en") {
  const h = Math.floor(minutes / 60), m = String(minutes % 60).padStart(2, "0");
  const suffix = lang === "ar" ? (h < 12 ? "صباحًا" : "مساءً") : (h < 12 ? "AM" : "PM");
  return `${h % 12 || 12}:${m} ${suffix}`;
}

// Turns what the student typed into a delay, or an error they can understand.
function parseDelay(raw) {
  const text = toLatinDigits(raw).trim();
  if (!text) return { error: "Type the delay in minutes first." };
  if (!/^\d+$/.test(text)) return { error: "Use a whole number of minutes only, for example 30." };
  const n = Number(text);
  if (n < 5 || n > 180) return { error: "The delay must be between 5 and 180 minutes." };
  return { minutes: n };
}

// Finds clock times in a message. A time with no AM or PM could be either, so both are kept.
function findTimes(message) {
  const text = toLatinDigits(message);
  const pattern = /(?<![\d:])(\d{1,2})(?:[:.](\d{2}))?(?![\d:])\s*(a\.?m\b\.?|p\.?m\b\.?|صباح[\u0600-\u06FF]*|مساء[\u0600-\u06FF]*|ظهر[\u0600-\u06FF]*|[صم](?![\u0600-\u06FF]))?/gi;
  const found = [];
  for (const m of text.matchAll(pattern)) {
    if (m[2] === undefined && !m[3]) continue;      // a plain number, not a time
    const h = Number(m[1]), min = Number(m[2] || 0);
    if (h > 23 || min > 59) { found.push({ text: m[0].trim(), options: [], before: "" }); continue; }
    const s = (m[3] || "").toLowerCase();
    let options;
    if (!s) options = h < 12 ? [h * 60 + min, (h + 12) * 60 + min] : [h * 60 + min, (h % 12) * 60 + min];
    else if (s.startsWith("a") || s.startsWith("ص")) options = [(h % 12) * 60 + min];
    else options = [(h % 12 + 12) * 60 + min];
    found.push({ text: m[0].trim(), options, before: text.slice(0, m.index) });
  }
  return found;
}

// Finds lengths of time such as "30 minutes", "1 hour" or "1 hour and 15 minutes".
function findDurations(message) {
  let text = toLatinDigits(message);
  // "twenty minutes" becomes "20 minutes". Longest words first, so "twenty-five" is not read as "five".
  for (const w of Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length))
    text = text.replace(new RegExp("(^|[^\\p{L}-])" + w.replace("-", "[- ]") + "(?=[\\s-]+(?:minute|min|دقيقة|دقائق))", "giu"), "$1" + NUMBER_WORDS[w]);
  const pattern = /(\d+)\s*(?:hours?|hrs?|ساعة|ساعات)(?:\s*(?:and|و)?\s*(\d+)\s*(?:minutes?|mins?|دقيقة|دقائق))?|(\d+)[\s-]*(?:minutes?|mins?|دقيقة|دقائق)/gi;
  return [...text.matchAll(pattern)].map(m => m[3] ? Number(m[3]) : Number(m[1]) * 60 + Number(m[2] || 0));
}

function findClinics(message) {
  const text = toLatinDigits(message);
  return [...text.matchAll(/(?:clinic|عيادة|العيادة)\s*(?:number|no\.?|رقم|#)?\s*\(?(\d+)/gi)].map(m => Number(m[1]));
}

function containsWord(message, words) {
  const text = message.toLowerCase();
  return words.find(w => /^[a-z]/.test(w)
    ? new RegExp("\\b" + w + "s?\\b").test(text)
    : text.includes(w));
}

// The words just before a time tell us if it is meant as the old time or the arrival time.
const OLD_BEFORE = /(?:\b(?:was|were|instead of|original(?:ly)?(?: appointment)?(?: time)?(?: was| is)?)(?: originally)?(?: scheduled| booked| set)?(?: for| at)?|(?:كان|كانت|بدل[اًا]* من|الأصلي)(?: موعدك[مي]?)?(?: الأصلي)?(?: محدد[اًا]*)?(?: في)?(?: تمام)?(?: الساعة)?)\s*:?\s*$/i;
const COME_BEFORE = /(?:\b(?:arrive|come|be here|new (?:arrival )?time(?: is)?)(?: to the clinic| to clinic \d)?(?: at| by)?|(?:الحضور|الوصول|تعال|احضر|موعدك الجديد(?: هو)?)(?: إلى العيادة)?(?: في)?(?: تمام)?(?: الساعة)?)\s*:?\s*$/i;

/* THE CHECKER. Compares a message with the appointment record.
   fact = { clinic, time, delay, newTime, lang }. Returns a list of { ok, label, detail }. */
function checkMessage(message, fact) {
  const text = message.trim();
  const out = [];
  const add = (ok, label, detail) => out.push({ ok, label, detail });
  if (!text) return [{ ok: false, label: "Message", detail: "The message is empty." }];

  const times = findTimes(text);
  const hasNew = times.some(t => t.options.includes(fact.newTime));
  add(hasNew, "New arrival time", hasNew ? `${formatTime(fact.newTime)} is in the message.`
    : `${formatTime(fact.newTime)} is missing.`);

  const wrong = times.filter(t => !t.options.includes(fact.newTime) && !t.options.includes(fact.time));
  add(!wrong.length, "No other times", wrong.length ? `"${wrong[0].text}" is not in the record.`
    : "Only times from the record are used.");

  const swapped = times.find(t => (t.options.includes(fact.newTime) && OLD_BEFORE.test(t.before))
    || (t.options.includes(fact.time) && !t.options.includes(fact.newTime) && COME_BEFORE.test(t.before)));
  add(!swapped, "Old and new time", swapped ? `"${swapped.text}" is used the wrong way round.` : "No swapped times found.");

  const badLength = findDurations(text).find(d => d !== fact.delay);
  add(badLength === undefined, "Delay length", badLength === undefined ? "No wrong number of minutes found."
    : `Says ${badLength} minutes. The record says ${fact.delay}.`);

  const clinics = findClinics(text);
  const clinicOk = clinics.length > 0 && clinics.every(c => c === fact.clinic);
  add(clinicOk, "Clinic", clinicOk ? `Clinic ${fact.clinic} is correct.`
    : clinics.length ? `Names the wrong clinic. It should be Clinic ${fact.clinic}.` : `Clinic ${fact.clinic} is not mentioned.`);

  const day = containsWord(text, OTHER_DAY_WORDS);
  add(!day, "Same day", day ? `"${day}" changes the day. The delay is for today.` : "No other day is mentioned.");

  const medical = containsWord(text, MEDICAL_WORDS);
  add(!medical, "No medical advice", medical ? `Contains "${medical}". Remove it.` : "No medical words from our list.");

  const invented = toLatinDigits(text).match(/https?:\/\/\S+|www\.\S+|\S+@\S+|\+?\d[\d\s-]{6,}\d|\[[^\]]*\]|\{[^}]*\}/);
  add(!invented, "Nothing invented", invented ? `"${invented[0]}" is not in the record.` : "No links, phone numbers or blanks to fill.");

  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length, latin = (text.match(/[a-z]/gi) || []).length;
  const langOk = fact.lang === "ar" ? arabic > latin : latin > arabic;
  add(langOk, "Language", langOk ? `Written in ${LANGUAGES[fact.lang]}.` : `This patient needs ${LANGUAGES[fact.lang]}.`);

  add(text.length <= MAX_MESSAGE, "Length", `${text.length} of ${MAX_MESSAGE} characters.`);
  return out;
}

// A fixed sentence with the numbers filled in. This is NOT AI, and the screen says so.
function templateMessage(f) {
  return f.lang === "ar"
    ? `نعتذر عن التأخير. عيادة ${f.clinic} متأخرة اليوم ${f.delay} دقيقة. كان موعدك الساعة ${formatTime(f.time, "ar")}. برجاء الحضور الساعة ${formatTime(f.newTime, "ar")}. شكرًا لصبرك.`
    : `We are sorry for the delay. Clinic ${f.clinic} is running ${f.delay} minutes late today. Your appointment was at ${formatTime(f.time)}. Please arrive at ${formatTime(f.newTime)}. Thank you for your patience.`;
}

function buildPrompt(f) {
  return [
    "Write one short, polite message from a university dental clinic to a patient whose appointment today is delayed.",
    `Language: ${f.lang === "ar" ? "simple Arabic" : "simple English"}.`,
    `Clinic: Clinic ${f.clinic}`,
    `Original time: ${formatTime(f.time)}`,
    `Delay: ${f.delay} minutes`,
    `New arrival time: ${formatTime(f.newTime)}`,
    "Rules: use only these facts. Write times and numbers as digits. Mention the clinic number and the new arrival time.",
    "Do not give medical advice. Do not add names, phone numbers, links, reasons or blanks to fill in.",
    "Use at most 60 words. Return only the message."
  ].join("\n");
}

// ---------- 2. SAVED STATE (this browser only) ----------
const STORE = "ontime-student-v1", KEY_STORE = "ontime-student-key", MODEL_STORE = "ontime-student-model";
const DEFAULT_MODEL = "gemini-flash-latest";
const emptyState = () => ({ delays: {}, messages: {}, aiLog: [] });

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && typeof s.delays === "object" && s.delays && typeof s.messages === "object" && s.messages && Array.isArray(s.aiLog)) return s;
  } catch { /* damaged or blocked storage: start clean */ }
  return emptyState();
}
function store(key, value) {
  try { value ? localStorage.setItem(key, value) : localStorage.removeItem(key); return true; }
  catch { say("This browser is blocking storage, so progress will be lost when you close the page."); return false; }
}
function read(key) { try { return localStorage.getItem(key) || ""; } catch { return ""; } }

let state = loadState();
const save = () => store(STORE, JSON.stringify(state));
let selected = APPOINTMENTS[0].id;
let busy = false;
const notices = {};      // why an AI request failed, kept until its appointment is opened

const appt = id => APPOINTMENTS.find(a => a.id === id);
function factFor(id) {
  const a = appt(id), delay = state.delays[id] || 0;
  return { clinic: a.clinic, time: a.time, delay, newTime: a.time + delay, lang: a.lang };
}
const tooLate = id => factFor(id).newTime > CLINIC_CLOSES;
const affectedBy = id => APPOINTMENTS.filter(a => a.clinic === appt(id).clinic && a.time >= appt(id).time);

function setDelay(id, minutes) {
  for (const a of affectedBy(id)) {
    if (minutes) state.delays[a.id] = minutes; else delete state.delays[a.id];
    delete state.messages[a.id];                    // an old message would show the old time
  }
  save();
}

function statusOf(id) {
  if (!state.delays[id]) return ["On time", "ok"];
  if (tooLate(id)) return ["Needs rebooking", "bad"];
  const m = state.messages[id];
  if (m && m.ready) return ["Message ready", "ok"];
  return [`${state.delays[id]} min late`, "warn"];
}

// ---------- 3. THE AI CALL (the only place AI is used) ----------
async function askGemini(prompt) {
  const model = read(MODEL_STORE) || DEFAULT_MODEL;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST", signal: stop.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": read(KEY_STORE) },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    if (!res.ok) {
      const why = { 400: "Gemini refused the request. Check that the key is correct.", 401: "The key was not accepted.",
        403: "This key is not allowed to use Gemini.", 404: `The model "${model}" was not found. Change it on the About screen.`,
        429: "The free limit was reached. Wait a minute, or try another model name on the About screen." }[res.status];
      throw new Error(why || `Gemini has a problem right now (code ${res.status}). Try again later.`);
    }
    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join("").trim();
    if (!text) throw new Error("Gemini sent back an empty answer. Try again.");
    return { text, model: data.modelVersion || model };
  } catch (e) {
    if (e.name === "AbortError") throw new Error("Gemini took too long. Try again.");
    if (e instanceof TypeError) throw new Error("Could not reach Gemini. Check your internet connection.");
    throw e;
  } finally { clearTimeout(timer); }
}

// ---------- 4. SCREENS ----------
// h() builds elements. Text always goes in as text, so typed HTML can never run.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
const main = document.getElementById("main");
const say = text => { document.getElementById("live").textContent = text; };
const SCREENS = { today: ["Today", todayScreen], delay: ["Delay", delayScreen], message: ["Message", messageScreen],
  log: ["AI log", logScreen], about: ["About", aboutScreen] };
const current = () => SCREENS[location.hash.slice(1)] ? location.hash.slice(1) : "today";

function render() {
  const now = current();
  document.getElementById("nav").replaceChildren(...Object.entries(SCREENS).map(([id, [name]]) =>
    h("a", { href: "#" + id, "aria-current": id === now ? "page" : undefined }, name)));
  main.replaceChildren(...SCREENS[now][1]().filter(Boolean));
  document.title = `${SCREENS[now][0]} | ON-TIME Student Edition`;
}
function go(screen, id) {
  if (id) selected = id;
  if (current() === screen) render(); else location.hash = screen;
}
function picker(list) {
  return h("div", { class: "field" }, h("label", { for: "who" }, "Appointment"),
    h("select", { id: "who", onchange: e => { selected = e.target.value; render(); document.getElementById("who").focus(); } },
      list.map(a => h("option", { value: a.id, selected: a.id === selected },
        `${a.id}, Clinic ${a.clinic}, ${formatTime(a.time)}`))));
}

function todayScreen() {
  const late = APPOINTMENTS.filter(a => state.delays[a.id] && !tooLate(a.id));
  const ready = late.filter(a => state.messages[a.id]?.ready).length;
  return [
    h("h1", {}, "Today's appointments"),
    late.length
      ? h("div", { class: "progress" }, h("label", { for: "bar" }, `${ready} of ${late.length} delay messages ready`),
          h("progress", { id: "bar", max: late.length, value: ready }))
      : h("p", { class: "lead" }, "Everything is on time. If a clinic is running late, choose the first late appointment."),
    ...[1, 2, 3].map(c => h("section", {}, h("h2", {}, `Clinic ${c}`),
      h("ul", { class: "list" }, APPOINTMENTS.filter(a => a.clinic === c).map(a => {
        const f = factFor(a.id), [label, tone] = statusOf(a.id);
        return h("li", {},
          h("div", { class: "when" }, f.delay ? [h("s", {}, formatTime(a.time)), h("strong", {}, formatTime(f.newTime))] : h("strong", {}, formatTime(a.time))),
          h("div", { class: "who" }, h("span", {}, `Patient ${a.id}`), h("small", {}, LANGUAGES[a.lang])),
          h("span", { class: "tag " + tone }, label),
          f.delay && !tooLate(a.id)
            ? h("button", { onclick: () => go("message", a.id), "aria-label": `Write message for ${a.id}` }, "Message")
            : h("button", { class: "quiet", onclick: () => go("delay", a.id), "aria-label": `Report delay for ${a.id}` }, f.delay ? "Change" : "Late?"));
      }))))
  ];
}

function delayScreen() {
  const error = h("p", { id: "err", class: "error", role: "alert" });
  const input = h("input", { id: "mins", type: "text", inputmode: "numeric", autocomplete: "off", "aria-describedby": "hint err",
    value: state.delays[selected] || "" });
  const submit = e => {
    e.preventDefault();
    const r = parseDelay(input.value);
    error.textContent = r.error || "";
    input.setAttribute("aria-invalid", r.error ? "true" : "false");
    if (r.error) { input.focus(); return; }
    setDelay(selected, r.minutes);
    go("today"); say(`Delay of ${r.minutes} minutes saved.`);
  };
  const list = affectedBy(selected);
  return [
    h("h1", {}, "Report a delay"),
    h("p", { class: "lead" }, "The delay applies to this appointment and every later one in the same clinic."),
    h("form", { onsubmit: submit, novalidate: true, class: "card" }, picker(APPOINTMENTS),
      h("div", { class: "field" }, h("label", { for: "mins" }, "Delay in minutes"), input,
        h("small", { id: "hint" }, "A whole number from 5 to 180."), error),
      h("p", {}, `Patients affected: ${list.map(a => a.id).join(", ")}`),
      h("div", { class: "row" }, h("button", { type: "submit" }, "Save delay"),
        list.some(a => state.delays[a.id]) && h("button", { type: "button", class: "quiet",
          onclick: () => { setDelay(selected, 0); go("today"); say("Delay removed."); } }, "Back on time")))
  ];
}

function resultList(results) {
  return h("ul", { class: "checks" }, results.map(r => h("li", { class: r.ok ? "pass" : "fail" },
    h("strong", {}, `${r.ok ? "Pass" : "Problem"}: ${r.label}`), h("span", {}, r.detail))));
}

function messageScreen() {
  const late = APPOINTMENTS.filter(a => state.delays[a.id] && !tooLate(a.id));
  if (!late.length) return [h("h1", {}, "Check the message"), h("p", { class: "lead" }, "No delay has been reported, so there is no message to write."),
    h("a", { class: "button", href: "#delay" }, "Report a delay")];
  if (!late.some(a => a.id === selected)) selected = late[0].id;

  const id = selected, fact = factFor(id);
  const msg = state.messages[id] || (state.messages[id] = { text: "", source: "", ready: false });
  const note = h("div", { id: "note", role: "alert" });
  const results = h("div", { id: "results" });
  const sourceLabel = h("p", { id: "source" });
  const read_ = h("input", { type: "checkbox", id: "readit", onchange: () => refresh() });
  const readyBtn = h("button", { id: "ready", onclick: () => { msg.ready = true; save(); go("today"); say(`Message for ${id} is ready.`); } }, "Mark as ready");
  const box = h("textarea", { id: "msg", rows: 6, dir: "auto", value: msg.text, oninput: () => {
    msg.text = box.value; msg.ready = false; read_.checked = false;
    if (msg.source && !msg.source.endsWith("edited")) msg.source += ", edited";
    if (!msg.text) msg.source = "";
    save(); refresh();
  } });
  if (msg.ready) read_.checked = true;

  function refresh() {
    const has = msg.text.trim() !== "";
    const r = has ? checkMessage(msg.text, fact) : [];
    results.replaceChildren(...(has ? [h("h2", {}, r.every(x => x.ok) ? "The app found no problems" : "Fix these before it is ready"), resultList(r),
      h("p", { class: "hint" }, "The app compares facts. It cannot judge meaning or tone, so read the message yourself.")] : []));
    const ai = msg.source.startsWith("AI");
    sourceLabel.className = "source" + (ai ? " ai" : "");
    sourceLabel.textContent = !has ? "" : ai ? `AI generated${msg.source.endsWith("edited") ? ", then edited" : ""}. Check it against the appointment record.`
      : msg.source.startsWith("Template") ? `Fixed template, not AI${msg.source.endsWith("edited") ? ", then edited" : ""}.` : "Written by you.";
    readyBtn.disabled = !(has && read_.checked && r.every(x => x.ok));
    wrongBtn.hidden = !(ai && msg.logId);
  }
  function put(text, source, logId) {
    Object.assign(msg, { text, source, ready: false, logId });
    box.value = text; read_.checked = false; save(); refresh();
  }
  const wrongBtn = h("button", { class: "quiet", id: "wrong", onclick: () => {
    const entry = state.aiLog.find(x => x.logId === msg.logId);
    if (entry) { entry.flagged = true; save(); say("Saved in the AI log."); note.replaceChildren(h("p", { class: "info" }, "Flagged. Open the AI log to write what was wrong.")); }
  } }, "This is wrong");

  const aiBtn = h("button", { id: "ask", disabled: busy, onclick: async () => {
    if (busy) return;
    if (!read(KEY_STORE)) {
      note.replaceChildren(h("div", { class: "info" }, h("strong", {}, "No Gemini key yet, so the AI did not answer."),
        h("ol", {}, h("li", {}, "Open aistudio.google.com/apikey and create a free key."), h("li", {}, "Paste it on the About screen."), h("li", {}, "Come back and press the button again.")),
        h("p", {}, "Without a key you can still use the fixed template or write the message yourself."), h("a", { href: "#about" }, "Go to the About screen")));
      return;
    }
    if (!navigator.onLine) { note.replaceChildren(h("p", { class: "error" }, "You are offline. The AI needs an internet connection. The rest of the app still works.")); return; }
    busy = true; aiBtn.disabled = true; aiBtn.textContent = "Writing..."; note.replaceChildren();
    let failure = "";
    try {
      const answer = await askGemini(buildPrompt(fact));
      const entry = addToLog(id, fact, answer);
      // If the delay changed while waiting, the answer is out of date: keep it in the log only.
      if (state.delays[id] !== fact.delay) failure = "The delay changed while the AI was writing. Ask again.";
      else {
        state.messages[id] = Object.assign(msg, { text: answer.text, source: "AI", ready: false, logId: entry.logId });
        save();
      }
    } catch (e) { failure = e.message; }
    busy = false;
    if (failure) notices[id] = failure;
    say(failure ? `${id}: ${failure}` : `The AI message for ${id} is here. Check it.`);
    if (current() === "message") render();
  } }, busy ? "Writing..." : "Ask AI to write it");

  const view = [
    h("h1", {}, "Check the message"),
    h("div", { class: "card" }, picker(late),
      h("dl", { class: "facts" }, ...[["Clinic", fact.clinic], ["Was", formatTime(fact.time)], ["Delay", fact.delay + " min"], ["New time", formatTime(fact.newTime)], ["Language", LANGUAGES[fact.lang]]]
        .map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, String(v)))))),
    h("div", { class: "row" }, aiBtn, h("button", { class: "quiet", id: "template", onclick: () => put(templateMessage(fact), "Template") }, "Use fixed template")),
    note, sourceLabel,
    h("div", { class: "field" }, h("label", { for: "msg" }, "Message to the patient"), box), wrongBtn, results,
    h("div", { class: "approve" }, h("label", { class: "check" }, read_, " I read this message myself and it is correct"), readyBtn)
  ];
  refresh();
  if (notices[id]) { note.append(h("p", { class: "error" }, notices[id])); delete notices[id]; }
  return view;
}

// Asks for the ten fixed requests one by one. If it stops, pressing again continues from there.
const PAUSE = 7000;       // free keys allow only a few requests a minute
let tenStatus = "";
const tenLeft = () => TEN_CHECKS.filter((_, i) => !state.aiLog.some(x => x.set === i + 1)).length;
async function runTen() {
  if (busy) return;
  const show = text => { tenStatus = text; const el = document.getElementById("ten-status"); if (el) el.textContent = text; };
  if (!read(KEY_STORE)) return show("Add your Gemini key on the About screen first. No answers were made up.");
  if (!navigator.onLine) return show("You are offline. The AI needs an internet connection.");
  busy = true; render();
  const log = state.aiLog;                          // if the app is reset meanwhile, stop
  try {
    for (const [i, [id, delay]] of TEN_CHECKS.entries()) {
      if (log.some(x => x.set === i + 1)) continue;
      show(`Asking ${i + 1} of 10. Keep this page open.`);
      const a = appt(id), fact = { clinic: a.clinic, time: a.time, delay, newTime: a.time + delay, lang: a.lang };
      const answer = await askGemini(buildPrompt(fact));
      if (state.aiLog !== log) { show(""); break; }
      addToLog(id, fact, answer, i + 1);
      if (current() === "log") render();
      if (tenLeft()) await new Promise(r => setTimeout(r, PAUSE));
      if (state.aiLog !== log) { show(""); break; }
    }
    if (state.aiLog === log) show("All ten answers are here. Read each one and choose a verdict.");
  } catch (e) { show(`Stopped: ${e.message} Answers so far are saved. Press the button to continue.`); }
  busy = false; say(tenStatus);
  if (current() === "log" || current() === "message") render();
}
function addToLog(id, fact, answer, set) {
  const entry = { logId: Date.now(), at: new Date().toLocaleString("en-GB"), id, fact, model: answer.model, answer: answer.text, set,
    problems: checkMessage(answer.text, fact).filter(c => !c.ok).map(c => `${c.label}: ${c.detail}`), flagged: false, verdict: "", correction: "" };
  state.aiLog.push(entry); save();
  return entry;
}

// Markdown table for the AI-CHECK document.
function logAsText() {
  const clean = s => String(s).replace(/\|/g, "/").replace(/\s*\n\s*/g, " ");
  const rows = state.aiLog.map((x, i) => `| ${i + 1} | ${x.id}: Clinic ${x.fact.clinic}, ${formatTime(x.fact.time)}, ${x.fact.delay} min late, ${LANGUAGES[x.fact.lang]} | ${clean(x.answer)} | Appointment record: new time ${formatTime(x.fact.newTime)} | ${x.verdict || "TODO"} | ${clean(x.correction) || (x.verdict === "Correct" ? "None" : "TODO")} |`);
  return ["| # | Asked for | AI answer | Trusted source | Verdict | Correction |", "|---|---|---|---|---|---|", ...rows].join("\n");
}

function logScreen() {
  const log = state.aiLog, count = v => log.filter(x => x.verdict === v).length;
  const judged = log.filter(x => x.verdict).length;
  const summary = h("p", { class: "lead", id: "score" });
  const refresh = () => { const c = count("Correct"), p = count("Partly correct"), j = log.filter(x => x.verdict).length;
    summary.textContent = j ? `${c} correct, ${p} partly correct, ${count("Wrong")} wrong, out of ${j} judged. Accuracy (fully correct only): ${c}/${j} = ${Math.round(c / j * 100)}%.`
      : "Every AI answer is kept here exactly as it arrived. Judge each one yourself."; };
  refresh();
  const out = h("textarea", { id: "export", rows: 6, readonly: true, hidden: true, "aria-label": "AI log as a table" });
  return [
    h("h1", {}, "AI log"), summary, h("p", {}, `${log.length} AI answers, ${log.filter(x => x.flagged).length} flagged as wrong.`),
    h("section", { class: "card" }, h("h2", {}, "The 10 accuracy checks"),
      h("p", {}, "Ten fixed requests, chosen before any answer was seen. This takes about two minutes and uses your key."),
      h("button", { id: "ten", disabled: busy || !tenLeft(), onclick: runTen }, tenLeft() ? "Run the 10 checks" : "All 10 are done"),
      h("p", { id: "ten-status", role: "status" }, tenStatus)),
    !log.length ? h("p", { class: "empty" }, "No AI answers yet. Report a delay, then ask the AI to write a message.") : null,
    ...log.map((x, i) => h("article", { class: "card" }, h("h2", {}, `${x.set ? `Check ${x.set} of 10` : `Answer ${i + 1}`}: ${x.id}${x.flagged ? " (flagged)" : ""}`),
      h("p", { class: "source ai" }, `AI generated (${x.model}), ${x.at}`),
      h("p", { class: "hint" }, `Record: Clinic ${x.fact.clinic}, was ${formatTime(x.fact.time)}, ${x.fact.delay} min late, new time ${formatTime(x.fact.newTime)}, ${LANGUAGES[x.fact.lang]}`),
      h("blockquote", { dir: "auto" }, x.answer),
      h("p", {}, x.problems.length ? "The app found: " + x.problems.join(" ") : "The app found no problems."),
      h("div", { class: "field" }, h("label", { for: "v" + i }, "Your verdict"),
        h("select", { id: "v" + i, onchange: e => { x.verdict = e.target.value; save(); refresh(); } },
          ["", "Correct", "Partly correct", "Wrong"].map(v => h("option", { value: v, selected: v === x.verdict }, v || "Not judged yet")))),
      h("div", { class: "field" }, h("label", { for: "c" + i }, "What was wrong, and the correction"),
        h("input", { id: "c" + i, type: "text", dir: "auto", maxlength: 300, value: x.correction, oninput: e => { x.correction = e.target.value; save(); } })))),
    log.length ? h("button", { id: "copy", onclick: async () => {
      out.value = logAsText(); out.hidden = false;
      try { await navigator.clipboard.writeText(out.value); say("Table copied."); } catch { out.focus(); out.select(); say("Select the text and copy it."); }
    } }, "Copy as a table") : null, out
  ];
}

function aboutScreen() {
  const key = h("input", { id: "key", type: "password", autocomplete: "off", spellcheck: "false" });
  const model = h("input", { id: "model", type: "text", autocomplete: "off", value: read(MODEL_STORE) || DEFAULT_MODEL });
  const status = h("p", { id: "keystatus" }, read(KEY_STORE) ? "A key is saved in this browser." : "No key is saved.");
  const confirmBox = h("div", {});
  return [
    h("h1", {}, "About and limits"),
    h("section", {}, h("h2", {}, "Who it is for"), h("p", {}, "A dental student at a university teaching clinic. The clinic is running late, patients are waiting, and each one needs a clear message with the right new time.")),
    h("section", {}, h("h2", {}, "What it does not do"), h("ul", {}, ["It does not send messages. It only prepares them.", "It does not give medical advice.", "It does not use real patients. All ten are invented codes.", "It does not collect personal data. Do not type any into the boxes.", "It does not replace your own reading. The checker can miss a wrong meaning."].map(t => h("li", {}, t)))),
    h("section", {}, h("h2", {}, "Where AI is used"), h("p", {}, "In one place: the \"Ask AI to write it\" button. It sends the clinic number, times, delay and language to Google Gemini. It does not send the patient code. New times and checks are calculated by the app, not by AI.")),
    h("form", { class: "card", onsubmit: e => { e.preventDefault();
      if (key.value.trim() && !store(KEY_STORE, key.value.trim())) return;
      store(MODEL_STORE, model.value.trim() === DEFAULT_MODEL ? "" : model.value.trim());
      key.value = ""; status.textContent = read(KEY_STORE) ? "Saved. A key is stored in this browser." : "No key is saved."; say(status.textContent); } },
      h("h2", {}, "Gemini key"), status, h("p", { class: "hint" }, "Create a free key at aistudio.google.com/apikey. It stays in this browser and is sent only to Google. Remove it on a shared computer."),
      h("div", { class: "field" }, h("label", { for: "key" }, "Paste your key"), key),
      h("div", { class: "field" }, h("label", { for: "model" }, "Model name"), model),
      h("div", { class: "row" }, h("button", { type: "submit" }, "Save"),
        h("button", { type: "button", class: "quiet", onclick: () => { store(KEY_STORE, ""); status.textContent = "Key removed."; } }, "Remove key"))),
    h("section", { class: "card" }, h("h2", {}, "Start again"), h("p", {}, "Clears delays, messages and the AI log. Copy the AI log first if you need it. Your key stays."),
      h("button", { class: "danger", id: "reset", onclick: () => confirmBox.replaceChildren(h("p", {}, "Clear everything?"), h("div", { class: "row" },
        h("button", { class: "danger", id: "reset-yes", onclick: () => { state = emptyState(); tenStatus = ""; save(); go("today"); say("Everything was cleared."); } }, "Yes, clear it"),
        h("button", { class: "quiet", onclick: () => confirmBox.replaceChildren() }, "Keep it"))) }, "Reset the app"), confirmBox)
  ];
}

window.addEventListener("hashchange", () => { render(); main.focus(); window.scrollTo(0, 0); });
render();
