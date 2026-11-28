'use strict';
/**
 * Text utilities shared by every parser:
 *  - romanize(): Devanagari -> Latin (so one set of Hinglish rules handles both scripts)
 *  - canon()/skel(): spelling-insensitive forms for fuzzy lookups ("chaalis" == "chalis")
 *  - numberize(): Hindi / Hinglish / English number words -> digits ("chaalis kilo" -> "40 kilo")
 */

const CONS = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'f', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh',
  ष: 'sh', स: 's', ह: 'h', ळ: 'l',
};
const NUKTA = { j: 'z', d: 'r', dh: 'rh', k: 'q', kh: 'kh', g: 'g', f: 'f' };
const IND_VOWEL = { अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o' };
const MATRA = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॅ': 'e', 'ॉ': 'o' };
const DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

function flushRun(run) {
  let s = '';
  run.forEach((u, i) => {
    let vowel = u.v;
    if (vowel === null && !u.vir) {
      const last = i === run.length - 1;
      const nextHasVowel = i + 1 < run.length && run[i + 1].v !== null;
      // Hindi schwa deletion: word-final and medial (kitana -> kitna, rahata -> rahta)
      vowel = (last && run.length > 1 && !u.nas) || (i > 0 && !last && nextHasVowel) ? '' : 'a';
    }
    s += u.c + (u.vir ? '' : vowel) + (u.nas ? 'n' : '');
  });
  return s;
}

function romanizeDevanagari(input) {
  const text = input.normalize('NFC');
  let out = '';
  let run = [];
  const flush = () => { out += flushRun(run); run = []; };
  for (const ch of text) {
    const last = run[run.length - 1];
    if (CONS[ch]) run.push({ c: CONS[ch], v: null, vir: false, nas: false });
    else if (ch === '़') { if (last && NUKTA[last.c]) last.c = NUKTA[last.c]; }
    else if (MATRA[ch]) { if (last) last.v = MATRA[ch]; }
    else if (ch === '्') { if (last) last.vir = true; }
    else if (ch === 'ं' || ch === 'ँ') { if (last) last.nas = true; }
    else if (ch === 'ः') { /* visarga: ignore */ }
    else if (IND_VOWEL[ch]) run.push({ c: '', v: IND_VOWEL[ch], vir: false, nas: false });
    else if (DIGITS[ch]) { flush(); out += DIGITS[ch]; }
    else if (ch === '।') { flush(); out += '. '; }
    else { flush(); out += ch; }
  }
  flush();
  return out;
}

const hasDevanagari = (s) => /[\u0900-\u097F]/.test(s);

/** Lower-case Latin text with Devanagari transliterated and punctuation normalised. */
function roman(input) {
  let t = romanizeDevanagari(String(input || '')).toLowerCase();
  t = t.replace(/₹/g, ' rs ').replace(/[-_/]/g, ' ').replace(/[“”"()!?;]/g, ' ');
  t = t.replace(/(\d),(?=\d{3}\b)/g, '$1'); // 1,000 -> 1000
  t = t.replace(/,/g, ' , ');
  t = t.replace(/(\d)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2');
  t = t.replace(/(\d)\s*[x×*]\s*(\d)/g, '$1 x $2');
  return t.replace(/\s+/g, ' ').trim();
}

/** Spelling-insensitive form: aa->a, ee->i, oo->u, w->v, double letters collapsed. */
function canon(word) {
  return String(word).toLowerCase()
    .replace(/ph/g, 'f').replace(/w/g, 'v').replace(/chh/g, 'ch')
    .replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u')
    .replace(/(.)\1+/g, '$1').replace(/([aeiou])h$/, '$1');
}

/** Consonant skeleton ("kaanpur" -> "knpr"). Used for city names and ordinals. */
function skel(word) {
  const w = String(word).toLowerCase().replace(/c(?!h)/g, 'k').replace(/q/g, 'k').replace(/w/g, 'v').replace(/ph/g, 'f');
  return w.replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
}

function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

// ---------- number words ----------
const NUM = new Map();
const addNums = (value, words, en = false) => words.split('|').forEach((w) => NUM.set(canon(w), { kind: 'unit', value, en }));
const hindi = {
  0: 'zero|shunya', 1: 'ek', 2: 'do', 3: 'teen', 4: 'char|chaar', 5: 'paanch|panch', 6: 'chhe|chhah|chah|che|chhai', 7: 'saat|sat',
  8: 'aath|ath', 9: 'nau', 10: 'das', 11: 'gyarah|gyaarah|igyarah', 12: 'barah|baarah', 13: 'terah|tehrah', 14: 'chaudah|chaudha',
  15: 'pandrah|pandra', 16: 'solah|sola', 17: 'satrah|satra', 18: 'atharah|athara|atharah', 19: 'unnis|unnees|unis',
  20: 'bees', 21: 'ikkis|ekkis', 22: 'baais|bais', 23: 'teis|teyis', 24: 'chaubis|chaubees', 25: 'pachchis|pachis|pachchees|pacchis',
  26: 'chhabbis|chhabis', 27: 'sattais|sattaees', 28: 'atthais|athais', 29: 'untis|untees', 30: 'tees|tis',
  31: 'ikattis|iktis', 32: 'battis|battees', 33: 'taintis|tentis', 34: 'chauntis|chauntees', 35: 'paintis|paintees',
  36: 'chhattis|chhatis', 37: 'saintis|saintees', 38: 'adtis|artis|adtees', 39: 'untalis|untalees', 40: 'chalis|chaalis|chaaliis',
  41: 'iktalis|ektalis', 42: 'bayalis|beyalis', 43: 'taintalis|tentalis', 44: 'chauvalis|chaualis|chavalis', 45: 'paintalis|paintaalis|pentalis',
  46: 'chhiyalis|chiyalis', 47: 'saintalis|saintaalis', 48: 'adtalis|artalis|adtaalis', 49: 'unchas|unas|unachas', 50: 'pachas|pachaas',
  51: 'ikyavan|ikavan', 52: 'bavan|baavan', 53: 'tirpan|tirpann', 54: 'chauvan|chauvann', 55: 'pachpan|pachpann',
  56: 'chhappan|chhapan', 57: 'sattavan|sattavann', 58: 'atthavan|athavan', 59: 'unsath|unsaath', 60: 'saath|sath|saadh',
  61: 'iksath|eksath', 62: 'baasath|basath', 63: 'tirsath|tirasath', 64: 'chaunsath|chausath', 65: 'painsath|painsaath',
  66: 'chhiyasath|chhiyasaath', 67: 'adsath|adsaath', 68: 'adsath|artsath', 69: 'unhattar|unhatar', 70: 'sattar|satar',
  71: 'ikhattar|ekhattar', 72: 'bahattar|bahatar', 73: 'tihattar', 74: 'chauhattar', 75: 'pachattar|pachhattar',
  76: 'chhihattar', 77: 'sattahattar', 78: 'athahattar|atthahattar', 79: 'unnasi|unasi', 80: 'assi|asi',
  81: 'ikyasi', 82: 'bayasi', 83: 'tirasi|tiraasi', 84: 'chaurasi', 85: 'pachasi|pachaasi', 86: 'chhiyasi',
  87: 'sattasi', 88: 'atthasi|athasi', 89: 'navasi|nawasi', 90: 'nabbe|nabbay', 91: 'ikyanve|ekyanve', 92: 'baanve|banve',
  93: 'tiranve', 94: 'chauranve', 95: 'pachanve|pachaanve', 96: 'chhiyanve', 97: 'sattanve', 98: 'atthanve|athanve', 99: 'ninyanve|ninanve|navanve',
};
Object.entries(hindi).forEach(([v, w]) => addNums(Number(v), w));
const english = {
  1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'eleven',
  12: 'twelve', 13: 'thirteen', 14: 'fourteen', 15: 'fifteen', 16: 'sixteen', 17: 'seventeen', 18: 'eighteen', 19: 'nineteen',
  20: 'twenty', 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety',
};
Object.entries(english).forEach(([v, w]) => addNums(Number(v), w, true));
const addSpecial = (words, spec) => words.split('|').forEach((w) => NUM.set(canon(w), spec));
addSpecial('sau|hundred|sao', { kind: 'mult', value: 100 });
addSpecial('hazaar|hazar|hajar|thousand', { kind: 'mult', value: 1000 });
addSpecial('dedh|derh|dedha', { kind: 'unit', value: 1.5, en: false });
addSpecial('dhai|dhaai|adhai', { kind: 'unit', value: 2.5, en: false });
addSpecial('saadhe|sadhe|sade|saade', { kind: 'half' });

/** Convert number words to digits inside already-romanized text. */
function numberize(text) {
  const toks = text.split(/\s+/).filter(Boolean);
  const out = [];
  const lookup = (t) => (t === undefined || /\d/.test(t) ? undefined : NUM.get(canon(t)));
  let i = 0;
  while (i < toks.length) {
    const first = lookup(toks[i]);
    if (!first || first.kind === 'half' && !lookup(toks[i + 1])) { out.push(toks[i]); i += 1; continue; }
    let total = 0, cur = 0, half = false, any = false, j = i;
    while (j < toks.length) {
      let w = lookup(toks[j]);
      if (toks[j] === 'and' && any && lookup(toks[j + 1])) { j += 1; continue; }
      if (!w) break;
      if (w.kind === 'half') { half = true; j += 1; continue; }
      if (w.kind === 'unit') {
        const canAdd = cur % 100 === 0 || (w.en && cur % 10 === 0 && cur % 100 >= 20 && w.value < 10);
        if (any && !canAdd) break;
        cur += w.value + (half ? 0.5 : 0); half = false;
      } else if (w.value === 100) {
        if (cur >= 100 && cur % 100 === 0 && any) break;
        cur = (cur || 1) * 100;
      } else { total += (cur || 1) * w.value; cur = 0; }
      any = true; j += 1;
    }
    if (!any) { out.push(toks[i]); i += 1; continue; }
    out.push(String(total + cur));
    i = j;
  }
  return out.join(' ');
}

/** Full normalisation pipeline used by all parsers. */
function prep(input) {
  const rom = roman(input);
  return { orig: String(input || ''), rom, text: numberize(rom), devanagari: hasDevanagari(String(input || '')) };
}

module.exports = { romanize: romanizeDevanagari, roman, canon, skel, editDistance, numberize, prep, hasDevanagari };
