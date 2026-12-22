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
