'use strict';
/**
 * Rule-based Hinglish/Hindi/English profile extraction.
 * Works on romanized + numberized text, so Devanagari STT output and typed Roman Hinglish share the same rules.
 */
const { prep, canon, skel, editDistance } = require('./text');

const CITY_ALIASES = {
  Kanpur: ['kanpur', 'cawnpore', 'kanpoor'],
  Lucknow: ['lucknow', 'lakhnau', 'lukhnow'],
  Delhi: ['delhi', 'dilli', 'dehli', 'new delhi', 'nayi dilli'],
  Gurugram: ['gurugram', 'gurgaon', 'gudgaon', 'gurugaon'],
  Noida: ['noida'],
  Ghaziabad: ['ghaziabad', 'gaziabad'],
  Faridabad: ['faridabad'],
  Bengaluru: ['bengaluru', 'bangalore', 'bengalore', 'bengluru', 'bangaluru'],
  Mumbai: ['mumbai', 'bombay', 'munbai'],
  Pune: ['pune', 'puna', 'poona'],
  Hyderabad: ['hyderabad', 'haidarabad'],
  Chennai: ['chennai', 'madras'],
  Kolkata: ['kolkata', 'calcutta', 'kolkatta'],
  Jaipur: ['jaipur'],
  Ahmedabad: ['ahmedabad', 'amdavad'],
  Indore: ['indore', 'indor'],
  Bhopal: ['bhopal'],
  Patna: ['patna'],
  Chandigarh: ['chandigarh'],
  Varanasi: ['varanasi', 'banaras', 'benaras', 'kashi'],
  Prayagraj: ['prayagraj', 'allahabad'],
  Nagpur: ['nagpur'],
  Surat: ['surat'],
  Ranchi: ['ranchi'],
  Dehradun: ['dehradun', 'dehradoon'],
  Agra: ['agra'],
  Meerut: ['meerut', 'merath'],
  Jodhpur: ['jodhpur'],
  Coimbatore: ['coimbatore', 'kovai'],
  Kochi: ['kochi', 'cochin'],
};
const AREAS = {
  Kanpur: ['Kakadeo', 'Swaroop Nagar', 'Arya Nagar', 'Kidwai Nagar', 'Govind Nagar', 'Civil Lines'],
  Gurugram: ['DLF Phase 3', 'Sushant Lok', 'Golf Course Road'],
  Delhi: ['Lajpat Nagar', 'Janakpuri', 'Dwarka', 'Rajouri Garden', 'Saket'],
  Bengaluru: ['Koramangala', 'HSR Layout', 'Indiranagar', 'Whitefield'],
  Lucknow: ['Gomti Nagar', 'Aliganj', 'Hazratganj'],
  Mumbai: ['Andheri', 'Bandra', 'Powai'],
  Pune: ['Kothrud', 'Baner'],
  Jaipur: ['Malviya Nagar', 'Vaishali Nagar'],
};
const GOALS = {
  weight_loss: /(?:vaz|vaj|vag)a?n\s*(?:kam|ghat|ghata|kama)|(?:weight|vet|wait|veight)\s*(?:los+|lose|loose|kam|reduc)|fat\s*(?:los+|burn|kam)|motap|lo[so]e?\s*weight|slim|patla\s*hon|tummy|belly|pet\s*(?:kam|andar)|\bdiet\b/,
  muscle_gain: /muscl|mas+a?l|mass\s*gain|\bbulk|body\s*(?:ban|build)|bodybuild|(?:vaz|vaj)a?n\s*(?:badh|bad)|weight\s*(?:gain|badh|bad)|gain\s*weight|six\s*pack|sixpack|physique|tagda|tagad|\bmass\b/,
  strength: /strength|strong|ta+k+a+t|power\s*lift|powerlift/,
  fitness: /fitness|\bfit\b|fit\s*(?:rehn|rahn|hon)|stamina|health|sehat|cardio|flexib|active|endurance/,
};
const STOP = new Set('main me mein mai men hoon hun hu rehta rahta rehti rahti hai ka ki ke se the a an gym i am im my live living based from in at and naya new beginner experienced coach'.split(' '));

const RS = 'rs|rupees?|rupa?y[ae]s?|rupiy[ae]|rupe+s?|inr';
const SESSION = 'sess?ion|seshan|sesan|sashan|class|sitting|visit';
const normName = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function findCity(rom) {
  const words = rom.split(' ');
  const grams = [];
  for (let n = 2; n >= 1; n--) for (let i = 0; i + n <= words.length; i++) grams.push(words.slice(i, i + n).join(' '));
  for (const g of grams) { // exact (spelling-insensitive) alias hit first
    for (const [city, aliases] of Object.entries(CITY_ALIASES)) if (aliases.some((a) => canon(a) === canon(g))) return city;
  }
  for (const g of grams.filter((x) => !x.includes(' '))) { // consonant-skeleton fuzzy hit
    const sk = skel(g);
    if (sk.length < 3) continue;
    for (const [city, aliases] of Object.entries(CITY_ALIASES)) {
      if (aliases.some((a) => { const ak = skel(a); return ak === sk || (sk.length >= 4 && ak.length >= 4 && editDistance(ak, sk) <= 1 && ak[0] === sk[0]); })) return city;
    }
  }
  const m = rom.match(/(?:\bin|\bfrom|\bat|based in|live in|living in)\s+([a-z]{3,})\b/) || rom.match(/\b([a-z]{3,})\s+(?:mein|me|men|mai|mei|se hoon|ka rehne|ki rehne)\s+(?:reh|rah|hoon|hun)/);
  if (m && !STOP.has(m[1]) && !/^(gym|the|evening|morning|night|week|month|year|years|session)$/.test(m[1])) return normName(m[1]);
  return null;
}

function findArea(rom) {
  const flat = canon(rom);
  for (const [city, list] of Object.entries(AREAS)) {
    for (const a of list) if (flat.includes(canon(a.toLowerCase()))) return { area: a, city };
  }
  const sector = rom.match(/sector\s*(\d{1,3})\b/);
  return sector ? { area: `Sector ${sector[1]}`, city: null } : null;
}

function findTime(text) {
  const m = text.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(?:baje|bje|bajey|baj|am|pm|a m|p m|o'?clock|oclock)\b/) || text.match(/\b(\d{1,2}):(\d{2})\b/);
  const ap = text.match(/\d\s*(a|p) ?m\b/);
  const period = ap ? (ap[1] === 'a' ? 'am' : 'pm')
    : /(subah|subha|sabah|savere|savera|morning)/.test(text) ? 'am'
    : /(shaam|sham|sandhya|evening)/.test(text) ? 'pm'
    : /(raat|rat\b|night)/.test(text) ? 'night'
    : /(dopahar|dophar|dupahar|afternoon|lunch time)/.test(text) ? 'noon' : null;
  if (!m) {
    const defaults = { am: 6, pm: 18, night: 21, noon: 13 };
    return period ? { hour: defaults[period], minute: 0, approx: true } : null;
  }
  let hour = Number(m[1]);
  const minute = Number(m[2] || 0);
  if (hour > 23 || minute > 59) return null;
  if (hour < 13) {
    if (period === 'pm' || (period === 'night' && hour >= 6)) hour = hour === 12 ? 12 : hour + 12;
    else if (period === 'night') hour = hour === 12 ? 0 : hour; // "raat 1 baje"
    else if (period === 'noon') hour = hour < 6 ? hour + 12 : hour;
    else if (period === 'am') hour = hour === 12 ? 0 : hour;
    else if (hour >= 1 && hour <= 3) hour += 12; // no period: 1-3 => afternoon
    else if (hour >= 4 && hour <= 9) hour += 12; // 4-9 => evening is the common gym slot
  }
  return { hour, minute };
}

function findMoney(text, level, offersCoaching) {
  const amt = '(\\d+(?:\\.\\d+)?)';
  const pats = [
    new RegExp(`\\b(?:${RS})\\.?\\s*${amt}`),
    new RegExp(`${amt}\\s*(?:${RS})\\b`),
    new RegExp(`(?:budget|bajat|bajt)\\s*(?:hai|is|of|around|about|lagbhag|approx|ka|ke)?\\s*${amt}`),
    new RegExp(`${amt}\\s*(?:ka|ki|ke)\\s*(?:budget|bajat)`),
    new RegExp(`${amt}\\s*(?:per|pe|har|prati)\\s*(?:${SESSION})`),
    new RegExp(`(?:${SESSION}|rate|charge|fees?)\\s*(?:ke|ka|ki|is|of|=)?\\s*${amt}`),
  ];
  let amount = null;
  for (const p of pats) { const m = text.match(p); if (m) { amount = Number(m[1]); break; } }
  if (!amount) return null;
  const per = /(?:per|har|prati|ek|pe)\s*(?:sess?ion|seshan|class|sitting|visit)|sess?ion|seshan|\bclass\b/.test(text) ? 'session'
    : /(?:month|mahin|mahine|maheene|monthly|mahina|\bmaas\b)/.test(text) ? 'month' : null;
  const rateCue = offersCoaching || /\b(?:rate|charge|fees?|lunga|lungi|leta|leti|dunga|dungi)\b/.test(text);
  const isRate = rateCue || (level === 'experienced' && !/budget|bajat|bajt/.test(text));
  if (isRate) return { kind: 'rate', amount, per: 'session' };
  return { kind: 'budget', amount, per: per || 'month' };
}

function findLevel(text) {
  const yrs = text.match(/(\d+(?:\.\d+)?)\s*(?:saal|sal|years?|yrs?|varsh)\s+(?:se|ka\s+(?:\w+\s+)?(?:experience|anubhav)|of|experience|gym|training|from|\w+\s+se)\b/);
  const mos = text.match(/(\d+)\s*(?:mahin\w*|maheen\w*|months?)\s+(?:se|ka|of|from|\w+\s+se)\b/);
  const years = yrs ? Number(yrs[1]) : mos ? Number(mos[1]) / 12 : null;
  const offers = /(?:coach|koch|train|sikha|guide|help)\w*\s*(?:kar|de|dena|karna|karunga|karungi|dunga|dungi|sakta|sakti|sakte)/.test(text)
    || /(?:can|could|will)\s+(?:coach|train|teach|guide)/.test(text) || /\bi\s*(?:coach|train)\b/.test(text);
  const seeksCoach = /(?:coach|trainer|guide|mentor)\s*(?:chahiye|chahie|chaiye|chahta|chahti|dhund|find|needed|want)|(?:need|want|looking for)\s+(?:a\s+)?(?:coach|trainer|buddy|partner)/.test(text);
  const beginnerCue = /\b(?:naya|nayi|nayee|new|beginner|newbie|starter|fresher|shuru|shuruaat|zero|first\s*time)\b|p[ae]h?[ae]?l[ie]+\s+baar|nay[aei]+\s+naya/.test(text);
  const expCue = /\b(?:experienced|experience|anubhavi|advanced|veteran|pro|seasoned)\b/.test(text) && !/(?:no|nahi|nahin|zero|koi)\s+(?:\w+\s+)?experience|experience\s+(?:nahi|nahin|zero|no)/.test(text);
  let level = null;
  if (expCue || (years != null && years >= 3)) level = 'experienced';
  else if (offers && !beginnerCue) level = 'experienced';
  else if (/\bintermediate\b/.test(text) || (years != null && years >= 1)) level = 'intermediate';
  else if (beginnerCue || seeksCoach || (years != null && years < 1)) level = 'beginner';
  return { level, years, offers };
}

function detectLanguage(rom, devanagari) {
  if (devanagari) return 'hi';
  return /\b(hai|hain|hoon|hun|mein|men|chahiye|chahie|rehta|rahta|rehti|naya|nayi|baje|shaam|subah|saal|rupaye|mera|karna|karo|kar|aaj|khaya|kilo|aur|nahi|haan|jaata|jaati|wala|wale|theek|sahi|pehle|dusre|bhai|kuch|bhi|yaar|mujhe|mujhko|meri|matlab|lekin|abhi)\b/.test(rom) ? 'hi' : 'en';
}

/** Parse one utterance into profile fields (only the fields it actually mentions). */
function parseProfile(raw) {
  const { rom, text, devanagari } = prep(raw);
  const out = {};
  const lv = findLevel(text);
  if (lv.level) out.level = lv.level;
  if (lv.years != null) out.years = Math.round(lv.years * 10) / 10;
  if (lv.offers) out.offersCoaching = true;
  const areaHit = findArea(rom);
  const city = findCity(rom) || (areaHit && areaHit.city);
  if (city) out.city = city;
  if (areaHit) out.area = areaHit.area;
  let best = null;
  for (const [goal, re] of Object.entries(GOALS)) { const m = text.match(re); if (m && (best === null || m.index < best.index)) best = { goal, index: m.index }; }
  if (best) out.goal = best.goal;
  const time = findTime(text);
  if (time) out.time = time;
  const money = findMoney(text, lv.level, lv.offers);
  if (money) { if (money.kind === 'rate') { out.coachRate = money.amount; out.offersCoaching = true; } else out.budget = { amount: money.amount, per: money.per }; }
  const nm = rom.match(/(?:mera naam|my name is|naam|name)\s+([a-z]{2,})/);
  if (nm && !STOP.has(nm[1]) && !['hai', 'is'].includes(nm[1])) out.name = normName(nm[1]);
  out.language = detectLanguage(rom, devanagari);
  return out;
}

const FIELD_ORDER = ['level', 'city', 'goal', 'time', 'money'];
const hasField = (d, f) => (f === 'money' ? !!(d.budget || d.coachRate) : !!d[f]) || (d.skipped || []).includes(f);

function missingFields(draft) { return FIELD_ORDER.filter((f) => !hasField(draft, f)); }

/** Merge new fields into a draft; returns the merged draft and which keys changed. */
function mergeDraft(draft, parsed) {
  const merged = { ...draft };
  const changed = [];
  for (const [k, v] of Object.entries(parsed)) {
    if (k === 'language') continue;
    if (JSON.stringify(merged[k]) !== JSON.stringify(v)) { merged[k] = v; changed.push(k); }
  }
  if (merged.coachRate && merged.level === 'beginner') merged.level = 'intermediate';
  if (merged.level === 'beginner') { delete merged.coachRate; merged.offersCoaching = false; }
  if (merged.level && merged.level !== 'beginner' && merged.coachRate) merged.offersCoaching = true;
  merged.language = draft.language === 'hi' || parsed.language === 'hi' ? 'hi' : 'en';
  return { draft: merged, changed };
}

/** Answer to a yes/no confirmation. */
function classifyReply(raw) {
  const { rom } = prep(raw);
  const yes = /^(?:haan|han|ha|haa|ji|jee|yes|yeah|yep|yup|ok|okay|correct|right|sahi|theek|thik|bilkul|done|confirm|sab sahi|perfect|badhiya)\b/.test(rom) || /\b(?:sahi hai|theek hai|thik hai|that'?s right|is correct|all good|confirm)\b/.test(rom);
  const no = /^(?:nahi|nahin|nhi|no|nope|na|galat|wrong)\b/.test(rom) || /\b(?:galat|wrong|not right|incorrect)\b/.test(rom);
  const skip = /\b(?:skip|chhodo|chodo|chhod do|rehne do|pata nahi|baad mein|later|no idea|koi nahi|none)\b/.test(rom);
  return { yes: yes && !no, no, skip };
}

module.exports = { parseProfile, mergeDraft, missingFields, classifyReply, findCity, findTime, CITY_ALIASES, FIELD_ORDER };
