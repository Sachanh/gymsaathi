/* Conversation widget used by onboarding (big) and the voice sheet (main). Mic + text, hands-free loop, replies spoken back. */
import { h, icon, LABEL, fmtTime } from './ui.js';
import { api, state } from './state.js';
import { listen, speak, ttsLang, stopSpeaking, voiceSupported } from './voice.js';

const CHIPS = {
  collect: ['Main naya hoon, Kanpur mein rehta hoon, weight loss chahiye, shaam ko 7 baje gym jaata hoon, budget 500 rupaye', "I'm experienced, 5 saal se gym, ₹200 per session coach kar sakta hoon, Gurugram, subah 6 baje", 'मैं नया हूँ, दिल्ली में रहता हूँ, वज़न घटाना है, शाम 6 बजे, बजट 600 रुपये'],
  confirm: ['Haan, sahi hai', 'Nahi, city Delhi hai', 'Budget 800 rupaye kar do'],
  main: ['Bench press 40 kilo 10 reps', 'Squat 3 sets 12 reps 60 kg', 'Aaj 2 roti dal khaya', 'Pehle wale se connect karo', 'चालीस किलो बेंच प्रेस दस रेप्स', 'Mera streak dikhao'],
};

export function createTalk({ mode, big = false, onResult }) {
  const s = { stage: mode === 'main' ? 'main' : 'collect', draft: {}, lang: 'auto', userLang: (state.me && state.me.language) || 'hi', handsfree: true, busy: false, listening: false, session: null };
  const chat = h('div', { class: 'chat', 'aria-live': 'polite' });
  const status = h('div', { class: 'status' });
  const bar = h('div', { class: 'listen-bar' }, h('i'));
  const chips = h('div', { class: 'chip-row' });
  const live = h('div', { class: 'profile-live' });
  const input = h('input', { class: 'input', placeholder: 'Type here or tap the mic', 'aria-label': 'Message', enterkeyhint: 'send', autocomplete: 'off' });
  const mic = h('button', { class: 'mic-hero', type: 'button', 'aria-label': 'Speak' }, big ? h('img', { class: 'mic3d', src: 'img/mic.webp', alt: '' }) : icon('mic'));
  const sendBtn = h('button', { class: 'round-btn', type: 'submit', 'aria-label': 'Send' }, icon('send'));
  const hf = h('input', { type: 'checkbox', checked: true });
  const langSel = h('select', { 'aria-label': 'Voice language' }, h('option', { value: 'auto' }, 'Auto'), h('option', { value: 'hi' }, 'हिन्दी'), h('option', { value: 'en' }, 'English'));
  const form = h('form', { class: 'talk-row' }, big ? null : mic, input, sendBtn);

  const setStatus = (t, on) => { status.textContent = t; bar.classList.toggle('live', !!on); mic.classList.toggle('live', !!on); };
  const curLang = () => (s.lang === 'auto' ? s.userLang : s.lang);

  function bubble(cls, text, replay) {
    const b = h('div', { class: 'bubble ' + cls }, h('span', {}, text));
    if (replay) b.append(h('button', { type: 'button', 'aria-label': 'Replay', onclick: () => speak(text, ttsLang(replay)) }, icon('volume')));
    chat.append(b); chat.scrollTop = chat.scrollHeight;
    return b;
  }
  function renderChips() {
    chips.replaceChildren(...(CHIPS[s.stage] || []).map((t) => h('button', { type: 'button', onclick: () => send(t, null, false) }, t)));
  }
  function renderLive(d) {
    const t = [];
    if (d.name) t.push(d.name);
    if (d.level) t.push(LABEL.level[d.level]);
    if (d.city) t.push((d.area ? d.area + ', ' : '') + d.city);
    if (d.goal) t.push(LABEL.goal[d.goal]);
    if (d.time) t.push(fmtTime(d.time));
    if (d.coachRate) t.push('₹' + d.coachRate + ' per session');
    if (d.budget) t.push('₹' + d.budget.amount + ' per ' + d.budget.per);
    live.replaceChildren(...t.map((x) => h('span', { class: 'tag soft' }, x)));
  }

  function startListening() {
    if (s.listening || s.busy) return;
    if (!voiceSupported) return setStatus('Voice needs Chrome or Edge. Type below instead.');
    s.session = listen(curLang(), {
      onStart: () => { s.listening = true; setStatus('Listening... सुन रहा हूँ', true); },
      onInterim: (t) => { s.interim = s.interim || bubble('me interim', ''); s.interim.firstChild.textContent = t; },
      onFinal: (t, conf) => { s.heard = { t, conf }; },
      onError: (msg, code) => { if (code === 'not-allowed') { s.handsfree = false; hf.checked = false; } setStatus(msg); if (code !== 'no-speech') bubble('bot warn', msg); s.noRestart = true; },
      onEnd: () => {
        s.listening = false; bar.classList.remove('live'); mic.classList.remove('live');
        if (s.interim) { s.interim.remove(); s.interim = null; }
        const heard = s.heard; s.heard = null;
        if (heard) send(heard.t, heard.conf, true);
        else if (!s.noRestart) setStatus('Mic off. Tap to speak again.');
        s.noRestart = false;
      },
    });
  }
  function stopListening() { if (s.session) s.session.stop(); s.listening = false; bar.classList.remove('live'); mic.classList.remove('live'); }

  async function reply(res) {
    const lang = res.lang || s.userLang; if (res.lang) s.userLang = res.lang;
    bubble('bot' + (['unclear', 'ambiguous'].includes(res.status) ? ' warn' : ''), res.speech, lang);
    await speak(res.speech, ttsLang(lang));
  }

  async function send(text, conf, spoken) {
    text = (text || '').trim();
    if (!text || s.busy) return;
    s.busy = true; stopListening();
    bubble('me', text); setStatus('Thinking... समझ रहा हूँ');
    let res;
    try {
      if (mode === 'main') {
        res = await api('/api/command', { body: { text, sttConfidence: conf } });
        if (res.status === 'unclear' && spoken) input.value = text;
        onResult && onResult({ type: 'command', res });
        await reply(res);
      } else {
        res = await api('/api/onboarding', { body: { text, draft: s.draft, stage: s.stage, sttConfidence: conf, lang: s.lang === 'auto' ? undefined : s.lang } });
        s.draft = res.draft || s.draft; if (res.lang) s.userLang = res.lang;
        if (res.status === 'confirm') s.stage = 'confirm';
        renderLive(s.draft);
        if (res.status === 'unclear' && spoken) input.value = text;
        if (res.status === 'saved') { s.stage = 'main'; await reply(res); onResult && onResult({ type: 'saved', res }); s.busy = false; return; }
        renderChips(); await reply(res);
      }
    } catch (e) {
      if (e.status !== 401) bubble('bot warn', 'Something went wrong, please retry. कुछ गड़बड़ हो गई।');
      s.busy = false; setStatus(''); return;
    }
    s.busy = false;
    const again = s.handsfree && voiceSupported && res.expectReply !== false && res.status !== 'connected';
    if (again || (s.handsfree && voiceSupported && mode === 'main' && res.intent === 'log')) setTimeout(startListening, 350);
    else setStatus('Tap the mic or type');
  }

  form.onsubmit = (e) => { e.preventDefault(); const v = input.value; input.value = ''; send(v, null, false); };
  mic.onclick = () => { if (s.listening) stopListening(); else startListening(); };
  hf.onchange = () => { s.handsfree = hf.checked; };
  langSel.onchange = async () => {
    s.lang = langSel.value;
    if (s.lang !== 'auto') { s.userLang = s.lang; if (mode === 'main') { try { await api('/api/language', { body: { language: s.lang } }); } catch { /* ignore */ } } }
  };

  const el = h('div', { class: 'talk' + (big ? ' big' : '') },
    big ? h('div', { class: 'big-mic' }, mic) : null,
    big ? live : null, chat, status, bar, chips, form,
    h('div', { class: 'talk-opts' }, h('label', {}, hf, 'Hands-free'), h('label', {}, 'Voice ', langSel)));

  renderChips();
  if (!voiceSupported) { mic.disabled = true; setStatus('Voice input needs Chrome or Edge. Type below instead.'); }

  return {
    el,
    start: startListening,
    stop: () => { stopListening(); stopSpeaking(); },
    async greet() { try { const g = await api('/api/onboarding', { body: { text: '', draft: {} } }); bubble('bot', g.speech, g.lang); } catch { /* ignore */ } },
    say(text, lang) { bubble('bot', text, lang); },
  };
}
