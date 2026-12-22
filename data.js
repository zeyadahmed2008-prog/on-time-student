// ALL THE DATA IN THE APP. Every patient is invented: codes only, no names, phones or IDs.
// time = minutes after midnight, so 9:00 AM is 9 * 60 = 540.
const CLINIC_CLOSES = 17 * 60;

const APPOINTMENTS = [
  { id: "P-01", clinic: 1, time: 9 * 60,       lang: "en" },
  { id: "P-02", clinic: 1, time: 9 * 60 + 45,  lang: "ar" },
  { id: "P-03", clinic: 1, time: 10 * 60 + 30, lang: "en" },
  { id: "P-04", clinic: 1, time: 11 * 60 + 15, lang: "ar" },
  { id: "P-05", clinic: 2, time: 10 * 60,      lang: "en" },
  { id: "P-06", clinic: 2, time: 11 * 60 + 30, lang: "ar" },
  { id: "P-07", clinic: 2, time: 13 * 60,      lang: "en" },
  { id: "P-08", clinic: 3, time: 12 * 60,      lang: "ar" },
  { id: "P-09", clinic: 3, time: 13 * 60 + 30, lang: "en" },
  { id: "P-10", clinic: 3, time: 15 * 60 + 30, lang: "ar" }
];

const LANGUAGES = { en: "English", ar: "Arabic" };

// The ten AI requests for our accuracy check, fixed before any answer was seen: [patient, delay].
const TEN_CHECKS = [["P-01", 40], ["P-02", 40], ["P-03", 40], ["P-04", 40], ["P-05", 75],
  ["P-06", 75], ["P-07", 75], ["P-08", 25], ["P-09", 25], ["P-10", 25]];

// Delay lengths written as words, so the checker can read them.
const NUMBER_WORDS = {
  five: 5, ten: 10, fifteen: 15, twenty: 20, "twenty-five": 25, thirty: 30, "thirty-five": 35, forty: 40, "forty-five": 45,
  fifty: 50, "fifty-five": 55, sixty: 60, "seventy-five": 75, ninety: 90,
  "خمس": 5, "عشر": 10, "عشرين": 20, "عشرون": 20, "ثلاثين": 30, "ثلاثون": 30, "أربعين": 40, "أربعون": 40,
  "خمسين": 50, "خمسون": 50, "ستين": 60, "ستون": 60, "تسعين": 90, "تسعون": 90
};

// Words that suggest the message is giving medical advice. The checker looks for these.
const MEDICAL_WORDS = [
  "medicine", "medication", "painkiller", "antibiotic", "ibuprofen", "paracetamol", "aspirin",
  "dose", "tablet", "pill", "diagnosis", "rinse", "mouthwash", "do not eat", "don't eat", "avoid eating",
  "دواء", "أدوية", "مسكن", "مضاد حيوي", "جرعة", "أقراص", "تشخيص", "مضمضة", "لا تأكل", "تجنب الأكل"
];

// Words that move the appointment to another day. A delay is always for today.
const OTHER_DAY_WORDS = [
  "tomorrow", "next week", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "غدا", "غدًا", "بكرة", "الأسبوع القادم", "الأحد", "الاثنين", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"
];
