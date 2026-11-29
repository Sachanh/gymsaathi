/* Sign-in screen. Local mode: username + passcode (+ one-tap demo). Supabase mode: email magic link + Google (when enabled). */
import { h, icon, clear } from './ui.js';
import { api, state } from './state.js';
import { art, tilt } from './art.js';

const BAR = () => { const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 200 80'); s.setAttribute('class', 'bar-art'); s.innerHTML = '<g fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"><path d="M60 14v52M140 14v52M38 26v28M162 26v28M60 40h80"/></g>'; return s; };

const GOOGLE_G = () => { const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 48 48'); s.setAttribute('width', '20'); s.setAttribute('height', '20'); s.innerHTML = '<path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/>'; return s; };

export function renderLogin(root, { onAuthed }) {
  const cfg = state.config;
  const body = h('div');
  const view = h('div', { class: 'login' },
    h('div', { class: 'brand' }, h('i', {}, icon('dumbbell')), 'GymSaathi'),
    tilt(h('div', { class: 'login-hero' },
      art('mic', 'lh-mic float'), art('dumbbell', 'lh-dumbbell float d2'), art('flame', 'lh-flame float d3'),
      h('div', { class: 'wave' }, ...Array.from({ length: 9 }, (_, i) => h('i', { style: `height:${10 + (i * 7) % 24}px` }))),
      h('div', { class: 'say' }, '"Bench press 40 kilo 10 reps"')), 7),
    h('h1', { class: 'hero' }, 'Train Together,', h('b', {}, 'Just Say It')),
    body,
    h('p', { class: 'hint', style: 'text-align:center;margin-top:auto;padding-top:22px' }, 'Hindi, Hinglish or English. Your voice does the typing.'));
  root.replaceChildren(view);
  if (cfg.mode === 'supabase') supabaseForm(body, cfg, onAuthed); else localForm(body, onAuthed);
}

function localForm(body, onAuthed) {
  let mode = 'login';
  const name = h('input', { class: 'input', placeholder: 'Your name', autocomplete: 'name', maxlength: 40 });
  const user = h('input', { class: 'input', placeholder: 'username', autocomplete: 'username', autocapitalize: 'none', maxlength: 24 });
  const pass = h('input', { class: 'input', type: 'password', placeholder: 'passcode (4+ characters)', autocomplete: 'current-password' });
  const err = h('div', { class: 'err', role: 'alert' });
  const submit = h('button', { class: 'btn block', type: 'submit' }, 'Sign in');
  const nameField = h('label', { class: 'field', hidden: true }, h('span', {}, 'Name'), name);
  const tabs = h('div', { class: 'pills', style: 'margin-bottom:10px' });
  const draw = () => {
    tabs.replaceChildren(
      h('button', { class: 'pill' + (mode === 'login' ? ' on' : ''), type: 'button', onclick: () => { mode = 'login'; draw(); } }, 'Sign in'),
      h('button', { class: 'pill' + (mode === 'signup' ? ' on' : ''), type: 'button', onclick: () => { mode = 'signup'; draw(); } }, 'Create account'));
    nameField.hidden = mode === 'login'; submit.textContent = mode === 'login' ? 'Sign in' : 'Create account'; err.textContent = '';
    pass.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  };
  async function go(path, payload) {
    err.textContent = '';
    try { const r = await api(path, { method: 'POST', body: payload || {} }); localStorage.setItem('gs_token', r.token); onAuthed(); }
    catch (e) { err.textContent = e.data.message || 'Could not sign in. Try again.'; }
  }
  const form = h('form', { onsubmit: (e) => { e.preventDefault(); go(mode === 'login' ? '/api/auth/login' : '/api/auth/signup', { username: user.value, passcode: pass.value, name: name.value }); } },
    tabs, nameField, h('label', { class: 'field' }, h('span', {}, 'Username'), user), h('label', { class: 'field' }, h('span', {}, 'Passcode'), pass), err, submit);
  body.append(form, h('div', { class: 'or' }, 'or'),
    h('button', { class: 'btn white block', type: 'button', onclick: () => go('/api/auth/demo') }, icon('bolt'), 'Try the demo account'),
    h('p', { class: 'hint', style: 'text-align:center' }, 'Local mode: accounts live on this server. Nothing leaves it.'));
  draw();
}

function supabaseForm(body, cfg, onAuthed) {
  const email = h('input', { class: 'input', type: 'email', placeholder: 'you@example.com', autocomplete: 'email', required: true });
  const err = h('div', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn block', type: 'submit' }, icon('mail'), 'Email me a magic link');
  const redirectTo = location.origin + location.pathname;
  const sent = (addr) => {
    clear(body).append(h('div', { class: 'notice' }, icon('mail'), h('h3', {}, 'Check your inbox'),
      h('p', { class: 'muted small' }, `We sent a sign-in link to ${addr}. Open it on this device.`),
      h('button', { class: 'btn white sm', type: 'button', onclick: () => { clear(body); supabaseForm(body, cfg, onAuthed); } }, 'Use a different email')));
  };
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; btn.disabled = true;
    const { error } = await state.sb.auth.signInWithOtp({ email: email.value.trim(), options: { emailRedirectTo: redirectTo } });
    btn.disabled = false;
    if (error) err.textContent = /rate/i.test(error.message) ? 'Too many emails right now. Wait a minute and try again.' : error.message;
    else sent(email.value.trim());
  } }, h('label', { class: 'field' }, h('span', {}, 'Email'), email), err, btn);
  if (cfg.providers && cfg.providers.google) {
    body.append(h('button', { class: 'btn google block', type: 'button', style: 'margin-bottom:6px', onclick: () => state.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } }) }, GOOGLE_G(), 'Continue with Google'), h('div', { class: 'or' }, 'or use email'));
  }
  body.append(form);
}
