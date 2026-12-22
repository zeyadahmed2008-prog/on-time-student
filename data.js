// ALL THE STARTING DATA. Every patient is invented: codes only, no names, phones or IDs.
// Times are minutes after midnight, so 9:00 AM is 9 * 60 = 540.
const OPENS = 8 * 60, CLOSES = 17 * 60;
const CLINICS = [1, 2, 3];
const LANGUAGES = { en: "English", ar: "Arabic" };

// Services and how long each one usually takes, in minutes. These are planning times for the sample only.
const SERVICES = { exam: ["Examination", 30], cleaning: ["Cleaning", 45], filling: ["Filling", 60],
  extraction: ["Extraction", 45], root: ["Root canal visit", 60], ortho: ["Orthodontic check", 30] };

const SAMPLE_DAY = [
  { id: "P-01", clinic: 1, time: 540, duration: 45, service: "cleaning",   lang: "en" },
  { id: "P-02", clinic: 1, time: 585, duration: 45, service: "extraction", lang: "ar" },
  { id: "P-03", clinic: 1, time: 630, duration: 45, service: "cleaning",   lang: "en" },
  { id: "P-04", clinic: 1, time: 675, duration: 60, service: "filling",    lang: "ar" },
  { id: "P-05", clinic: 2, time: 600, duration: 60, service: "root",       lang: "en" },
  { id: "P-06", clinic: 2, time: 690, duration: 60, service: "filling",    lang: "ar" },
  { id: "P-07", clinic: 2, time: 780, duration: 30, service: "exam",       lang: "en" },
  { id: "P-08", clinic: 3, time: 720, duration: 60, service: "filling",    lang: "ar" },
  { id: "P-09", clinic: 3, time: 810, duration: 60, service: "root",       lang: "en" },
  { id: "P-10", clinic: 3, time: 930, duration: 60, service: "filling",    lang: "ar" }
];

// A patient moves through these steps. Each step lists the next steps allowed.
const STATUS = {
  booked:    { label: "Booked",       next: { arrived: "Check in", noshow: "No-show" } },
  arrived:   { label: "Arrived",      next: { treating: "Start treatment" } },
  treating:  { label: "In treatment", next: { done: "Complete" } },
  done:      { label: "Completed",    next: {} },
  noshow:    { label: "No-show",      next: {} }
};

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
