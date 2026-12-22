"use strict";
/* THE ONLY PLACE AI IS USED: writing one delay message with Google Gemini.
   The key stays in this browser and is sent only to Google. */
const KEY_STORE = "ontime-student-key", MODEL_STORE = "ontime-student-model", DEFAULT_MODEL = "gemini-flash-latest";
function read(key) { try { return localStorage.getItem(key) || ""; } catch { return ""; } }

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
        403: "This key is not allowed to use Gemini.", 404: `The model "${model}" was not found. Change it on the Settings screen.`,
        429: "The free limit was reached. Wait a minute, or try another model name on the Settings screen." }[res.status];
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
