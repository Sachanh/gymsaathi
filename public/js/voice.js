/* Web Speech API wrappers: speech in (STT) and speech out (TTS). */
const synth = window.speechSynthesis;
let voices = [];
if (synth) { const load = () => { voices = synth.getVoices(); }; load(); synth.onvoiceschanged = load; }
const pickVoice = (lang) => voices.find((v) => v.lang.replace('_', '-') === lang) || voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2)));
export const ttsLang = (l) => (l === 'en' ? 'en-IN' : 'hi-IN');
export const sttLang = (l) => (l === 'en' ? 'en-IN' : 'hi-IN');

export function speak(text, lang) {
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
export const stopSpeaking = () => synth && synth.cancel();

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const voiceSupported = !!SR;

const ERR = {
  'not-allowed': 'Mic permission denied. Type instead. माइक की अनुमति नहीं मिली।',
  'no-speech': 'Heard nothing. Tap the mic and try again. कुछ सुनाई नहीं दिया।',
  network: 'Speech service unreachable. Please type. वॉइस सर्विस नहीं मिली।',
  'audio-capture': 'No microphone found. माइक नहीं मिला।',
};

/** One-shot listen. Returns {stop}. Callbacks: onStart, onInterim(text), onFinal(text, confidence), onError(msg, code), onEnd(). */
export function listen(lang, cb) {
  if (!SR) { cb.onError && cb.onError('Voice input needs Chrome or Edge. Please type instead.', 'unsupported'); cb.onEnd && cb.onEnd(); return { stop() {} }; }
  stopSpeaking();
  const rec = new SR();
  rec.lang = sttLang(lang); rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
  let finalText = '', conf = null, errored = false;
  rec.onstart = () => cb.onStart && cb.onStart(rec.lang);
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) { finalText += r[0].transcript; conf = r[0].confidence; } else interim += r[0].transcript;
    }
    if (interim && cb.onInterim) cb.onInterim(interim);
  };
  rec.onerror = (e) => { if (e.error === 'aborted') return; errored = true; cb.onError && cb.onError(ERR[e.error] || 'Mic error: ' + e.error, e.error); };
  rec.onend = () => {
    const heard = finalText.trim();
    if (heard && cb.onFinal) cb.onFinal(heard, typeof conf === 'number' && conf > 0 ? conf : null);
    cb.onEnd && cb.onEnd({ heard: !!heard, errored });
  };
  try { rec.start(); } catch { /* already started */ }
  return { stop() { try { rec.abort(); } catch { /* ignore */ } } };
}

/** Dictate into an input/textarea (appends). Returns a toggle function. */
export function dictate(input, lang, onState) {
  let h = null;
  return () => {
    if (h) { h.stop(); h = null; onState(false); return; }
    h = listen(lang(), {
      onStart: () => onState(true),
      onInterim: (t) => { input.placeholder = t; },
      onFinal: (t) => { input.value = (input.value ? input.value + ' ' : '') + t; input.dispatchEvent(new Event('input')); },
      onError: (m) => { input.placeholder = m; },
      onEnd: () => { h = null; onState(false); },
    });
  };
}
