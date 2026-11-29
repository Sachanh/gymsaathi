/* GymSaathi front-end entry: boot, routing between login / onboarding / app shell, voice sheet. */
import { h, icon, avatar, LABEL, toast, openSheet, sheetHead, clear } from './ui.js';
import { api, state, loadConfig, signOut } from './state.js';
import { createTalk } from './talk.js';
import { renderLogin } from './login.js';
import { renderFeed, openComposer } from './feed.js';
import { renderMatch } from './match.js';
import { renderLog, openSession } from './log.js';
import { renderProfile, openPublicProfile, openEditProfile } from './profile.js';
import { art, openInvite } from './art.js';
import { showTour, runCoach, TOUR_KEY } from './walk.js';

const app = document.getElementById('app');
const TABS = [['feed', 'Feed', 'home'], ['match', 'Match', 'users'], ['log', 'Log', 'dumbbell'], ['profile', 'Profile', 'user']];
let uid = null, view = null, sessionUi = null, coachToken = 0;

async function route() {
  let me;
  try { me = await api('/api/me'); } catch { me = { authed: false }; }
  if (!me.authed) { uid = null; state.me = null; document.querySelectorAll('.sheet,.scrim,.menu').forEach((n) => n.remove()); renderLogin(app, { onAuthed: route }); if (!localStorage.getItem(TOUR_KEY)) showTour(); return; }
  uid = me.user ? me.user.id : null; state.suggest = me.suggest; state.stats = me.stats; state.wt = me.walkthrough || {}; state.completeness = me.completeness;
  state.me = me.user || { name: me.suggest && me.suggest.name };
  if (!me.profileComplete) return renderOnboarding();
  renderShell();
}

async function refreshMe() {
  const me = await api('/api/me'); state.me = me.user; state.stats = me.stats; state.wt = me.walkthrough || {}; state.completeness = me.completeness;
  renderShell();
}

/* ---------- onboarding ---------- */
function renderOnboarding() {
  const talk = createTalk({ mode: 'onboard', big: true, onResult: async ({ type, res }) => {
    if (type !== 'saved') return;
    state.tab = 'match';
    const me = await api('/api/me'); state.me = me.user; state.stats = me.stats; state.completeness = me.completeness; state.wt = me.walkthrough || {}; uid = me.user.id;
    setTimeout(renderShell, 1200);
  } });
  const name = (state.suggest && state.suggest.name) || '';
  app.replaceChildren(h('div', { class: 'onboard' },
    h('div', { class: 'topbar' }, h('div', { class: 'brand' }, h('i', {}, icon('dumbbell')), 'GymSaathi'), h('span', { style: 'flex:1' }),
      h('button', { class: 'round-btn', 'aria-label': 'Sign out', onclick: doSignOut }, icon('logout'))),
    h('div', { class: 'onboard-head' }, h('h1', { class: 'hero' }, name ? `Hi ${name.split(' ')[0]}, Tell Us` : 'Tell Us', h('b', {}, 'About You')), art('muscle', 'onboard-art float')),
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
  else view = renderProfile(body, { onSignOut: doSignOut, onEdit: () => openEditProfile(refreshMe), openComposer: ctx.openComposer, refreshMe, onReplay: replay });
  scheduleCoach(state.tab);
}
function go(tab) { state.tab = tab; renderShell(); }

function openMenu() {
  document.querySelectorAll('.menu').forEach((n) => n.remove());
  const en = state.me.language === 'en';
  const menu = h('div', { class: 'menu' },
    h('button', { onclick: () => { menu.remove(); openEditProfile(refreshMe); } }, icon('edit'), 'Edit profile'),
    h('button', { onclick: () => { menu.remove(); openInvite(); } }, icon('users'), 'Invite friends'),
    h('button', { onclick: () => { menu.remove(); replay(); } }, icon('play'), 'Replay walkthrough'),
    h('button', { onclick: async () => { menu.remove(); try { await api('/api/language', { body: { language: en ? 'hi' : 'en' } }); toast(en ? 'अब हिन्दी में बात करेंगे' : 'Replies will be in English'); await refreshMe(); } catch { toast('Could not change language'); } } }, icon('volume'), en ? 'Replies in Hindi' : 'Replies in English'),
    h('button', { onclick: () => { menu.remove(); doSignOut(); } }, icon('logout'), 'Sign out'));
  document.body.append(menu);
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0);
}

/* ---------- walkthrough ---------- */
const MARKS = {
  mic: { sel: '.mic-hero', title: 'Your voice button', body: 'Tap and bolo: "bench press 40 kilo 10 reps" ya "mere liye match dikhao". Hands-free chalega.' },
  feed: [
    { sel: '.composer-row', title: 'Share in one tap', body: 'Photo, routine ya workout post karo. Caption bhi bol ke likh sakte ho.' },
    { sel: '.pills', title: 'Filter the feed', body: 'Sirf photos, routines ya workouts dekhne ke liye filter lagao.' },
  ],
  match: [
    { sel: '.pills', title: 'Pick who you want', body: 'Coaches, buddies ya learners, jo chahiye wo chuno.' },
    { sel: '.match .btn', title: 'Say hi', body: 'Connect dabao. Naam ya photo tap karke poori profile dekho.' },
  ],
  log: [
    { sel: '.log-hero .btn', title: 'Start a live session', body: 'Timer chalega aur mic se sets log honge, haath khaali rahenge.' },
    { sel: '.stat-row', title: 'Your day at a glance', body: 'Streak, sets, volume aur kcal, sab yahan dikhega.' },
  ],
  profile: [
    { sel: '.profile-card', title: 'Your profile', body: 'Photo, bio aur gym add karo. Poori profile ka matlab behtar matches.' },
    { sel: '.replay-tour', title: 'Replay anytime', body: 'Tour dobara dekhna ho to yahan se chalu karo.' },
  ],
};
async function scheduleCoach(tab) {
  const wt = state.wt || {}; const steps = [], keys = [];
  if (!wt[tab]) { steps.push(...MARKS[tab]); keys.push(tab); }
  if (!wt.mic) { steps.push(MARKS.mic); keys.push('mic'); }
  document.querySelectorAll('.coach-layer').forEach((n) => n.remove());
  if (!steps.length) return;
  const tok = ++coachToken;
  await runCoach(steps, {
    isStale: () => tok !== coachToken || !!document.querySelector('.sheet') || !document.querySelector('.dock'),
    onSeen: () => { keys.forEach((k) => { state.wt[k] = true; }); api('/api/walkthrough', { body: { seen: keys } }).catch(() => {}); },
    onSkipAll: () => { ['feed', 'match', 'log', 'profile', 'mic', 'tour'].forEach((k) => { state.wt[k] = true; }); api('/api/walkthrough', { body: { skipAll: true } }).catch(() => {}); },
  });
}
async function replay() {
  try { await api('/api/walkthrough', { body: { reset: true } }); } catch { /* ignore */ }
  state.wt = {}; coachToken++;
  await showTour();
  go('feed');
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
