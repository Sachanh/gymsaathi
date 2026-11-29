'use strict';
/**
 * All user-facing sentences, in Hindi (Devanagari, so hi-IN TTS pronounces it properly) and English.
 * Every message is a function so that numbers, names and grammar can be filled in.
 */
const GOAL = {
  weight_loss: { hi: 'वज़न घटाना', en: 'weight loss' },
  muscle_gain: { hi: 'मसल बनाना', en: 'muscle gain' },
  strength: { hi: 'ताकत बढ़ाना', en: 'strength' },
  fitness: { hi: 'फ़िटनेस', en: 'general fitness' },
};
const LEVEL = {
  beginner: { hi: 'जिम में नए हैं', en: 'a beginner' },
  intermediate: { hi: 'कुछ अनुभव वाले हैं', en: 'intermediate' },
  experienced: { hi: 'अनुभवी हैं', en: 'experienced' },
};
const KIND = {
  coach: { hi: 'पीयर कोच', en: 'peer coach' },
  buddy: { hi: 'जिम बडी', en: 'gym buddy' },
  student: { hi: 'सीखने वाले', en: 'student' },
  peer: { hi: 'ट्रेनिंग पार्टनर', en: 'training partner' },
};
const REASON = {
  same_area: { hi: 'आपके ही इलाके में', en: 'same area' },
  same_city: { hi: 'आपके शहर में', en: 'same city' },
  online: { hi: 'ऑनलाइन कोचिंग', en: 'online coaching' },
  same_time: { hi: 'वही समय', en: 'same time slot' },
  close_time: { hi: 'मिलता-जुलता समय', en: 'similar time' },
  same_goal: { hi: 'वही लक्ष्य', en: 'same goal' },
  related_goal: { hi: 'मिलता-जुलता लक्ष्य', en: 'related goal' },
  in_budget: { hi: 'बजट में', en: 'within budget' },
  above_budget: { hi: 'थोड़ा बजट से ऊपर', en: 'slightly above budget' },
  free: { hi: 'फ्री', en: 'free' },
  top_rated: { hi: 'टॉप रेटेड', en: 'top rated' },
};

const period = (h) => (h < 5 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 21 ? 'शाम' : 'रात');
function timeText(t, lang) {
  if (!t) return '';
  const h12 = t.hour % 12 === 0 ? 12 : t.hour % 12;
  const mm = t.minute ? `:${String(t.minute).padStart(2, '0')}` : '';
  if (lang === 'hi') return `${period(t.hour)} ${h12}${mm} बजे`;
  return `${h12}${mm} ${t.hour < 12 ? 'AM' : 'PM'}`;
}
function moneyText(d, lang) {
  if (d.coachRate) return lang === 'hi' ? `कोचिंग रेट ₹${d.coachRate} प्रति सेशन` : `coaching rate ₹${d.coachRate} per session`;
  if (d.budget) {
    const per = d.budget.per === 'session' ? { hi: 'प्रति सेशन', en: 'per session' } : { hi: 'प्रति माह', en: 'per month' };
    return lang === 'hi' ? `बजट ₹${d.budget.amount} ${per.hi}` : `budget ₹${d.budget.amount} ${per.en}`;
  }
  return '';
}
const place = (d) => (d.area ? `${d.area}, ${d.city}` : d.city);

const ASK = {
  level: { hi: 'आप जिम में नए हैं या अनुभवी? बताइए, जैसे "मैं नया हूँ" या "मुझे 5 साल हो गए"।', en: 'Are you new to the gym or experienced? For example "I\'m new" or "5 years of training".' },
  city: { hi: 'आप किस शहर या इलाके में रहते हैं?', en: 'Which city or area do you live in?' },
  goal: { hi: 'आपका लक्ष्य क्या है? वज़न घटाना, मसल बनाना, ताकत या फ़िटनेस?', en: 'What is your goal: weight loss, muscle gain, strength or fitness?' },
  time: { hi: 'आप जिम किस समय जाते हैं? जैसे "शाम 7 बजे"।', en: 'What time do you usually go to the gym? For example "7 PM".' },
  money_beginner: { hi: 'कोचिंग के लिए आपका बजट कितना है? जैसे "500 रुपये महीना"।', en: 'What is your budget for coaching? For example "₹500 per month".' },
  money_coach: { hi: 'आप प्रति सेशन कितने रुपये लेंगे? जैसे "200 रुपये प्रति सेशन"।', en: 'How much would you charge per session? For example "₹200 per session".' },
};

const M = {
  greeting: () => ({
    hi: 'नमस्ते! मैं जिमसाथी हूँ। बोलकर बताइए: आप नए हैं या अनुभवी, किस शहर में रहते हैं, लक्ष्य क्या है, जिम का समय और बजट। जैसे: "मैं नया हूँ, कानपुर में रहता हूँ, वज़न घटाना है, शाम 7 बजे, बजट 500 रुपये"।',
    en: 'Namaste! I am GymSaathi. Tell me by voice: are you new or experienced, your city, goal, gym time and budget. For example: "I am new, I live in Kanpur, I want weight loss, 7 PM, budget 500 rupees".',
  }),
  welcomeBack: (u) => ({ hi: `वापसी पर स्वागत है ${u.name || ''}! बोलिए "मैच दिखाओ", या अपनी वर्कआउट बताइए, जैसे "बेंच प्रेस 40 किलो 10 रेप्स"।`, en: `Welcome back ${u.name || ''}! Say "show matches" or log a set, like "bench press 40 kilos 10 reps".` }),
  unclear: () => ({ hi: 'मुझे ठीक से समझ नहीं आया। कृपया दोबारा बोलिए, या नीचे टाइप कर दीजिए।', en: 'Sorry, I did not catch that. Please say it again, or type it below.' }),
  lowConfidence: (heard) => ({ hi: `आवाज़ साफ़ नहीं थी। मैंने सुना: "${heard}"। कृपया दोबारा बोलिए या टाइप करके सही कर दीजिए।`, en: `The audio was unclear. I heard: "${heard}". Please repeat it or fix it by typing.` }),
  ask: (field, level) => {
    const key = field === 'money' ? (level === 'beginner' ? 'money_beginner' : level ? 'money_coach' : 'money_beginner') : field;
    return ASK[key];
  },
  gotIt: (ack) => ({ hi: `ठीक है, ${ack}।`, en: `Got it, ${ack}.` }),
  readback: (d) => {
    const parts = (lang) => {
      const bits = [`${LEVEL[d.level][lang]}`, lang === 'hi' ? `${place(d)} में रहते हैं` : `living in ${place(d)}`];
      if (d.goal) bits.push(lang === 'hi' ? `लक्ष्य ${GOAL[d.goal].hi}` : `goal: ${GOAL[d.goal].en}`);
      if (d.time) bits.push(lang === 'hi' ? `जिम का समय ${timeText(d.time, 'hi')}` : `gym time ${timeText(d.time, 'en')}`);
      const money = moneyText(d, lang);
      if (money) bits.push(money);
      return bits.join(', ');
    };
    return {
      hi: `मैंने समझा: ${d.name ? d.name + ', ' : ''}आप ${parts('hi')}। क्या यह सही है? "हाँ" बोलिए, या जो बदलना है वह बताइए।`,
      en: `Here is what I understood: ${d.name ? d.name + ', ' : ''}you are ${parts('en')}. Is that correct? Say "yes", or tell me what to change.`,
    };
  },
  loginRequired: () => ({ hi: 'प्रोफ़ाइल सेव करने के लिए पहले लॉग इन कीजिए।', en: 'Please sign in first to save your profile.' }),
  corrected: () => ({ hi: 'ठीक कर दिया।', en: 'Updated.' }),
  askWrong: () => ({ hi: 'ठीक है, क्या गलत है? जैसे "शहर दिल्ली है" या "बजट 800 रुपये"।', en: 'Okay, what should I change? For example "city is Delhi" or "budget 800 rupees".' }),
  saved: (d) => ({ hi: `प्रोफ़ाइल सेव हो गई${d.name ? ', ' + d.name : ''}! अब आपके लिए सबसे अच्छे मैच ढूँढे जा रहे हैं।`, en: `Profile saved${d.name ? ', ' + d.name : ''}! Finding your best matches now.` }),
  noMatches: () => ({ hi: 'अभी आपके इलाके में कोई मैच नहीं मिला। अपने दोस्तों को जिमसाथी पर बुलाइए, साथ ट्रेन करना ज़्यादा मज़ेदार है।', en: 'No matches nearby yet. Invite your gym friends to GymSaathi, training together is more fun.' }),
  matchesIntro: (n, kindWord) => ({ hi: `आपके लिए टॉप ${n} मैच ये हैं।`, en: `Here are your top ${n} matches.` }),
  matchLine: (i, m, lang) => {
    const p = m.profile;
    const kind = KIND[m.kind][lang];
    const price = m.kind === 'coach' && p.coachRate ? (lang === 'hi' ? `₹${p.coachRate} प्रति सेशन` : `₹${p.coachRate} per session`) : m.kind === 'student' && p.budget ? (lang === 'hi' ? `बजट ₹${p.budget.amount} ${p.budget.per === 'month' ? 'प्रति माह' : 'प्रति सेशन'}` : `budget ₹${p.budget.amount} per ${p.budget.per}`) : lang === 'hi' ? 'फ्री' : 'free';
    const why = m.reasons.filter((r) => REASON[r]).slice(0, 3).map((r) => REASON[r][lang]).join(', ');
    return lang === 'hi'
      ? `${i}. ${p.name}, ${p.area}, ${p.city}। ${kind}, ${price}, ${timeText(p.time, 'hi')}। ${why}।`
      : `${i}. ${p.name} from ${p.area}, ${p.city}. ${kind}, ${price}, ${timeText(p.time, 'en')}. ${why}.`;
  },
  connectPrompt: () => ({ hi: 'जुड़ने के लिए बोलिए: "पहले वाले से कनेक्ट करो"।', en: 'To connect, say "connect me to the first one".' }),
  connected: (p, dup) => ({
    hi: dup ? `${p.name} को पहले ही रिक्वेस्ट भेजी जा चुकी है।` : `${p.name} को कनेक्शन रिक्वेस्ट भेज दी गई है। वे जल्द ही जवाब देंगे। आपका पहला मैसेज: "नमस्ते ${p.name.split(' ')[0]}, मैं जिमसाथी से हूँ, क्या हम साथ ट्रेन कर सकते हैं?"`,
    en: dup ? `A request to ${p.name} was already sent.` : `Connection request sent to ${p.name}. They will reply soon. Your intro message: "Hi ${p.name.split(' ')[0]}, I found you on GymSaathi, shall we train together?"`,
  }),
  whichOne: () => ({ hi: 'किससे कनेक्ट करूँ? "पहले वाले" या "दूसरे वाले" बोलिए।', en: 'Whom should I connect you with? Say "the first one" or "the second one".' }),
  needMatchesFirst: () => ({ hi: 'पहले मैच देख लीजिए। बोलिए "मैच दिखाओ"।', en: 'Let me show matches first. Say "show matches".' }),
  needDetail: (name) => ({ hi: `${name} सुना, लेकिन कितने रेप्स या कितना वज़न? दोबारा बोलिए, जैसे "${name} 40 किलो 10 रेप्स"।`, en: `I heard ${name}, but how many reps or what weight? Say it again, like "${name} 40 kilos 10 reps".` }),
  confirmLog: (desc) => ({ hi: `मैंने सुना: ${desc}। क्या यह सही है? "हाँ" या "नहीं" बोलिए।`, en: `I heard: ${desc}. Is that right? Say "yes" or "no".` }),
  discarded: () => ({ hi: 'ठीक है, लॉग नहीं किया। कृपया दोबारा बोलिए।', en: 'Okay, not logged. Please say it again.' }),
  nothingPending: () => ({ hi: 'अभी कुछ पुष्टि के लिए नहीं है। अपनी वर्कआउट बताइए।', en: 'Nothing waiting for confirmation. Tell me your workout.' }),
  logged: (descs, s) => ({
    hi: `लॉग हो गया: ${descs.join('; ')}। आज ${s.workoutCount} वर्कआउट एंट्री, स्ट्रीक ${s.streak.current} दिन।`,
    en: `Logged: ${descs.join('; ')}. Today: ${s.workoutCount} workout entries, streak ${s.streak.current} days.`,
  }),
  loggedMeal: (desc, s) => ({ hi: `खाना लॉग हो गया: ${desc}। आज अब तक ${s.kcal} कैलोरी और ${s.protein} ग्राम प्रोटीन।`, en: `Meal logged: ${desc}. So far today ${s.kcal} kcal and ${s.protein} g protein.` }),
  summary: (s) => ({
    hi: `आज: ${s.workoutCount} वर्कआउट एंट्री, कुल वॉल्यूम ${s.volumeKg} किलो, ${s.kcal} कैलोरी, ${s.protein} ग्राम प्रोटीन। स्ट्रीक ${s.streak.current} दिन, सबसे लंबी ${s.streak.best} दिन।`,
    en: `Today: ${s.workoutCount} workout entries, total volume ${s.volumeKg} kg, ${s.kcal} kcal, ${s.protein} g protein. Streak ${s.streak.current} days, best ${s.streak.best}.`,
  }),
  undone: (desc) => ({ hi: `आखिरी एंट्री हटा दी: ${desc}।`, en: `Removed the last entry: ${desc}.` }),
  nothingToUndo: () => ({ hi: 'हटाने के लिए कोई एंट्री नहीं है।', en: 'There is nothing to remove.' }),
  unknownCommand: () => ({ hi: 'यह समझ नहीं आया। आप कह सकते हैं: "मैच दिखाओ", "पहले वाले से कनेक्ट करो", "बेंच प्रेस 40 किलो 10 रेप्स", "आज 2 रोटी दाल खाया", या "मेरी स्ट्रीक"।', en: 'I did not understand. Try: "show matches", "connect to the first one", "bench press 40 kilos 10 reps", "ate 2 rotis and dal", or "my streak".' }),
};

const NUDGES = {
  pr: { hi: ['नया पर्सनल रिकॉर्ड! आप सच में आगे बढ़ रहे हैं।', 'PR टूट गया! यही है असली मेहनत।'], en: ['New personal record! You are really progressing.', 'PR smashed! That is real work.'] },
  first: { hi: ['पहला कदम सबसे मुश्किल होता है, और आपने उठा लिया। कल भी आइए!'], en: ['The first step is the hardest and you took it. Come back tomorrow!'] },
  streak3: { hi: ['तीन दिन की स्ट्रीक! आदत बन रही है।'], en: ['A three-day streak! A habit is forming.'] },
  streak7: { hi: ['पूरे हफ़्ते की स्ट्रीक! अपने कोच को बताइए।'], en: ['A full week streak! Tell your coach.'] },
  generic: { hi: ['बढ़िया! हर सेट मायने रखता है।', 'शाबाश! आज का काम पूरा, कल फिर मिलते हैं।', 'लगे रहिए, नतीजे ज़रूर आएँगे।'], en: ['Nice work! Every set counts.', 'Well done! See you tomorrow.', 'Keep going, results will come.'] },
  protein: { hi: ['प्रोटीन थोड़ा कम है, दाल, पनीर या अंडा जोड़िए।'], en: ['Protein looks low, add dal, paneer or eggs.'] },
  meal: { hi: ['सही खाना भी ट्रेनिंग जितना ज़रूरी है।'], en: ['Good food matters as much as training.'] },
};

const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];

/** Resolve a message object ({hi,en}) into text for `lang`. */
const say = (msg, lang) => msg[lang === 'en' ? 'en' : 'hi'];

module.exports = { M, GOAL, LEVEL, KIND, REASON, NUDGES, say, pick, timeText, moneyText, place };
