'use strict';
/**
 * Hands-free log parser: "bench press 40 kilo 10 reps", "squat 3 sets 12 reps 60 kg", "aaj 2 roti dal khaya".
 * Returns structured workout entries and meal entries plus a confidence estimate.
 */
const { prep } = require('./text');

const EXERCISES = [
  { id: 'hammer_curl', name: 'Hammer Curl', hi: 'हैमर कर्ल', re: /hammer\s*(?:curl|karl)/ },
  { id: 'incline_press', name: 'Incline Press', hi: 'इन्क्लाइन प्रेस', re: /incline/ },
  { id: 'bench_press', name: 'Bench Press', hi: 'बेंच प्रेस', re: /\bben[cs]?h?\b|\bbench/ },
  { id: 'squat', name: 'Squat', hi: 'स्क्वाट', re: /\bs(?:qu|kv|kw|q)a+t|baithak|baithk/ },
  { id: 'deadlift', name: 'Deadlift', hi: 'डेडलिफ्ट', re: /\bd[ei]a?d\s*lift/ },
  { id: 'shoulder_press', name: 'Shoulder Press', hi: 'शोल्डर प्रेस', re: /shoulder|sholder|kandh|overhead\s*pres|\bohp\b|military\s*pres/ },
  { id: 'bicep_curl', name: 'Bicep Curl', hi: 'बाइसेप कर्ल', re: /bicep|baicep|\bcurls?\b|\bkarl\b/ },
  { id: 'tricep', name: 'Tricep Pushdown', hi: 'ट्राइसेप', re: /tricep|push\s*down|pushdown|skull\s*crush/ },
  { id: 'dips', name: 'Dips', hi: 'डिप्स', re: /\bdips?\b/ },
  { id: 'lat_pulldown', name: 'Lat Pulldown', hi: 'लैट पुलडाउन', re: /lat\s*pull|pull\s*down|pulldown/ },
  { id: 'pull_up', name: 'Pull-ups', hi: 'पुल-अप्स', re: /pull\s*ups?|pullups?|pul\s*ap|chin\s*ups?|\bpulap/ },
  { id: 'push_up', name: 'Push-ups', hi: 'पुश-अप्स', re: /push\s*ups?|pushups?|pushap|pus\s*ap|\bdand\b|\bdands\b/ },
  { id: 'row', name: 'Row', hi: 'रो', re: /\brows?\b|barbell\s*row|dumbbell\s*row/ },
  { id: 'leg_press', name: 'Leg Press', hi: 'लेग प्रेस', re: /leg\s*pres/ },
  { id: 'lunges', name: 'Lunges', hi: 'लंजेस', re: /lunge|lunj|lanj/ },
  { id: 'plank', name: 'Plank', hi: 'प्लैंक', re: /plank|plaink/ },
  { id: 'chest_fly', name: 'Chest Fly', hi: 'चेस्ट फ्लाई', re: /\bfly\b|\bflys\b|flyes|pec\s*deck|cable\s*cross/ },
  { id: 'lateral_raise', name: 'Lateral Raise', hi: 'लेटरल रेज़', re: /lateral|side\s*raise/ },
  { id: 'crunch', name: 'Crunches', hi: 'क्रंचेस', re: /crunch|sit\s*ups?|situp/ },
  { id: 'burpee', name: 'Burpees', hi: 'बर्पीज़', re: /burpee|barpi/ },
  { id: 'skipping', name: 'Skipping', hi: 'स्किपिंग', re: /skipping|jump\s*rope|\brope\b/ },
  { id: 'cycling', name: 'Cycling', hi: 'साइकलिंग', re: /\bcycl|saikil|saikl|\bbike\b/, cardio: true },
  { id: 'running', name: 'Running', hi: 'दौड़', re: /\brun(?:ning)?\b|\bdaud\w*|\bjog\w*|treadmill|trademill/, cardio: true },
];
const TIMED = new Set(['plank', 'running', 'cycling', 'skipping']);

const FOODS = [
  { id: 'paratha', name: 'Paratha', hi: 'पराठा', re: /parath[ae]?/, kcal: 260, protein: 6, unit: 'pc' },
  { id: 'roti', name: 'Roti', hi: 'रोटी', re: /\brot[iy]s?\b|chapat[iy]|phulka/, kcal: 70, protein: 2.5, unit: 'pc' },
  { id: 'dal', name: 'Dal', hi: 'दाल', re: /\bda+l\b|dhal|sambar/, kcal: 130, protein: 7, unit: 'katori' },
  { id: 'rajma', name: 'Rajma', hi: 'राजमा', re: /rajma/, kcal: 150, protein: 8, unit: 'katori' },
  { id: 'chole', name: 'Chole', hi: 'छोले', re: /chol[ae]y?|chana\b|chickpea/, kcal: 170, protein: 9, unit: 'katori' },
  { id: 'rice', name: 'Rice', hi: 'चावल', re: /chaval|chawal|\brice\b/, kcal: 200, protein: 4, unit: 'katori' },
  { id: 'sabzi', name: 'Sabzi', hi: 'सब्ज़ी', re: /sabz[iy]|sabji|\bveg(?:etable)?s?\b/, kcal: 90, protein: 2, unit: 'katori' },
  { id: 'paneer', name: 'Paneer (100g)', hi: 'पनीर', re: /paneer/, kcal: 265, protein: 18, unit: '100g' },
  { id: 'egg', name: 'Egg', hi: 'अंडा', re: /\bande?s?\b|\banda\b|\beggs?\b/, kcal: 78, protein: 6, unit: 'pc' },
  { id: 'milk', name: 'Milk (glass)', hi: 'दूध', re: /do+dh|dudh|\bmilk\b/, kcal: 150, protein: 8, unit: 'glass' },
  { id: 'curd', name: 'Curd', hi: 'दही', re: /dahi|\bcurd\b|yogurt|yoghurt|lassi|chaas|chhach/, kcal: 100, protein: 5, unit: 'katori' },
  { id: 'chicken', name: 'Chicken (100g)', hi: 'चिकन', re: /chicken|murg[ai]?\b/, kcal: 165, protein: 31, unit: '100g' },
  { id: 'fish', name: 'Fish (100g)', hi: 'मछली', re: /\bfish\b|machh?li/, kcal: 140, protein: 22, unit: '100g' },
  { id: 'banana', name: 'Banana', hi: 'केला', re: /\bkel[ae]s?\b|banana/, kcal: 105, protein: 1.3, unit: 'pc' },
  { id: 'apple', name: 'Apple', hi: 'सेब', re: /\bseb\b|\bapple/, kcal: 95, protein: 0.5, unit: 'pc' },
  { id: 'oats', name: 'Oats', hi: 'ओट्स', re: /\boats?\b|dalia|daliya/, kcal: 150, protein: 5, unit: 'katori' },
  { id: 'whey', name: 'Protein shake', hi: 'प्रोटीन शेक', re: /whey|protein\s*(?:shake|powder)|\bshake\b/, kcal: 120, protein: 24, unit: 'scoop' },
  { id: 'idli', name: 'Idli', hi: 'इडली', re: /\bidli|\bidly/, kcal: 40, protein: 2, unit: 'pc' },
  { id: 'dosa', name: 'Dosa', hi: 'डोसा', re: /\bdosa/, kcal: 130, protein: 3, unit: 'pc' },
  { id: 'poha', name: 'Poha', hi: 'पोहा', re: /\bpoha/, kcal: 250, protein: 5, unit: 'plate' },
  { id: 'khichdi', name: 'Khichdi', hi: 'खिचड़ी', re: /khichd[ie]|khichri/, kcal: 250, protein: 8, unit: 'plate' },
  { id: 'samosa', name: 'Samosa', hi: 'समोसा', re: /samosa/, kcal: 260, protein: 4, unit: 'pc' },
  { id: 'biryani', name: 'Biryani', hi: 'बिरयानी', re: /biryani|biriyani/, kcal: 450, protein: 18, unit: 'plate' },
  { id: 'nuts', name: 'Nuts', hi: 'मेवे', re: /badam|almond|moongfali|peanut|akhrot|walnut/, kcal: 160, protein: 6, unit: 'handful' },
  { id: 'sattu', name: 'Sattu drink', hi: 'सत्तू', re: /\bsattu/, kcal: 150, protein: 7, unit: 'glass' },
  { id: 'chai', name: 'Chai', hi: 'चाय', re: /\bchai\b|\btea\b/, kcal: 80, protein: 2, unit: 'cup' },
];
const WATER_RE = /\bpaan[iy]\b|\bwater\b|\bjal\b/;
const EAT_VERB = /khaay[ae]|kha\s*(?:liy|li\b|lia)|\bkhaa?\b|\bate\b|eaten|\bhad\b|having|\bpiy[aei]|pi\s*(?:liy|li\b|lia)|\bpee\b|drank|drink|breakfast|nashta|lunch|dinner|snack|khana/;

const exName = (ex, lang) => (lang === 'en' ? ex.name : ex.hi);

function extractNumbers(clause) {
  let c = ` ${clause} `;
  const take = (re) => { const m = c.match(re); if (!m) return null; c = c.replace(m[0], ' '); return m; };
  const r = {};
  const NUM = '(\\d+(?:\\.\\d+)?)';
  let m;
  if ((m = take(new RegExp(`${NUM}\\s*(?:km|kms|kilometers?|kilometres?|kilomitar)\\b`)))) r.km = Number(m[1]);
  if ((m = take(new RegExp(`${NUM}\\s*(?:lbs?|pounds?)\\b`)))) r.weightKg = Math.round(Number(m[1]) * 0.4536 * 10) / 10;
  if ((m = take(new RegExp(`${NUM}\\s*(?:kgs?|kilos?|kilograms?|kila)\\b`)))) r.weightKg = Number(m[1]);
  if ((m = take(new RegExp(`${NUM}\\s*(?:hours?|hrs?|ghanta|ghante)\\b`)))) r.minutes = Number(m[1]) * 60;
  if ((m = take(new RegExp(`${NUM}\\s*(?:min|mins|minutes?|minit|minat|mnt)\\b`)))) r.minutes = (r.minutes || 0) + Number(m[1]);
  if ((m = take(new RegExp(`${NUM}\\s*(?:sec|secs|seconds?)\\b`)))) r.minutes = (r.minutes || 0) + Math.round((Number(m[1]) / 60) * 10) / 10;
  if ((m = take(new RegExp(`${NUM}\\s*x\\s*${NUM}`)))) { r.sets = Number(m[1]); r.reps = Number(m[2]); }
  if ((m = take(new RegExp(`${NUM}\\s*(?:sets?|rounds?|sait|saits)\\b(?:\\s*(?:of|ke|ki|x|by|me|mein)\\s*${NUM}(?!\\s*(?:kg|kilo)))?`)))) {
    r.sets = Number(m[1]);
    if (m[2] && r.reps == null) r.reps = Number(m[2]);
  }
  if ((m = take(new RegExp(`${NUM}\\s*(?:reps?|repetitions?|baar|bar|times?|rap|raps|reeps)\\b`)))) r.reps = Number(m[1]);
  if (r.reps == null && (m = take(new RegExp(`\\b(?:reps?|rap)\\s*(?:of|=)?\\s*${NUM}`)))) r.reps = Number(m[1]);
  if (r.weightKg == null && (m = take(new RegExp(`\\b(?:weight|wazan|vajan|with|ke saath)\\s*${NUM}\\b`)))) r.weightKg = Number(m[1]);
  r.leftover = (c.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  return r;
}

function describe(e, lang) {
  const ex = EXERCISES.find((x) => x.id === e.exerciseId);
  const bits = [ex ? exName(ex, lang) : e.name];
  const hi = lang !== 'en';
  if (e.sets && e.reps) bits.push(hi ? `${e.sets} सेट × ${e.reps} रेप्स` : `${e.sets} sets × ${e.reps} reps`);
  else if (e.reps) bits.push(hi ? `${e.reps} रेप्स` : `${e.reps} reps`);
  else if (e.sets) bits.push(hi ? `${e.sets} सेट` : `${e.sets} sets`);
  if (e.weightKg) bits.push(hi ? `${e.weightKg} किलो` : `${e.weightKg} kg`);
  if (e.minutes) bits.push(hi ? `${e.minutes} मिनट` : `${e.minutes} min`);
  if (e.km) bits.push(`${e.km} km`);
  return bits.join(', ');
}

/** Split an utterance into clauses and read one workout entry from each clause that names an exercise. */
function parseWorkouts(text) {
  const clauses = text.split(/\s*(?:,|\baur\b|\band\b|\bphir\b|\bfir\b|\bthen\b|\bplus\b|\buske baad\b|\.(?=\s|$))\s*/).filter(Boolean);
  const entries = [];
  for (const clause of clauses) {
    const ex = EXERCISES.find((x) => x.re.test(clause));
    const nums = extractNumbers(clause);
    if (!ex) {
      // a dangling "10 reps" / "40 kilo" belongs to the previous exercise if that one lacks it
      const prev = entries[entries.length - 1];
      if (prev && !FOODS.some((f) => f.re.test(clause))) {
        for (const k of ['sets', 'reps', 'weightKg', 'minutes', 'km']) if (nums[k] != null && prev[k] == null) prev[k] = nums[k];
      }
      continue;
    }
    const e = { type: 'workout', exerciseId: ex.id, name: ex.name, cardio: !!ex.cardio };
    for (const k of ['sets', 'reps', 'weightKg', 'minutes', 'km']) if (nums[k] != null) e[k] = nums[k];
    if (nums.leftover.length === 1) {
      const n = nums.leftover[0];
      if (TIMED.has(ex.id) && e.minutes == null && e.km == null) e.minutes = n;
      else if (e.reps == null) e.reps = n;
    } else if (nums.leftover.length === 2 && e.weightKg == null && e.reps == null && !ex.cardio) {
      e.reps = nums.leftover[0]; e.weightKg = nums.leftover[1];
      e.guessed = true; // "bench press 10 40": order is ambiguous -> flagged for confirmation
    }
    if (ex.cardio && e.weightKg != null && e.km == null && /kilo\b/.test(clause)) { e.km = e.weightKg; delete e.weightKg; }
    entries.push(e);
  }
  return entries.map((e) => {
    const sets = e.sets || 1;
    const detail = ['sets', 'reps', 'weightKg', 'minutes', 'km'].some((k) => e[k] != null);
    return { ...e, sets: e.sets || (e.reps ? 1 : undefined), volumeKg: e.reps && e.weightKg ? Math.round(sets * e.reps * e.weightKg) : 0, complete: detail };
  });
}

function qtyNear(text, index, length, food) {
  const before = text.slice(0, index).trim().split(' ').slice(-3);
  const after = text.slice(index + length).trim().split(' ').slice(0, 2);
  const isNum = (t) => /^\d+(?:\.\d+)?$/.test(t || '');
  const UNIT = /^(?:katori|katoris|bowl|bowls|glass|glasses|plate|plates|piece|pieces|pcs|cup|cups|scoop|scoops|slice|slices|handful)$/;
  let qty = null;
  const b = before.slice();
  if (UNIT.test(b[b.length - 1] || '') && isNum(b[b.length - 2])) qty = Number(b[b.length - 2]);
  else if (isNum(b[b.length - 1])) qty = Number(b[b.length - 1]);
  else if (isNum(after[0]) && !/(?:kg|kilo|min|rs|rupaye|baje)/.test(after[1] || '')) qty = Number(after[0]);
  const grams = text.slice(Math.max(0, index - 14), index).match(/(\d+)\s*(?:g|gm|gram|grams)\s*$/);
  if (grams && food.unit === '100g') qty = Number(grams[1]) / 100;
  return qty || 1;
}

function parseMeal(text) {
  const items = [];
  const seen = new Set();
  for (const f of FOODS) {
    const m = f.re.exec(text);
    if (!m || seen.has(f.id)) continue;
    seen.add(f.id);
    const qty = qtyNear(text, m.index, m[0].length, f);
    items.push({ id: f.id, name: f.name, qty, unit: f.unit, kcal: Math.round(f.kcal * qty), protein: Math.round(f.protein * qty * 10) / 10 });
  }
  const water = WATER_RE.exec(text);
  const waterQty = water ? qtyNear(text, water.index, water[0].length, { unit: 'glass' }) : 0;
  if (!items.length && !(water && (EAT_VERB.test(text) || /glass|bottle|litre|liter/.test(text)))) return null;
  const mealType = /breakfast|nashta/.test(text) ? 'breakfast' : /lunch|dopahar/.test(text) ? 'lunch' : /dinner|raat/.test(text) ? 'dinner' : /snack/.test(text) ? 'snack' : 'meal';
  return {
    type: items.length ? 'meal' : 'water', mealType, items,
    waterGlasses: water ? waterQty : 0,
    kcal: items.reduce((s, i) => s + i.kcal, 0),
    protein: Math.round(items.reduce((s, i) => s + i.protein, 0) * 10) / 10,
  };
}

function describeMeal(meal, lang) {
  if (meal.type === 'water') return lang === 'en' ? `${meal.waterGlasses} glass water` : `${meal.waterGlasses} गिलास पानी`;
  const food = (i) => FOODS.find((f) => f.id === i.id);
  const unit = { pc: ['', ''], katori: ['कटोरी', 'bowl'], glass: ['गिलास', 'glass'], plate: ['प्लेट', 'plate'], '100g': ['×100 ग्राम', '×100 g'], scoop: ['स्कूप', 'scoop'], handful: ['मुट्ठी', 'handful'], cup: ['कप', 'cup'] };
  return meal.items.map((i) => `${i.qty} ${unit[i.unit][lang === 'en' ? 1 : 0]} ${lang === 'en' ? i.name.replace(/ \(.*\)/, '') : food(i).hi}`.replace(/\s+/g, ' ').trim()).join(', ');
}

/**
 * parseLog(raw) -> { entries, meal, confidence, recognized, needsDetail, text }
 * confidence: 0..1 — share of the utterance explained by exercises / numbers / foods.
 */
function parseLog(raw) {
  const { text } = prep(raw);
  const workouts = parseWorkouts(text);
  const complete = workouts.filter((w) => w.complete);
  const incomplete = workouts.filter((w) => !w.complete);
  const eats = EAT_VERB.test(text) || workouts.length === 0;
  const meal = eats ? parseMeal(text) : null;
  const recognized = complete.length + (meal ? 1 : 0);
  let confidence = 0;
  if (recognized) {
    confidence = 0.55 + 0.15 * Math.min(complete.length + (meal ? 1 : 0), 2);
    if (complete.length === workouts.length && workouts.length) confidence += 0.1;
    if (workouts.some((w) => w.guessed)) confidence -= 0.25;
    if (incomplete.length) confidence -= 0.2;
  }
  return { entries: complete, incomplete, meal, recognized, confidence: Math.max(0, Math.min(1, Math.round(confidence * 100) / 100)), text };
}

module.exports = { parseLog, describe, describeMeal, EXERCISES, FOODS };
