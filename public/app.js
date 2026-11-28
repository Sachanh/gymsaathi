'use strict';
/* GymSaathi front-end: voice in (Web Speech API) -> backend parsers -> voice out (speechSynthesis). No build step. */
const $ = (id) => document.getElementById(id);
const state = { userId: localStorage.getItem('gs_user') || null, stage: 'collect', draft: {}, lang: 'auto', userLang: 'hi', handsfree: true, listening: false, matches: [], lastMatchSpeech: '', viaVoice: false, busy: false };

// ---------- API ----------
async function api(path, body, method) {
  const res = await fetch(path, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ---------- speech: out ----------
const synth = window.speechSynthesis;
let voices = [];
if (synth) { const load = () => { voices = synth.getVoices(); }; load(); synth.onvoiceschanged = load; }
const pickVoice = (lang) => voices.find((v) => v.lang.replace('_', '-') === lang) || voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2)));

function speak(text, lang) {
  return new Promise((resolve) => {
    if (!synth || !text) return resolve();
    synth.cancel();
    const chunks = text.match(/[^।.?!]+[।.?!]?/g) || [text]; // short chunks avoid Chrome's long-utterance cut-off
    let i = 0;
    const next = () => {
      if (i >= chunks.length) return resolve();
      const u = new SpeechSynthesisUtterance(chunks[i++].trim());
      u.lang = lang; u.rate = 0.98;
      const v = pickVoice(lang); if (v) u.voice = v;
      u.onend = next; u.onerror = () => resolve();
      synth.speak(u);
    };
    next();
  });
}
const ttsLang = (l) => (l === 'en' ? 'en-IN' : 'hi-IN');

// ---------- speech: in ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
function sttLang() {
  if (state.lang === 'hi') return 'hi-IN';
  if (state.lang === 'en') return 'en-IN';
  return state.userLang === 'en' ? 'en-IN' : 'hi-IN';
}
function stopListening() { if (rec) { try { rec.abort(); } catch (e) { /* ignore */ } } state.listening = false; $('mic').classList.remove('listening'); }

function startListening() {
  if (!SR) return setStatus('इस ब्राउज़र में वॉइस सपोर्ट नहीं है — Chrome इस्तेमाल करें या नीचे टाइप करें · Voice not supported, please type.');
  if (state.listening || state.busy) return;
  synth && synth.cancel();
  rec = new SR();
  rec.lang = sttLang(); rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
  let finalText = '', conf = null, interimBubble = null;
  rec.onstart = () => { state.listening = true; $('mic').classList.add('listening'); setStatus(`🎙️ सुन रहा हूँ… (${rec.lang}) · Listening…`, true); };
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) { finalText += r[0].transcript; conf = r[0].confidence; } else interim += r[0].transcript;
    }
    if (interim) { interimBubble = interimBubble || addBubble('me interim', ''); interimBubble.firstChild.textContent = interim; }
  };
  rec.onerror = (e) => {
    const msg = { 'not-allowed': 'माइक की अनुमति नहीं मिली — टाइप करके भेजें · Mic permission denied, type instead.', 'no-speech': 'कुछ सुनाई नहीं दिया। माइक दबाकर फिर बोलिए · I heard nothing, tap the mic and try again.', network: 'वॉइस सर्विस से कनेक्ट नहीं हो पाया — टाइप करें · Speech service unreachable, please type.', 'audio-capture': 'माइक नहीं मिला · No microphone found.' }[e.error];
    if (e.error === 'not-allowed') { state.handsfree = false; $('handsfree').checked = false; }
    if (msg && e.error !== 'aborted') { setStatus(msg); if (e.error !== 'no-speech') addBubble('bot warn', msg); }
    if (interimBubble) interimBubble.remove();
    interimBubble = null; state.noRestart = true;
  };
  rec.onend = () => {
    state.listening = false; $('mic').classList.remove('listening');
    if (interimBubble) interimBubble.remove();
    const heard = finalText.trim();
    if (heard) { state.viaVoice = true; send(heard, typeof conf === 'number' && conf > 0 ? conf : null, true); }
    else if (!state.noRestart) setStatus('माइक बंद — दबाकर फिर बोलिए · Mic off, tap to speak again');
    state.noRestart = false;
  };
  try { rec.start(); } catch (e) { /* already started */ }
}

// ---------- UI helpers ----------
function setStatus(t, live) { const s = $('status'); s.textContent = t; s.classList.toggle('live', !!live); }
function addBubble(cls, text, replayLang) {
  const b = document.createElement('div');
  b.className = 'bubble ' + cls;
  const span = document.createElement('span'); span.textContent = text; b.appendChild(span);
  if (replayLang) { const r = document.createElement('button'); r.className = 'replay'; r.textContent = '🔊'; r.title = 'Replay'; r.onclick = () => speak(text, ttsLang(replayLang)); b.appendChild(r); }
  $('chat').appendChild(b);
  b.scrollIntoView({ block: 'end', behavior: 'smooth' });
  return b;
}
function showView(name) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  if (name === 'log') $('logBadge').hidden = true;
}
const LABEL = {
  level: { beginner: 'नया · Beginner', intermediate: 'Intermediate', experienced: 'अनुभवी · Experienced' },
  goal: { weight_loss: 'वज़न घटाना · Weight loss', muscle_gain: 'मसल गेन · Muscle gain', strength: 'ताकत · Strength', fitness: 'फ़िटनेस · Fitness' },
  kind: { coach: 'पीयर कोच · Peer coach', buddy: 'जिम बडी · Buddy', student: 'सीखने वाले · Student', peer: 'पार्टनर · Partner' },
};
function fmtTime(t) { if (!t) return ''; const h = t.hour % 12 || 12; return `${h}${t.minute ? ':' + String(t.minute).padStart(2, '0') : ''} ${t.hour < 12 ? 'AM' : 'PM'}`; }
function renderProfile(d, confirmed) {
  const card = $('profileCard');
  const tags = [];
  if (d.name) tags.push('👤 ' + d.name);
  if (d.level) tags.push('💪 ' + LABEL.level[d.level]);
  if (d.city) tags.push('📍 ' + (d.area ? d.area + ', ' : '') + d.city);
  if (d.goal) tags.push('🎯 ' + LABEL.goal[d.goal]);
  if (d.time) tags.push('⏰ ' + fmtTime(d.time));
  if (d.coachRate) tags.push('₹ ' + d.coachRate + ' / session (coach)');
  if (d.budget) tags.push('₹ ' + d.budget.amount + ' / ' + d.budget.per);
  card.hidden = !tags.length;
  card.replaceChildren(...tags.map((t) => { const s = document.createElement('span'); s.className = 'tag' + (confirmed ? ' ok' : ''); s.textContent = t; return s; }));
  if (confirmed) { const r = document.createElement('button'); r.className = 'ghost'; r.textContent = '↺ नया प्रोफ़ाइल'; r.onclick = () => { localStorage.removeItem('gs_user'); location.reload(); }; card.appendChild(r); }
}
function renderChips() {
  const sets = {
    collect: ['Main naya hoon, Kanpur mein rehta hoon, weight loss chahiye, shaam ko 7 baje gym jaata hoon, budget 500 rupaye', "I'm experienced, 5 saal se gym, ₹200 per session coach kar sakta hoon, Gurugram, subah 6 baje", 'मैं नया हूँ, दिल्ली में रहता हूँ, वज़न घटाना है, शाम 6 बजे, बजट 600 रुपये'],
    confirm: ['Haan, sahi hai', 'Nahi, city Delhi hai', 'Budget 800 rupaye kar do'],
    main: ['Pehle wale se connect karo', 'Bench press 40 kilo 10 reps', 'Squat 3 sets 12 reps 60 kg', 'Aaj 2 roti dal khaya', 'चालीस किलो बेंच प्रेस दस रेप्स', 'Mera streak dikhao'],
  }[state.stage] || [];
  $('chips').replaceChildren(...sets.map((t) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { state.viaVoice = false; send(t, null, false); }; return b; }));
}
function renderMatches(list) {
  state.matches = list;
  const box = $('matchList');
  if (!list.length) { box.innerHTML = '<p class="empty">अभी कोई मैच नहीं · No matches yet</p>'; return; }
  box.replaceChildren(...list.map((m, i) => {
    const p = m.profile;
    const el = document.createElement('article'); el.className = 'match';
    const av = document.createElement('div'); av.className = 'avatar'; av.textContent = p.name[0];
    const head = document.createElement('div');
    const h = document.createElement('h3'); h.textContent = `${i + 1}. ${p.name}`;
    const badge = document.createElement('span'); badge.className = 'badge ' + m.kind; badge.textContent = LABEL.kind[m.kind]; h.appendChild(badge);
    const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = `${p.area}, ${p.city}${p.years ? ' · ' + p.years + ' yrs' : ''}${p.online ? ' · online ✓' : ''}`;
    head.append(h, meta);
    const tags = document.createElement('div'); tags.className = 'tags';
    const tagText = [`⏰ ${fmtTime(p.time)}`, `🎯 ${LABEL.goal[p.goal]}`, p.coachRate ? `₹${p.coachRate}/session` : p.budget ? `budget ₹${p.budget.amount}/${p.budget.per}` : 'free', p.rating ? `⭐ ${p.rating} (${p.sessions})` : '', ...m.reasonText.slice(0, 3).map((r) => '✓ ' + r)].filter(Boolean);
    tagText.forEach((t) => { const s = document.createElement('span'); s.textContent = t; tags.appendChild(s); });
    const bar = document.createElement('div'); bar.className = 'bar'; bar.innerHTML = `<i style="width:${m.score}%"></i>`;
    const bio = document.createElement('p'); bio.className = 'bio'; bio.textContent = `${p.bio}  (match ${m.score}%)`;
    const btn = document.createElement('button'); btn.className = 'connect'; btn.id = 'conn-' + m.id; btn.textContent = `🤝 ${p.name.split(' ')[0]} से कनेक्ट करें`;
    btn.onclick = async () => { const r = await api('/api/connect', { userId: state.userId, matchId: m.id }); markConnected(m.id); addBubble('bot', r.speech, r.lang); await speak(r.speech, ttsLang(r.lang)); };
    el.append(av, head, tags, bar, bio, btn);
    return el;
  }));
}
function markConnected(id) { const b = $('conn-' + id); if (b) { b.disabled = true; b.textContent = '✓ रिक्वेस्ट भेजी गई · Request sent'; } }
function renderLog(s) {
  if (!s) return;
  $('stats').replaceChildren(...[['🔥', s.streak.current, 'streak'], ['🏋️', s.workoutCount, 'entries'], ['kg', s.volumeKg, 'volume'], ['kcal', s.kcal, `${s.protein}g protein`]].map(([i, v, l]) => {
    const d = document.createElement('div'); d.className = 'stat' + (l === 'streak' ? ' streak' : ''); d.innerHTML = `<b></b><small></small>`; d.firstChild.textContent = `${i} ${v}`; d.lastChild.textContent = l; return d;
  }));
  const entries = [...s.workouts, ...s.meals].sort((a, b) => a.ts.localeCompare(b.ts));
  const box = $('logList');
  if (!entries.length) { box.innerHTML = '<p class="empty">बोलिए: “बेंच प्रेस 40 किलो 10 रेप्स” या “आज 2 रोटी दाल खाया”</p>'; return; }
  box.replaceChildren(...entries.map((e) => {
    const d = document.createElement('div'); d.className = 'entry';
    const left = document.createElement('div');
    const t = document.createElement('div'); t.textContent = (e.type === 'workout' ? '🏋️ ' : e.type === 'water' ? '💧 ' : '🍛 ') + (e.label || e.name);
    if (e.pr) { const pr = document.createElement('span'); pr.className = 'pr'; pr.textContent = 'PR!'; t.appendChild(pr); }
    const sm = document.createElement('small'); sm.textContent = new Date(e.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + (e.volumeKg ? ` · ${e.volumeKg} kg volume` : e.kcal ? ` · ${e.kcal} kcal · ${e.protein}g protein` : '');
    left.append(t, sm);
    const del = document.createElement('button'); del.textContent = '🗑'; del.title = 'Remove';
    del.onclick = async () => { await api(`/api/log/${e.id}?userId=${state.userId}`, null, 'DELETE'); renderLog((await api('/api/log?userId=' + state.userId)).summary); };
    d.append(left, del);
    return d;
  }));
}

// ---------- conversation ----------
async function reply(res) {
  const lang = res.lang || state.userLang;
  if (res.lang) state.userLang = res.lang;
  addBubble('bot' + (['unclear', 'ambiguous'].includes(res.status) ? ' warn' : ''), res.speech, lang);
  await speak(res.speech, ttsLang(lang));
}

async function send(text, conf, spoken) {
  text = (text || '').trim();
  if (!text || state.busy) return;
  state.busy = true; stopListening();
  addBubble('me', text);
  setStatus('⏳ समझ रहा हूँ… · Thinking…');
  try {
    let res;
    if (state.stage === 'main') {
      res = await api('/api/command', { userId: state.userId, text, sttConfidence: conf });
      await handleCommand(res, text, spoken);
    } else {
      res = await api('/api/onboarding', { text, draft: state.draft, stage: state.stage, sttConfidence: conf, lang: state.lang === 'auto' ? undefined : state.lang });
      await handleOnboarding(res, text, spoken);
    }
    state.busy = false;
    const again = state.handsfree && SR && res.expectReply !== false && !(res.status === 'connected');
    if (again || (state.handsfree && SR && state.stage === 'main' && res.intent === 'log')) setTimeout(startListening, 350);
    else setStatus('माइक दबाइए या टाइप कीजिए · Tap the mic or type');
  } catch (e) {
    state.busy = false;
    addBubble('bot warn', 'कुछ गड़बड़ हो गई, फिर कोशिश कीजिए · Something went wrong, please retry.');
    setStatus(String(e.message));
  }
}

async function handleOnboarding(res, text, spoken) {
  state.draft = res.draft || state.draft;
  if (res.lang) state.userLang = res.lang;
  if (res.status === 'confirm') state.stage = 'confirm';
  renderProfile(state.draft, false);
  if (res.status === 'unclear' && spoken) { $('text').value = text; setStatus('✏️ सुधारकर भेजें · Edit the text and press send'); }
  if (res.status === 'saved') {
    state.stage = 'main'; state.userId = res.user.id; localStorage.setItem('gs_user', res.user.id);
    renderProfile(res.user, true); renderChips();
    await reply(res);
    renderMatches(res.matches); state.lastMatchSpeech = res.matchesSpeech; showView('match');
    addBubble('bot', res.matchesSpeech, res.lang);
    await speak(res.matchesSpeech, ttsLang(res.lang));
    return;
  }
  renderChips();
  await reply(res);
}

async function handleCommand(res, text, spoken) {
  if (res.matches) { renderMatches(res.matches); state.lastMatchSpeech = res.speech; showView('match'); }
  if (res.intent === 'connect' && res.status === 'connected') { showView('match'); markConnected(res.target.id); }
  if (res.summary) { renderLog(res.summary); if (res.intent === 'log' && res.status === 'logged') { showView('log'); if (res.nudge) { const n = $('nudge'); n.hidden = false; n.textContent = '💬 ' + res.nudge.text; } } else if (res.intent === 'summary') showView('log'); }
  if (res.status === 'unclear' && spoken) { $('text').value = text; setStatus('✏️ सुधारकर भेजें · Edit the text and press send'); }
  await reply(res);
}

// ---------- init ----------
async function init() {
  document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => showView(b.dataset.view)));
  $('form').onsubmit = (e) => { e.preventDefault(); const v = $('text').value; $('text').value = ''; state.viaVoice = false; send(v, null, false); };
  $('mic').onclick = () => { if (state.listening) stopListening(); else startListening(); };
  $('handsfree').onchange = (e) => (state.handsfree = e.target.checked);
  $('langSel').onchange = async (e) => { state.lang = e.target.value; if (state.userId && state.lang !== 'auto') { const r = await api('/api/language', { userId: state.userId, language: state.lang }); state.userLang = r.language; } else if (state.lang !== 'auto') state.userLang = state.lang; };
  $('speakMatches').onclick = () => state.lastMatchSpeech && speak(state.lastMatchSpeech, ttsLang(state.userLang));
  if (!SR) { $('mic').disabled = true; setStatus('यह ब्राउज़र वॉइस इनपुट सपोर्ट नहीं करता (Chrome/Edge चाहिए) — टाइप करके इस्तेमाल करें · Voice input unavailable, type below.'); }

  const health = await api('/api/health').catch(() => null);
  const chip = $('aiChip');
  if (health && health.llm.enabled) { chip.textContent = `AI: ${health.llm.provider}`; chip.classList.add('on'); }
  else { chip.textContent = 'AI key not set · rules mode'; chip.title = 'Running on the built-in Hinglish parser. Set OPENAI_API_KEY or GROQ_API_KEY for LLM assist.'; }

  if (state.userId) {
    const r = await api('/api/users/' + state.userId);
    if (r.user) {
      state.stage = 'main'; state.userLang = r.lang; renderProfile(r.user, true);
      addBubble('bot', r.speech, r.lang);
      renderMatches((await api('/api/matches?userId=' + state.userId)).matches);
      renderLog((await api('/api/log?userId=' + state.userId)).summary);
      renderChips();
      return;
    }
    localStorage.removeItem('gs_user'); state.userId = null;
  }
  const g = await api('/api/onboarding', { text: '', draft: {} });
  addBubble('bot', g.speech, g.lang);
  renderChips();
}
init();
