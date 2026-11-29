/* Match tab: ranked gym buddies and peer coaches. */
import { h, icon, avatar, LABEL, fmtTime, toast, clear } from './ui.js';
import { api, state } from './state.js';
import { speak, ttsLang } from './voice.js';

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
    if (!rows.length) return list.append(h('div', { class: 'empty card' }, data.matches.length ? 'No one in this group yet.' : 'No matches yet. Finish your profile to see people near you.'));
    rows.forEach((m) => list.append(card(m)));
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
        h('span', { class: 'tag' }, LABEL.kind[m.kind] || 'Partner'),
        h('h3', {}, p.name),
        h('div', { class: 'meta' }, h('span', {}, icon('pin'), [p.area, p.city].filter(Boolean).join(', ')), p.time ? h('span', {}, icon('clock'), fmtTime(p.time)) : null),
        h('div', { class: 'meta', style: 'margin-top:4px' }, money ? h('span', {}, money) : null, p.rating ? h('span', {}, '★ ' + p.rating) : null),
        h('div', { class: 'reasons' }, (m.reasonText || []).slice(0, 4).map((r) => h('span', {}, r))),
        btn));
  }
  root.append(h('h1', { class: 'hero' }, 'Find Your', h('b', {}, 'Saathi')), pills,
    h('div', { class: 'section' }, h('h2', {}, 'Matched For You'), h('button', { class: 'link', onclick: () => data.speech && speak(data.speech, ttsLang(data.lang)) }, 'Read aloud')), list);
  drawPills();
  list.append(h('div', { class: 'spinner' }));
  api('/api/matches').then((r) => { data = r; draw(); }).catch(() => { clear(list).append(h('div', { class: 'empty card' }, 'Could not load matches.')); });
  return { reload: () => api('/api/matches').then((r) => { data = r; draw(); }) };
}
