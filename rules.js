"use strict";
/* THE RULES. No AI and no screen code here, so every rule can be tested alone.
   planDay works out new times. checkMessage compares a message with the facts. */

const NEEDS_MESSAGE = 5;      // delays shorter than this do not need a message

/* Works out when each patient will really start.
   delays = { "P-03": 30 } means P-03 starts 30 minutes late.
   The next patient starts at their own time, or when the clinic becomes free, whichever is later.
   So a gap in the day absorbs part of the delay, and a no-show frees the clinic. */
function planDay(appointments, delays) {
  const plan = {}, freeAt = {};
  for (const a of [...appointments].sort((x, y) => x.time - y.time)) {
    if (a.status === "noshow") { plan[a.id] = { start: a.time, delay: 0 }; continue; }
    const start = Math.max(a.time + (delays[a.id] || 0), freeAt[a.clinic] || 0);
    freeAt[a.clinic] = start + a.duration;
    plan[a.id] = { start, delay: start - a.time };
  }
  return plan;
}

// Checks a new or edited appointment. Returns an error, or "" if it is fine.
function appointmentProblem(a, others) {
  if (!Number.isInteger(a.time)) return "Choose a start time.";
  if (!Number.isInteger(a.duration) || a.duration < 10 || a.duration > 180) return "The length must be a whole number from 10 to 180 minutes.";
  if (a.time < OPENS || a.time + a.duration > CLOSES) return `It must fit between ${formatTime(OPENS)} and ${formatTime(CLOSES)}.`;
  const clash = others.find(o => o.id !== a.id && o.clinic === a.clinic && a.time < o.time + o.duration && o.time < a.time + a.duration);
  return clash ? `Clinic ${a.clinic} is busy with ${clash.id} from ${formatTime(clash.time)} to ${formatTime(clash.time + clash.duration)}.` : "";
}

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
