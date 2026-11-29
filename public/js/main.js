/* GymSaathi front-end entry: boot, routing between login / onboarding / app shell, voice sheet. */
import { h, icon, avatar, LABEL, toast, openSheet, sheetHead, clear } from './ui.js';
import { api, state, loadConfig, signOut } from './state.js';
import { createTalk } from './talk.js';
import { renderLogin } from './login.js';
import { renderFeed, openComposer } from './feed.js';
import { renderMatch } from './match.js';
import { renderLog, openSession } from './log.js';
import { renderProfile, openPublicProfile, openEditProfile } from './profile.js';

const app = document.getElementById('app');
const TABS = [['feed', 'Feed', 'home'], ['match', 'Match', 'users'], ['log', 'Log', 'dumbbell'], ['profile', 'Profile', 'user']];
let uid = null, view = null, sessionUi = null;

async function route() {
  let me;
  try { me = await api('/api/me'); } catch { me = { authed: false }; }
  if (!me.authed) { uid = null; state.me = null; document.querySelectorAll('.sheet,.scrim,.menu').forEach((n) => n.remove()); return renderLogin(app, { onAuthed: route }); }
  uid = me.user ? me.user.id : null; state.suggest = me.suggest; state.stats = me.stats;
  state.me = me.user || { name: me.suggest && me.suggest.name };
  if (!me.profileComplete) return renderOnboarding();
  renderShell();
}

async function refreshMe() {
  const me = await api('/api/me'); state.me = me.user; state.stats = me.stats;
  renderShell();
}

/* ---------- onboarding ---------- */
function renderOnboarding() {
  const talk = createTalk({ mode: 'onboard', big: true, onResult: async ({ type, res }) => {
    if (type !== 'saved') return;
    state.tab = 'match';
    const me = await api('/api/me'); state.me = me.user; state.stats = me.stats; uid = me.user.id;
    setTimeout(renderShell, 1200);
  } });
  const name = (state.suggest && state.suggest.name) || '';
  app.replaceChildren(h('div', { class: 'onboard' },
    h('div', { class: 'topbar' }, h('div', { class: 'brand' }, h('i', {}, icon('dumbbell')), 'GymSaathi'), h('span', { style: 'flex:1' }),
      h('button', { class: 'round-btn', 'aria-label': 'Sign out', onclick: doSignOut }, icon('logout'))),
    h('h1', { class: 'hero' }, name ? `Hi ${name.split(' ')[0]}, Tell Us` : 'Tell Us', h('b', {}, 'About You')),
    talk.el,
    h('button', { class: 'link', style: 'margin:10px auto 0', onclick: () => { state.me = { ...state.me, name: state.me.name || name }; openEditProfile(() => refreshMe()); } }, 'Prefer a form? Fill it in manually')));
  talk.greet();
}

/* ---------- shell ---------- */
function renderShell() {
  const content = h('div', { class: 'screen' });
  const me = state.me;
  const badge = (me.offersCoaching || me.coachRate) ? h('span', { class: 'pill-badge' }, icon('crown'), 'Coach') : h('span', { class: 'pill-badge' }, LABEL.level[me.level] || 'Member');
  const moreBtn = h('button', { class: 'round-btn', 'aria-label': 'More', onclick: (e) => { e.stopPropagation(); openMenu(); } }, icon('more'));
  const top = h('div', { class: 'topbar' },
    h('button', { style: 'border:0;background:none;padding:0', 'aria-label': 'My profile', onclick: () => go('profile') }, avatar(me)),
    h('div', { class: 'who' }, h('b', {}, me.name || 'Saathi'), h('div', {}, badge)), moreBtn);
  const navBtn = ([k, label, ic]) => h('button', { class: 'nav-btn' + (state.tab === k ? ' on' : ''), 'aria-label': label, 'aria-current': state.tab === k ? 'page' : null, onclick: () => go(k) }, icon(ic));
  const mic = h('button', { class: 'mic-hero', 'aria-label': 'Talk to GymSaathi', onclick: () => openVoice() }, icon('mic'));
  const dock = h('nav', { class: 'dock' }, navBtn(TABS[0]), navBtn(TABS[1]), mic, navBtn(TABS[2]), navBtn(TABS[3]));
  const body = h('div');
  content.append(top, body);
  app.replaceChildren(content, dock);
  window.scrollTo(0, 0);
  const ctx = { openAuthor: (id) => openPublicProfile(id), openComposer: (k, done) => openComposer(k, () => { done && done(); if (state.tab === 'feed') go('feed'); }) };
  view = null;
  if (state.tab === 'feed') view = renderFeed(body, ctx);
  else if (state.tab === 'match') view = renderMatch(body, ctx);
  else if (state.tab === 'log') view = renderLog(body, { openComposer: ctx.openComposer, openSession: startSession });
  else view = renderProfile(body, { onSignOut: doSignOut, onEdit: () => openEditProfile(refreshMe), openComposer: ctx.openComposer, refreshMe });
}
function go(tab) { state.tab = tab; renderShell(); }

function openMenu() {
  document.querySelectorAll('.menu').forEach((n) => n.remove());
  const en = state.me.language === 'en';
  const menu = h('div', { class: 'menu' },
    h('button', { onclick: () => { menu.remove(); openEditProfile(refreshMe); } }, icon('edit'), 'Edit profile'),
    h('button', { onclick: async () => { menu.remove(); try { await api('/api/language', { body: { language: en ? 'hi' : 'en' } }); toast(en ? 'अब हिन्दी में बात करेंगे' : 'Replies will be in English'); await refreshMe(); } catch { toast('Could not change language'); } } }, icon('volume'), en ? 'Replies in Hindi' : 'Replies in English'),
    h('button', { onclick: () => { menu.remove(); doSignOut(); } }, icon('logout'), 'Sign out'));
  document.body.append(menu);
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0);
}

async function doSignOut() { await signOut(); uid = null; state.me = null; route(); }

/* ---------- voice sheet (frosted glass) ---------- */
function openVoice(afterResult) {
  const talk = createTalk({ mode: 'main', onResult: ({ type, res }) => {
    if (res.matches) { if (state.tab !== 'match') go('match'); else view && view.reload && view.reload(); }
    else if (res.intent === 'connect' && res.status === 'connected') { if (state.tab !== 'match') go('match'); }
    else if (res.summary) { if (['log', 'undo', 'summary'].includes(res.intent) && state.tab !== 'log' && !sessionUi) go('log'); else if (state.tab === 'log' && view) view.setSummary(res.summary); }
    if (res.nudge && res.status === 'logged') toast(res.nudge.text);
    if (res.summary) { api('/api/me').then((m) => { state.stats = m.stats; }).catch(() => {}); }
    afterResult && afterResult();
  } });
  const holder = h('div', { class: 'talk-wrap', style: 'display:flex;flex-direction:column;min-height:0;flex:1' });
  const sheet = openSheet(holder, { onClose: () => talk.stop() });
  holder.append(h('div', { class: 'sheet-head' }, h('div', {}, h('h3', {}, 'Talk to GymSaathi'), h('div', { class: 'small muted' }, 'Log sets, meals, find buddies')), h('button', { class: 'round-btn', 'aria-label': 'Close', onclick: sheet.close }, icon('x'))), talk.el);
  talk.say('Bol kar log karo: "bench press 40 kilo 10 reps". Ya poocho: "mere liye match dikhao".', state.me.language || 'hi');
  setTimeout(() => talk.start(), 250);
}

function startSession() {
  sessionUi = openSession({
    onMic: (refresh) => openVoice(refresh),
    onFinish: () => { sessionUi = null; openComposer('workout', () => go('feed')); },
    getSummary: async () => { try { return (await api('/api/log')).summary; } catch { return null; } },
  });
  // closing the session sheet clears the handle
  const obs = new MutationObserver(() => { if (!document.querySelector('.sheet.full .session-art')) { sessionUi = null; obs.disconnect(); if (state.tab === 'log') go('log'); } });
  obs.observe(document.body, { childList: true });
}

/* ---------- boot ---------- */
window.addEventListener('gs:unauth', () => { if (uid) { uid = null; signOut().finally(route); } });
(async function boot() {
  app.replaceChildren(h('div', { class: 'spinner', style: 'margin-top:40vh' }));
  try { await loadConfig(); } catch { app.replaceChildren(h('div', { class: 'empty' }, 'Cannot reach the server. Please refresh.')); return; }
  if (state.sb) state.sb.auth.onAuthStateChange((event, session) => {
    const id = session && session.user ? session.user.id : null;
    if ((event === 'SIGNED_IN' && id !== uid) || event === 'SIGNED_OUT') route();
  });
  route();
})();
