/* Match tab: ranked gym buddies and peer coaches. */
import { h, icon, avatar, LABEL, fmtTime, toast, clear } from './ui.js';
import { api, state } from './state.js';
import { speak, ttsLang } from './voice.js';
import { art, tilt, emptyState, openInvite } from './art.js';

const FILTERS = [['', 'Top picks', 'bolt'], ['coach', 'Coaches', 'crown'], ['buddy', 'Buddies', 'users'], ['student', 'Learners', 'user']];
const connected = new Set();

export function renderMatch(root, { openAuthor }) {
  let kind = '', data = { matches: [], speech: '', lang: 'hi' };
  const pills = h('div', { class: 'pills' });
  const list = h('div');
  const drawPills = () => pills.replaceChildren(...FILTERS.map(([k, l, ic]) => h('button', { class: 'pill' + (kind === k ? ' on' : ''), onclick: () => { kind = k; drawPills(); draw(); } }, icon(ic), l)));
  function draw() {
    const rows = data.matches.filter((m) => !kind || m.kind === kind);
    clear(list);
    if (!rows.length) return list.append(emptyState({
      img: 'kettlebell', title: data.matches.length ? 'No one in this group yet' : 'You are early!',
      body: data.matches.length ? 'Try another filter.' : 'No gym saathi near you yet. Be the first in your area and invite friends, matches appear the moment they join.',
      actions: [h('button', { class: 'btn sm', onclick: openInvite }, icon('users'), 'Invite friends')] }));
    rows.forEach((m, i) => { const c = card(m); c.style.setProperty('--i', String(Math.min(i, 7))); list.append(c); });
    if (data.matches.length < 3) list.append(h('div', { class: 'card invite-card' }, h('img', { src: 'img/buddies.webp', alt: '', class: 'multiply', loading: 'lazy' }), h('div', {}, h('b', {}, 'Few people here yet'), h('p', {}, 'Bring your gym friends. More members, better matches.'), h('button', { class: 'btn sm', onclick: openInvite }, 'Invite friends'))));
  }
  function card(m) {
    const p = m.profile;
    const btn = h('button', { class: connected.has(m.id) ? 'btn white sm' : 'btn sm' }, connected.has(m.id) ? 'Connected' : 'Connect');
    btn.onclick = async () => {
      if (connected.has(m.id)) return; btn.disabled = true;
      try { const r = await api('/api/connect', { body: { matchId: m.id } }); connected.add(m.id); btn.className = 'btn white sm'; btn.textContent = 'Connected'; toast(`You and ${p.name} are connected`); speak(r.speech, ttsLang(r.lang)); }
      catch { toast('Could not connect'); }
      btn.disabled = false;
    };
    const money = p.coachRate ? `₹${p.coachRate} per session` : p.budget ? `₹${p.budget.amount} per ${p.budget.per}` : null;
    return h('article', { class: 'card match' },
      h('div', { class: 'art', onclick: () => openAuthor(p.id), style: 'cursor:pointer' }, avatar(p), h('span', { class: 'score' }, `${m.score}% match`)),
      h('div', {},
        h('span', { class: 'tag' }, LABEL.kind[m.kind] || 'Partner'), m.demo ? h('span', { class: 'tag demo', style: 'margin-left:6px' }, 'Demo') : null,
        h('h3', {}, p.name),
        h('div', { class: 'meta' }, h('span', {}, icon('pin'), [p.area, p.city].filter(Boolean).join(', ')), p.time ? h('span', {}, icon('clock'), fmtTime(p.time)) : null),
        h('div', { class: 'meta', style: 'margin-top:4px' }, money ? h('span', {}, money) : null, p.rating ? h('span', {}, '★ ' + p.rating) : null),
        h('div', { class: 'reasons' }, (m.reasonText || []).slice(0, 4).map((r) => h('span', {}, r))),
        btn));
  }
  const counter = h('b', {}, '...');
  const hero = tilt(h('div', { class: 'card hero-card orange' }, art('muscle', 'hero-art tall float'), h('div', { class: 'hero-copy' }, h('span', { class: 'tag glass' }, 'Near you'), h('h3', {}, counter, ' saathi found'), h('p', {}, 'Ranked by area, time, goal and budget.'), h('button', { class: 'btn white sm', onclick: openInvite }, icon('users'), 'Invite friends'))));
  root.append(h('h1', { class: 'hero' }, 'Find Your', h('b', {}, 'Saathi')), hero, pills,
    h('div', { class: 'section' }, h('h2', {}, 'Matched For You'), h('button', { class: 'link', onclick: () => data.speech && speak(data.speech, ttsLang(data.lang)) }, 'Read aloud')), list);
  drawPills();
  list.append(h('div', { class: 'spinner' }));
  api('/api/matches').then((r) => { data = r; counter.textContent = String(r.matches.length); draw(); }).catch(() => { counter.textContent = '0'; clear(list).append(h('div', { class: 'empty card' }, 'Could not load matches.')); });
  return { reload: () => api('/api/matches').then((r) => { data = r; counter.textContent = String(r.matches.length); draw(); }) };
}
