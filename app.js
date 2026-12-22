"use strict";
/* THE SCREENS AND SAVED DATA. The rules are in rules.js and the AI call is in ai.js. */

// ---------- Saved data (this browser only) ----------
const STORE = "ontime-v3";
const todayKey = () => new Date().toLocaleDateString("en-CA");
const sampleDay = () => SAMPLE_DAY.map(a => ({ ...a, status: "booked" }));
const newState = (appts = sampleDay()) => ({ date: todayKey(), appts, delays: {}, messages: {}, reports: [] });

// Accepts saved data only if every part has the right shape, so a damaged file cannot break the app.
function cleanState(s) {
  const isObj = x => x && typeof x === "object" && !Array.isArray(x), int = Number.isInteger;
  if (!isObj(s) || !Array.isArray(s.appts) || !isObj(s.delays) || !isObj(s.messages) || !Array.isArray(s.reports)) return null;
  const ids = new Set();
  for (const a of s.appts) {
    if (!isObj(a) || !/^P-\d{2,4}$/.test(a.id) || ids.has(a.id) || !CLINICS.includes(a.clinic) || !Object.hasOwn(SERVICES, a.service)
      || !Object.hasOwn(LANGUAGES, a.lang) || !Object.hasOwn(STATUS, a.status) || appointmentProblem(a, s.appts)) return null;
    ids.add(a.id);
  }
  const out = { date: String(s.date), appts: s.appts, delays: {}, messages: {}, reports: s.reports.filter(r => isObj(r) && typeof r.text === "string" && typeof r.facts === "string") };
  for (const id of ids) {
    if (int(s.delays[id]) && s.delays[id] >= 5 && s.delays[id] <= 180) out.delays[id] = s.delays[id];
    const m = s.messages[id];
    if (isObj(m) && typeof m.text === "string" && typeof m.facts === "string") out.messages[id] = { text: m.text, facts: m.facts, source: String(m.source || ""), edited: !!m.edited, ready: !!m.ready };
  }
  return out;
}
function store(key, value) {
  try { value ? localStorage.setItem(key, value) : localStorage.removeItem(key); return true; }
  catch { toast("This browser is blocking storage. Your work will be lost when you close the page.", "bad"); return false; }
}
let state;
try { state = cleanState(JSON.parse(localStorage.getItem(STORE))); } catch { /* damaged or blocked: start clean */ }
state ||= newState();
const save = () => store(STORE, JSON.stringify(state));

// Undo keeps the last few versions of the day while the page is open.
const past = [];
function change(text, fn) {
  past.push(JSON.stringify(state)); if (past.length > 20) past.shift();
  fn(); save(); render(); toast(text, "ok", true);
}
function undo() { if (past.length) { state = JSON.parse(past.pop()); save(); render(); toast("Undone."); } }

// ---------- Questions the screens ask about the day ----------
const byTime = list => [...list].sort((a, b) => a.time - b.time || a.clinic - b.clinic);
const appt = id => state.appts.find(a => a.id === id);
const plan = () => planDay(state.appts, state.delays);
function factFor(a, p = plan()) { return { clinic: a.clinic, time: a.time, delay: p[a.id].delay, newTime: p[a.id].start, lang: a.lang }; }
const pastClosing = (a, p) => p[a.id].start + a.duration > CLOSES;
const isWaiting = a => a.status === "booked";
const lateList = (p = plan()) => byTime(state.appts.filter(a => isWaiting(a) && p[a.id].delay >= NEEDS_MESSAGE && !pastClosing(a, p)));
// A message is only valid for the facts it was written for. If a time changes, it becomes out of date.
const factKey = f => [f.clinic, f.time, f.delay, f.lang].join("|");
function messageState(a, p = plan()) {
  if (!isWaiting(a) || p[a.id].delay < NEEDS_MESSAGE) return "none";
  if (pastClosing(a, p)) return "rebook";
  const m = state.messages[a.id];
  if (!m || !m.text) return "todo";
  if (m.facts !== factKey(factFor(a, p))) return "old";
  // Approval counts only while the message still passes every check.
  return m.ready && checkMessage(m.text, factFor(a, p)).every(c => c.ok) ? "ready" : "draft";
}
const MESSAGE_LABELS = { todo: ["Message needed", "warn"], old: ["Time changed, rewrite", "bad"], draft: ["Draft", "info"], ready: ["Message ready", "ok"], rebook: ["Past closing, rebook", "bad"] };

// ---------- Small building blocks ----------
// h() builds elements. Text always goes in as text, so typed HTML can never run.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "icon"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = ICONS[name];          // fixed shapes from icons.js, never user text
  return s;
}
const btn = (label, onclick, { kind = "", ic, ...rest } = {}) => h("button", { type: "button", class: "btn " + kind, onclick, ...rest }, ic && icon(ic), h("span", {}, label));
const badge = (text, tone) => h("span", { class: "badge " + tone }, text);
const field = (label, input, hint) => h("div", { class: "field" }, h("label", { for: input.id }, label), input, hint && h("small", { id: input.id + "-hint" }, hint));
const select = (id, options, value, props = {}) => h("select", { id, ...props }, options.map(([v, t]) => h("option", { value: v, selected: String(v) === String(value) }, t)));
const callout = (tone, ic, ...kids) => h("div", { class: "callout " + tone }, icon(ic), h("div", {}, kids));
const toTimeInput = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fromTimeInput = v => /^\d\d:\d\d$/.test(v) ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) : NaN;

let toastTimer;
function toast(text, tone = "ok", canUndo = false) {
  clearTimeout(toastTimer);
  document.getElementById("toast").replaceChildren(h("div", { class: "toast " + tone }, h("span", {}, text), canUndo && h("button", { type: "button", id: "undo", onclick: undo }, "Undo")));
  toastTimer = setTimeout(() => document.getElementById("toast").replaceChildren(), 7000);
}
function openDialog(title, body, onsubmit, submitLabel, kind = "primary") {
  const error = h("p", { class: "error", role: "alert", id: "dialog-error" });
  const close = () => { d.close(); };
  const form = h("form", { novalidate: true, onsubmit: e => { e.preventDefault(); const problem = onsubmit(); if (problem) error.textContent = problem; else close(); } },
    h("div", { class: "dialog-head" }, h("h2", { id: "dialog-title" }, title), h("button", { type: "button", class: "btn ghost square", "aria-label": "Close", onclick: close }, icon("close"))),
    body, error, h("div", { class: "row end" }, btn("Cancel", close), h("button", { type: "submit", class: "btn " + kind }, submitLabel)));
  const d = h("dialog", { "aria-labelledby": "dialog-title" }, form);
  d.addEventListener("close", () => d.remove());
  document.getElementById("dialogs").replaceChildren(d); d.showModal();
  return d;
}

// ---------- Navigation ----------
const SCREENS = { home: ["Home", homeScreen, "home"], day: ["Clinic day", dayScreen, "day"], schedule: ["Schedule", scheduleScreen, "schedule"],
  messages: ["Messages", messagesScreen, "messages"], summary: ["Summary", summaryScreen, "summary"],
  help: ["Help and limits", helpScreen, "help"], settings: ["Settings", settingsScreen, "settings"] };
const current = () => Object.hasOwn(SCREENS, location.hash.slice(1)) ? location.hash.slice(1) : "home";
function link(id, short) {
  const count = id === "messages" ? lateList().filter(a => messageState(a) !== "ready").length : 0;
  return h("a", { href: "#" + id, "aria-current": id === current() ? "page" : undefined, "aria-label": short ? SCREENS[id][0] : undefined, title: short ? SCREENS[id][0] : undefined },
    icon(SCREENS[id][2]), !short && h("span", {}, SCREENS[id][0]), count > 0 && h("b", { class: "count" }, count, h("span", { class: "sr" }, " to write")));
}
function render() {
  const focused = document.activeElement?.id, now = current();
  document.getElementById("nav").replaceChildren(...["home", "day", "schedule", "messages", "summary"].map(id => link(id)));
  document.getElementById("tools").replaceChildren(link("help", true), link("settings", true));
  main.replaceChildren(...[SCREENS[now][1]()].flat(9).filter(Boolean));
  main.className = "wrap screen-" + now;
  document.title = `${SCREENS[now][0]} | ON-TIME`;
  if (focused && document.activeElement === document.body) document.getElementById(focused)?.focus({ preventScroll: true });
}
const main = document.getElementById("main");
let selected = "";
function go(screen, id) { if (id) selected = id; if (current() === screen) render(); else location.hash = screen; }
const head = (title, lead, ...actions) => h("div", { class: "page-head" }, h("div", {}, h("h1", {}, title), h("p", {}, lead)), h("div", { class: "row" }, actions));

// ---------- Home ----------
function homeScreen() {
  return [
    h("section", { class: "hero" },
      h("div", {}, h("p", { class: "pill" }, icon("shield"), "For dental students in a teaching clinic"),
        h("h1", {}, "When the clinic runs late, patients should know"),
        h("p", { class: "lead" }, "Run the day from one screen. Report a delay once, and ON-TIME works out every new arrival time and prepares a checked message for each patient."),
        h("div", { class: "row" }, h("a", { class: "btn primary large", href: "#day" }, h("span", {}, "Open the clinic day"), icon("arrow")), h("a", { class: "btn large", href: "#help" }, "Read the limits"))),
      h("div", { class: "card demo" }, h("span", { class: "tile" }, icon("bell")), h("h2", {}, "Running late? Tell them in time."), h("p", {}, "An example of what each patient needs to know:"),
        h("div", { class: "delay-box" }, h("strong", {}, icon("clock"), "Clinic 1 is 30 minutes late"), h("div", { class: "times" }, h("div", {}, h("small", {}, "Original time"), h("s", {}, "10:30 AM")), h("div", {}, h("small", {}, "New arrival"), h("b", {}, "11:00 AM")))))),
    h("section", {}, h("p", { class: "eyebrow" }, "How it works"), h("h2", {}, "Four steps through a late clinic"),
      h("ol", { class: "steps" }, [["Follow the day", "Check patients in, start and complete treatment. Everyone's place is visible."], ["Report a delay", "Say who is late and by how long. Free gaps absorb part of the delay."],
        ["Prepare messages", "Ask the AI or use the fixed template, in English or Arabic."], ["Check and approve", "The app compares every message with the schedule. You read it and decide."]].map(([t, d]) => h("li", {}, h("h3", {}, t), h("p", {}, d))))),
    h("section", { class: "trust" }, [["shield", "No personal data", "Patients are codes, such as P-03. There are no accounts and nothing leaves this browser except an AI request."],
      ["spark", "AI in one place", "AI only writes the wording. The app calculates the times itself."], ["check", "Checked before use", "A message with a wrong time or clinic cannot be approved."]]
      .map(([i, t, d]) => h("div", {}, h("span", { class: "tile" }, icon(i)), h("h3", {}, t), h("p", {}, d))))
  ];
}

// ---------- Clinic day ----------
function stat(label, value, ic, tone, href) {
  return h(href ? "a" : "div", { class: "card stat " + (tone || ""), href }, h("span", {}, icon(ic), label), h("strong", {}, value));
}
function timeline(p) {
  const span = CLOSES - OPENS, at = m => (m - OPENS) / span * 100;
  const hours = []; for (let m = OPENS; m <= CLOSES; m += 60) hours.push(m);
  return h("section", { class: "card timeline", "aria-hidden": "true" },
    h("div", { class: "hours" }, hours.map(m => h("span", { style: `left:${at(m)}%` }, String(m / 60 % 12 || 12)))),
    CLINICS.map(c => h("div", { class: "track" }, h("b", {}, `Clinic ${c}`), h("div", {}, byTime(state.appts.filter(a => a.clinic === c)).map(a => {
      const late = p[a.id].delay > 0, left = Math.min(at(p[a.id].start), 97), width = Math.min(a.duration / span * 100, 100 - left);
      return [late && h("i", { style: `left:${at(a.time)}%;width:${a.duration / span * 100}%` }), h("span", { class: `block ${a.status} ${late && a.status !== "done" ? "late" : ""}`, style: `left:${left}%;width:${width}%` }, a.id)];
    })))),
    h("p", { class: "legend" }, h("span", { class: "k plan" }, "On time"), h("span", { class: "k late" }, "Running late"), h("span", { class: "k ghost" }, "Original time"), h("span", { class: "k done" }, "Completed")));
}
function setStatus(a, status) {
  change(`${a.id}: ${STATUS[status].label}.`, () => { a.status = status; });
}
function reportDelay(clinic, id) {
  const open = byTime(state.appts.filter(a => a.clinic === clinic && (a.status === "booked" || a.status === "arrived")));
  if (!open.length) return toast(`Clinic ${clinic} has no patients left to delay.`, "bad");
  let who = open.some(a => a.id === id) ? id : open[0].id;
  const mins = h("input", { id: "mins", type: "text", inputmode: "numeric", autocomplete: "off", "aria-describedby": "mins-hint dialog-error", value: state.delays[who] || "" });
  const preview = h("div", { id: "preview", "aria-live": "polite" });
  const show = () => {
    const r = parseDelay(mins.value);
    if (r.error) { preview.replaceChildren(); return; }
    const p = planDay(state.appts, { ...state.delays, [who]: r.minutes }), hit = open.filter(a => p[a.id].delay > 0);
    preview.replaceChildren(h("p", { class: "label" }, `${hit.length} ${hit.length === 1 ? "patient" : "patients"} affected`), h("ul", { class: "preview" }, hit.map(a => h("li", {}, h("b", {}, a.id), h("s", {}, formatTime(a.time)), h("strong", {}, formatTime(p[a.id].start)), h("small", {}, `${p[a.id].delay} min late`)))));
  };
  mins.addEventListener("input", show);
  openDialog(`Report a delay in Clinic ${clinic}`, h("div", { class: "stack" },
    field("First patient affected", select("who", open.map(a => [a.id, `${a.id}, ${formatTime(a.time)}`]), who, { onchange: e => { who = e.target.value; mins.value = state.delays[who] || ""; show(); } })),
    h("fieldset", {}, h("legend", {}, "How late?"), h("div", { class: "chips" }, [15, 30, 45, 60].map(n => h("button", { type: "button", class: "chip", onclick: () => { mins.value = n; show(); } }, `${n} min`)))),
    field("Minutes", mins, "A whole number from 5 to 180."), preview),
    () => { const r = parseDelay(mins.value); mins.setAttribute("aria-invalid", r.error ? "true" : "false"); if (r.error) { mins.focus(); return r.error; }
      change(`Clinic ${clinic}: delay of ${r.minutes} minutes saved.`, () => { state.delays[who] = r.minutes; }); }, "Save delay");
  show(); mins.focus();
}
function clearDelays(clinic) {
  change(`Clinic ${clinic} is back on time.`, () => { for (const a of state.appts) if (a.clinic === clinic) delete state.delays[a.id]; });
}
function dayRow(a, p) {
  const { start, delay } = p[a.id], m = messageState(a, p), next = Object.entries(STATUS[a.status].next), over = a.status === "done" || a.status === "noshow";
  return h("li", { class: "visit " + a.status, id: "row-" + a.id },
    h("div", { class: "v-time" }, delay > 0 ? [h("s", {}, formatTime(a.time)), h("strong", { class: over ? "" : "late" }, formatTime(start))] : h("strong", {}, formatTime(a.time))),
    h("div", { class: "v-who" }, h("strong", {}, a.id), h("span", {}, `${SERVICES[a.service][0]}, ${a.duration} min`)),
    h("div", { class: "v-tags" }, badge(STATUS[a.status].label, "s-" + a.status), delay > 0 && !over && badge(`${delay} min late`, "warn"), MESSAGE_LABELS[m] && badge(...MESSAGE_LABELS[m])),
    h("div", { class: "v-actions" },
      ["todo", "old", "draft"].includes(m) && btn("Write message", () => go("messages", a.id), { ic: "messages", id: "msg-" + a.id, "aria-label": `Write message for ${a.id}` }),
      next.map(([s, label], i) => btn(label, () => setStatus(a, s), { kind: i ? "ghost" : s === "done" ? "accent" : s === "treating" ? "primary" : "soft", id: `${s}-${a.id}`, "aria-label": `${label}: ${a.id}` }))));
}
function dayScreen() {
  const p = plan(), all = state.appts, late = all.filter(a => ["booked", "arrived"].includes(a.status) && p[a.id].delay > 0), todo = lateList(p).filter(a => messageState(a, p) !== "ready");
  const day = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  return [
    head("Clinic day", day, btn("Undo", undo, { ic: "undo", id: "undo-main", disabled: !past.length })),
    state.date !== todayKey() && callout("warn", "warn", h("p", {}, h("strong", {}, "This day was started on an earlier date. "), "Start today with the same schedule and no delays?"), btn("Start today", () => change("Today is ready.", startToday), { id: "start-today" })),
    h("div", { class: "stats" }, stat("Patients today", all.length, "users"), stat("Running late", late.length, "alarm", late.length ? "warn" : ""), stat("Messages to write", todo.length, "messages", todo.length ? "warn" : "", "#messages"), stat("Completed", all.filter(a => a.status === "done").length, "check")),
    !all.length ? h("div", { class: "card empty" }, icon("schedule"), h("h2", {}, "No appointments yet"), h("p", {}, "Add the first one, or load the sample day."), h("div", { class: "row" }, h("a", { class: "btn primary", href: "#schedule" }, "Go to the schedule"))) : [
      timeline(p),
      CLINICS.map(c => { const list = byTime(all.filter(a => a.clinic === c)), worst = Math.max(0, ...list.filter(a => late.includes(a)).map(a => p[a.id].delay));
        return list.length > 0 && h("section", { class: "card clinic", "aria-labelledby": "clinic-" + c },
          h("div", { class: "card-head" }, h("div", { class: "row" }, h("h2", { id: "clinic-" + c }, `Clinic ${c}`), worst ? badge(`Up to ${worst} min late`, "warn") : badge("On time", "ok")),
            h("div", { class: "row" }, list.some(a => state.delays[a.id]) && btn("Back on time", () => clearDelays(c), { kind: "ghost", id: "clear-" + c, "aria-label": `Clinic ${c} is back on time` }), btn("Report a delay", () => reportDelay(c), { ic: "alarm", id: "delay-" + c, "aria-label": `Report a delay in Clinic ${c}` }))),
          h("ul", { class: "visits" }, list.map(a => dayRow(a, p)))); })]
  ];
}
function startToday() { state.date = todayKey(); state.delays = {}; state.messages = {}; for (const a of state.appts) a.status = "booked"; }

// ---------- Schedule ----------
function nextId() { return "P-" + String(Math.max(0, ...state.appts.map(a => Number(a.id.slice(2)))) + 1).padStart(2, "0"); }
function editAppointment(a) {
  const x = a || { id: nextId(), clinic: 1, time: NaN, service: "exam", duration: SERVICES.exam[1], lang: "ar", status: "booked" };
  const length = h("input", { id: "a-length", type: "text", inputmode: "numeric", value: x.duration, autocomplete: "off" });
  const time = h("input", { id: "a-time", type: "time", step: 300, value: Number.isInteger(x.time) ? toTimeInput(x.time) : "" });
  const clinic = select("a-clinic", CLINICS.map(c => [c, `Clinic ${c}`]), x.clinic), lang = select("a-lang", Object.entries(LANGUAGES), x.lang);
  const service = select("a-service", Object.entries(SERVICES).map(([k, v]) => [k, v[0]]), x.service, { onchange: e => { length.value = SERVICES[e.target.value][1]; } });
  openDialog(a ? `Edit ${a.id}` : "Add an appointment", h("div", { class: "stack" }, h("p", { class: "hint" }, `The patient's code is ${x.id}. Do not enter a name or phone number anywhere.`),
    h("div", { class: "form-grid" }, field("Clinic", clinic), field("Start time", time), field("Service", service), field("Length in minutes", length), field("Message language", lang))),
    () => { const text = toLatinDigits(length.value).trim();
      const n = { ...x, clinic: Number(clinic.value), time: fromTimeInput(time.value), service: service.value, duration: /^\d+$/.test(text) ? Number(text) : NaN, lang: lang.value };
      const problem = appointmentProblem(n, state.appts); if (problem) return problem;
      change(a ? `${n.id} was updated.` : `${n.id} was added.`, () => { if (a) Object.assign(a, n); else state.appts.push(n); }); }, a ? "Save changes" : "Add appointment");
}
function removeAppointment(a) {
  change(`${a.id} was removed.`, () => { state.appts = state.appts.filter(o => o !== a); delete state.delays[a.id]; delete state.messages[a.id]; });
}
function scheduleScreen() {
  const list = byTime(state.appts);
  return [
    head("Schedule", `${list.length} appointments, ${formatTime(OPENS)} to ${formatTime(CLOSES)}`, btn("Add appointment", () => editAppointment(), { kind: "primary", ic: "plus", id: "add" })),
    list.length ? h("div", { class: "table-wrap", tabindex: "0", role: "region", "aria-label": "Appointments" }, h("table", {}, h("thead", {}, h("tr", {}, ["Time", "Patient", "Clinic", "Service", "Length", "Language", "Actions"].map(t => h("th", { scope: "col" }, t)))),
      h("tbody", {}, list.map(a => h("tr", {}, h("td", { class: "strong" }, formatTime(a.time)), h("td", { class: "strong" }, a.id), h("td", {}, `Clinic ${a.clinic}`), h("td", {}, SERVICES[a.service][0]), h("td", {}, `${a.duration} min`), h("td", {}, LANGUAGES[a.lang]),
        h("td", {}, h("div", { class: "row tight" }, h("button", { type: "button", class: "btn ghost square", id: "edit-" + a.id, "aria-label": `Edit ${a.id}`, title: "Edit", onclick: () => editAppointment(a) }, icon("edit")), h("button", { type: "button", class: "btn ghost square danger", id: "remove-" + a.id, "aria-label": `Remove ${a.id}`, title: "Remove", onclick: () => removeAppointment(a) }, icon("trash")))))))))
      : h("div", { class: "card empty" }, icon("schedule"), h("h2", {}, "The schedule is empty"), h("p", {}, "Add the first appointment, or load the sample day below.")),
    h("div", { class: "card split" }, h("div", {}, h("h2", {}, "Change the whole day"), h("p", {}, "You can undo either choice.")), h("div", { class: "row" },
      btn("Load the sample day", () => change("The sample day is loaded.", () => { state = { ...newState(), reports: state.reports }; }), { id: "load-sample" }),
      btn("Start with an empty day", () => change("The schedule is empty.", () => { state = { ...newState([]), reports: state.reports }; }), { id: "load-empty" })))
  ];
}

// ---------- Messages ----------
let busy = "";              // the patient whose AI message is being written
const notices = {};         // why an AI request failed, kept until that patient is opened
function messagesScreen() {
  const p = plan(), late = lateList(p), rebook = state.appts.filter(a => isWaiting(a) && p[a.id].delay >= NEEDS_MESSAGE && pastClosing(a, p));
  const rebookNote = rebook.length > 0 && callout("danger", "warn", h("p", {}, h("strong", {}, `${rebook.map(a => a.id).join(", ")} would finish after ${formatTime(CLOSES)}. `), "Ask reception to rebook. No delay message is prepared."));
  if (!late.length) return [head("Messages", "Patients who need to know about a delay appear here."), rebookNote,
    h("div", { class: "card empty" }, icon("check"), h("h2", {}, "No delay messages needed"), h("p", {}, "Report a delay on the Clinic day screen when a clinic is running late."), h("a", { class: "btn primary", href: "#day" }, "Open the clinic day"))];
  if (!late.some(a => a.id === selected)) selected = (late.find(a => messageState(a, p) !== "ready") || late[0]).id;
  const ready = late.filter(a => messageState(a, p) === "ready").length;
  return [
    head("Messages", `${ready} of ${late.length} ready`), h("progress", { max: late.length, value: ready, "aria-label": "Messages ready" }), rebookNote,
    h("div", { class: "inbox" },
      h("ul", { class: "people", "aria-label": "Patients" }, late.map(a => h("li", {}, h("button", { type: "button", id: "open-" + a.id, "aria-current": a.id === selected ? "true" : undefined, onclick: () => { selected = a.id; render(); } },
        h("strong", {}, a.id), h("span", {}, `Clinic ${a.clinic}, ${formatTime(p[a.id].start)}`), badge(...MESSAGE_LABELS[messageState(a, p)]))))),
      editor(appt(selected), p))
  ];
}
function editor(a, p) {
  const id = a.id, fact = factFor(a, p), key = factKey(fact), old = messageState(a, p) === "old";
  let m = state.messages[id]; if (!m || old) m = { text: "", facts: key, source: "", edited: false, ready: false };
  if (m.ready && messageState(a, p) !== "ready") m.ready = false;
  const note = h("div", { id: "note", role: "alert" }), results = h("div", { id: "results" }), source = h("p", { id: "source" });
  const keep = () => { state.messages[id] = m; save(); };
  const readBox = h("input", { type: "checkbox", id: "readit", onchange: () => refresh() }); readBox.checked = m.ready;
  const box = h("textarea", { id: "msg", rows: 6, dir: "auto", value: m.text, oninput: () => { m.text = box.value; m.edited = !!m.source; m.ready = false; if (!m.text) { m.source = ""; m.edited = false; } readBox.checked = false; keep(); refresh(); } });
  const readyBtn = btn("Approve message", () => { m.ready = true; keep(); const next = lateList().find(x => messageState(x) !== "ready"); if (next) selected = next.id; render(); toast(`${id}: message approved.`); if (next) document.getElementById("open-" + next.id)?.focus(); }, { kind: "accent", ic: "check", id: "ready" });
  const copyBtn = btn("Copy", async () => { try { await navigator.clipboard.writeText(m.text); toast("Message copied."); } catch { box.focus(); box.select(); toast("Press Ctrl+C to copy the selected text."); } }, { ic: "copy", id: "copy" });
  const wrongBtn = btn("Report wrong AI answer", () => { state.reports.push({ text: m.text, facts: `Clinic ${fact.clinic}, was ${formatTime(fact.time)}, ${fact.delay} min late, new time ${formatTime(fact.newTime)}, ${LANGUAGES[fact.lang]}` }); save(); wrongBtn.disabled = true; toast("Saved. You can copy reports from Settings."); }, { kind: "ghost", ic: "flag", id: "wrong" });
  const put = (text, from) => { m = { text, facts: key, source: from, edited: false, ready: false }; box.value = text; readBox.checked = false; wrongBtn.disabled = false; keep(); refresh(); };
  function refresh() {
    const has = m.text.trim() !== "", r = has ? checkMessage(m.text, fact) : [], bad = r.filter(x => !x.ok);
    const row = x => h("li", { class: x.ok ? "pass" : "fail" }, icon(x.ok ? "check" : "warn"), h("span", {}, h("strong", {}, x.label), h("small", {}, x.detail)));
    results.replaceChildren(...(!has ? [] : [bad.length ? h("div", { class: "result bad" }, h("h3", {}, `${bad.length} ${bad.length === 1 ? "problem" : "problems"} to fix`), h("ul", { class: "checks" }, bad.map(row))) : h("div", { class: "result good" }, h("h3", {}, icon("check"), "All checks passed"), h("p", {}, "The app compares facts. Only you can judge the meaning.")),
      h("details", {}, h("summary", {}, `See all ${r.length} checks`), h("ul", { class: "checks" }, r.map(row)))]));
    source.className = "source " + (m.source === "ai" ? "ai" : "");
    source.replaceChildren(...(!has ? [] : m.source === "ai" ? [icon("spark"), `AI generated${m.edited ? ", then edited" : ""}. Check it against the schedule.`] : [m.source === "file" ? "From a saved copy. Read it again before approving." : m.source === "template" ? `Fixed template, not AI${m.edited ? ", then edited" : ""}` : "Written by you"]));
    readyBtn.disabled = m.ready || !(has && readBox.checked && !bad.length); readyBtn.lastChild.textContent = m.ready ? "Approved" : "Approve message";
    copyBtn.hidden = !m.ready; wrongBtn.hidden = m.source !== "ai";
  }
  const ask = btn(busy === id ? "Writing..." : "Ask AI to write it", () => requestAi(a, fact, note), { kind: "primary", ic: "spark", id: "ask", disabled: !!busy });
  if (notices[id]) { note.append(callout("danger", "warn", h("p", {}, notices[id]))); delete notices[id]; }
  else if (old) note.append(callout("warn", "warn", h("p", {}, "The time changed after the last message was written, so it was cleared. Write a new one.")));
  const view = h("section", { class: "card editor", "aria-label": `Message for ${id}` },
    h("div", { class: "delay-box" }, h("strong", {}, icon("clock"), `${id}, Clinic ${fact.clinic}: ${fact.delay} minutes late`), h("div", { class: "times" }, h("div", {}, h("small", {}, "Original time"), h("s", {}, formatTime(fact.time))), h("div", {}, h("small", {}, "New arrival"), h("b", {}, formatTime(fact.newTime))), h("div", {}, h("small", {}, "Language"), h("span", {}, LANGUAGES[fact.lang])))),
    h("div", { class: "row" }, ask, btn("Use fixed template", () => put(templateMessage(fact), "template"), { ic: "file", id: "template" })), note,
    h("div", { class: "field" }, h("label", { for: "msg" }, "Message to the patient"), box), source, results,
    h("div", { class: "approve" }, h("label", { class: "tick" }, readBox, h("span", {}, "I read this message and it is correct")), h("div", { class: "row" }, readyBtn, copyBtn, wrongBtn)));
  refresh();
  return view;
}
async function requestAi(a, fact, note) {
  if (busy) return;
  if (!read(KEY_STORE)) { note.replaceChildren(callout("info", "spark", h("p", {}, h("strong", {}, "The AI needs a Gemini key, so it did not answer. ")), h("p", {}, "Add a free key in Settings. Until then, use the fixed template or write the message yourself."), h("a", { href: "#settings" }, "Open Settings"))); return; }
  if (!navigator.onLine) { note.replaceChildren(callout("danger", "warn", h("p", {}, "You are offline. The AI needs an internet connection. The rest of the app still works."))); return; }
  busy = a.id; render();
  let failure = "";
  try {
    const answer = await askGemini(buildPrompt(fact)), now = appt(a.id);
    // If the day changed while waiting, the answer is out of date and is not used.
    if (!now || !isWaiting(now) || factKey(factFor(now)) !== factKey(fact)) failure = "The schedule changed while the AI was writing. Ask again.";
    else { state.messages[a.id] = { text: answer.text, facts: factKey(fact), source: "ai", edited: false, ready: false }; save(); }
  } catch (e) { failure = e.message; }
  busy = ""; if (failure) notices[a.id] = failure;
  toast(failure ? `${a.id}: ${failure}` : `The AI message for ${a.id} is here. Check it.`, failure ? "bad" : "ok");
  if (!document.querySelector("dialog[open]")) render();
}

// ---------- Summary ----------
function summaryScreen() {
  const p = plan(), all = state.appts, seen = all.filter(a => a.status !== "noshow"), late = seen.filter(a => p[a.id].delay >= NEEDS_MESSAGE);
  const avg = late.length ? Math.round(late.reduce((n, a) => n + p[a.id].delay, 0) / late.length) : 0, onTime = seen.length ? Math.round((seen.length - late.length) / seen.length * 100) : 0;
  const bars = (title, rows, unit) => { const max = Math.max(1, ...rows.map(r => r[1])); return h("section", { class: "card" }, h("h2", {}, title), h("ul", { class: "bars" }, rows.map(([l, v]) => h("li", {}, h("span", {}, l), h("i", { "aria-hidden": "true" }, h("b", { style: `width:${v / max * 100}%` })), h("strong", {}, v + unit))))); };
  return [
    head("Summary", new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), btn("Print or save as PDF", () => window.print(), { ic: "print", id: "print" })),
    h("div", { class: "stats" }, stat("Starting on time", seen.length ? onTime + "%" : "None", "clock"), stat("Average delay", avg + " min", "alarm", avg ? "warn" : ""), stat("Completed", all.filter(a => a.status === "done").length, "check"), stat("No-shows", all.filter(a => a.status === "noshow").length, "users")),
    h("p", { class: "hint" }, "Based on the schedule and the delays you reported. On time means less than 5 minutes late. Average delay counts late patients only."),
    h("div", { class: "two" }, bars("Longest delay by clinic", CLINICS.map(c => [`Clinic ${c}`, Math.max(0, ...seen.filter(a => a.clinic === c).map(a => p[a.id].delay))]), " min"), bars("Patients by step", Object.entries(STATUS).map(([k, s]) => [s.label, all.filter(a => a.status === k).length]), "")),
    all.length > 0 && h("div", { class: "table-wrap", tabindex: "0", role: "region", "aria-label": "Day record" }, h("table", {}, h("thead", {}, h("tr", {}, ["Patient", "Clinic", "Planned", "Expected", "Delay", "Step", "Message"].map(t => h("th", { scope: "col" }, t)))), h("tbody", {}, byTime(all).map(a => h("tr", {}, [a.id, a.clinic, formatTime(a.time), a.status === "noshow" ? "None" : formatTime(p[a.id].start), `${p[a.id].delay} min`, STATUS[a.status].label, MESSAGE_LABELS[messageState(a, p)]?.[0] || "Not needed"].map(t => h("td", {}, t)))))))
  ];
}

// ---------- Help and limits ----------
function helpScreen() {
  const list = items => h("ul", {}, items.map(t => h("li", {}, t)));
  return [
    head("Help and limits", "What ON-TIME does, and what it deliberately does not do."),
    h("div", { class: "two" },
      h("section", { class: "card" }, h("h2", {}, "Who it is for"), h("p", {}, "A dental student in a university teaching clinic. Treatment is taking longer than planned, patients are on their way, and each one needs the right new time.")),
      h("section", { class: "card" }, h("h2", {}, "Where AI is used"), h("p", {}, "In one place: \"Ask AI to write it\". It sends the clinic number, times, delay and language to Google Gemini. It never sends the patient code or service. The app calculates the times and runs the checks itself.")),
      h("section", { class: "card" }, h("h2", {}, "What it does not do"), list(["It does not send messages. You copy an approved message yourself.", "It does not give medical advice.", "It does not use real patients. The sample day is invented.", "It does not collect personal data. Never type names, phones or medical details.", "It does not share the day between devices."])),
      h("section", { class: "card" }, h("h2", {}, "What the checker can miss"), p_("It compares times, minutes, clinic, day and language with the schedule. It does not understand meaning. For example, \"Please do not come at 11:00 AM\" has the right time but the wrong meaning. Always read the message."))),
    h("section", { class: "card" }, h("h2", {}, "How new times are calculated"), h("p", {}, "The next patient starts at their own time, or when the clinic becomes free, whichever is later. A free gap absorbs part of a delay. A no-show frees the clinic, so later patients can move back."))
  ];
}
const p_ = t => h("p", {}, t);

// ---------- Settings ----------
function settingsScreen() {
  const key = h("input", { id: "key", type: "password", autocomplete: "off", spellcheck: "false" }), model = h("input", { id: "model", type: "text", autocomplete: "off", value: read(MODEL_STORE) || DEFAULT_MODEL });
  const has = !!read(KEY_STORE);
  const file = h("input", { id: "file", type: "file", accept: "application/json,.json", class: "sr", "aria-label": "Open a saved copy", onchange: async () => {
    let s = null; try { s = cleanState(JSON.parse(await file.files[0].text())); } catch { /* not a valid copy */ }
    if (!s) { toast("That file is not a valid ON-TIME copy. Nothing was changed.", "bad"); file.value = ""; } else {
      // A file cannot approve a message. The student must read and approve each one again.
      for (const m of Object.values(s.messages)) { m.ready = false; if (m.source !== "ai") m.source = "file"; }
      change("The saved copy is open. Approve its messages again.", () => { state = s; });
    } } });
  return [
    head("Settings", "Everything here is stored in this browser only."),
    h("form", { class: "card stack", onsubmit: e => { e.preventDefault(); const k = key.value.trim(), m = model.value.trim();
      if (k && !store(KEY_STORE, k)) return; store(MODEL_STORE, m === DEFAULT_MODEL ? "" : m); render(); toast(read(KEY_STORE) ? "Saved. The AI is ready to use." : "Saved. No key has been added yet."); } },
      h("div", { class: "card-head" }, h("h2", {}, "AI writing"), has ? badge("Key saved", "ok") : badge("No key", "s-booked")),
      h("p", {}, "Create a free key at ", h("a", { href: "https://aistudio.google.com/apikey", target: "_blank", rel: "noopener noreferrer" }, "aistudio.google.com/apikey"), ". It is sent only to Google. Remove it on a shared computer."),
      h("div", { class: "form-grid" }, field("Gemini key", key, has ? "Paste a new key to replace the saved one." : "Paste your key here."), field("Model", model, "Change this only if Gemini says the model is not available.")),
      h("div", { class: "row" }, h("button", { type: "submit", class: "btn primary" }, "Save"), has && btn("Remove key", () => { store(KEY_STORE, ""); render(); toast("The key was removed."); }, { kind: "danger", id: "remove-key" }))),
    h("section", { class: "card split" }, h("div", {}, h("h2", {}, "Copy of the day"), h("p", {}, "Save the schedule as a file, or open one on another device. The key is not included.")), h("div", { class: "row" },
      btn("Save a copy", () => { const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: "application/json" })); h("a", { href: url, download: `on-time-${state.date}.json` }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }, { ic: "download", id: "export" }),
      btn("Open a copy", () => file.click(), { ic: "upload", id: "import" }), file)),
    h("section", { class: "card split" }, h("div", {}, h("h2", {}, "Reported AI answers"), h("p", { id: "report-count" }, state.reports.length ? `${state.reports.length} saved.` : "None yet. Use \"Report wrong AI answer\" on a message.")),
      state.reports.length > 0 && h("div", { class: "row" }, btn("Copy reports", async () => { const t = state.reports.map((r, i) => `${i + 1}. ${r.facts}\n${r.text}`).join("\n\n"); try { await navigator.clipboard.writeText(t); toast("Reports copied."); } catch { toast("This browser blocked copying.", "bad"); } }, { ic: "copy", id: "copy-reports" }))),
    h("section", { class: "card split" }, h("div", {}, h("h2", {}, "Start again"), h("p", {}, "Loads the sample day and removes all messages and reports. Your key stays.")),
      btn("Reset the app", () => openDialog("Reset the app?", h("p", {}, "This removes your schedule, delays, messages and reports."), () => { change("The app was reset.", () => { state = newState(); }); }, "Reset", "danger solid"), { kind: "danger", id: "reset" }))
  ];
}

window.addEventListener("hashchange", () => { document.querySelector("dialog[open]")?.close(); document.getElementById("toast").replaceChildren(); render(); main.focus({ preventScroll: true }); window.scrollTo(0, 0); });
render();
