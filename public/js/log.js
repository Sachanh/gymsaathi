/* Log tab: today's workouts + meals, share, and the live-session screen. */
import { h, icon, toast, openSheet, clear } from './ui.js';
import { api, state } from './state.js';

const pad = (n) => String(n).padStart(2, '0');
const mmss = (s) => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;

export function renderLog(root, { openComposer, openSession }) {
  let tab = 'workouts', sum = null;
  const pills = h('div', { class: 'pills' });
  const list = h('div'); const stats = h('div');
  const drawPills = () => pills.replaceChildren(...[['workouts', 'Workouts', 'dumbbell'], ['meals', 'Meals', 'bowl']].map(([k, l, ic]) => h('button', { class: 'pill' + (tab === k ? ' on' : ''), onclick: () => { tab = k; drawPills(); draw(); } }, icon(ic), l)));
  function row(l, text, sub) {
    const del = h('button', { class: 'round-btn', style: 'width:36px;height:36px', 'aria-label': 'Remove', onclick: async () => { try { const r = await api('/api/log/' + l.id, { method: 'DELETE' }); sum = r.summary; draw(); toast('Removed'); } catch { toast('Could not remove'); } } }, icon('trash'));
    return h('div', { class: 'card', style: 'display:flex;align-items:center;gap:12px;padding:14px 16px' },
      h('div', { style: 'flex:1;min-width:0' }, h('b', { style: 'font-weight:600' }, text), sub ? h('div', { class: 'small muted' }, sub) : null), l.pr ? h('span', { class: 'tag' }, 'PR') : null, del);
  }
  function draw() {
    if (!sum) return;
    stats.replaceChildren(h('div', { class: 'stat-row', style: 'grid-template-columns:repeat(4,1fr)' },
      h('div', { class: 'card stat', style: 'margin:0;box-shadow:var(--shadow)' }, h('b', {}, String(sum.streak.current)), h('small', {}, 'streak')),
      h('div', { class: 'card stat', style: 'margin:0;box-shadow:var(--shadow)' }, h('b', {}, String(sum.sets)), h('small', {}, 'sets')),
      h('div', { class: 'card stat', style: 'margin:0;box-shadow:var(--shadow)' }, h('b', {}, String(Math.round(sum.volumeKg))), h('small', {}, 'kg')),
      h('div', { class: 'card stat', style: 'margin:0;box-shadow:var(--shadow)' }, h('b', {}, String(sum.kcal)), h('small', {}, 'kcal'))));
    clear(list);
    const items = tab === 'workouts' ? sum.workouts : sum.meals;
    if (!items.length) list.append(h('div', { class: 'empty card' }, tab === 'workouts' ? 'No sets logged today. Tap the mic and say "bench press 40 kilo 10 reps".' : 'No meals logged. Say "aaj 2 roti dal khaya".'));
    items.forEach((l) => list.append(tab === 'workouts' ? row(l, l.label || l.name, l.volumeKg ? `${l.volumeKg} kg volume` : null) : row(l, l.label || 'Meal', `${l.kcal || 0} kcal, ${l.protein || 0} g protein`)));
    if (tab === 'workouts' && sum.workouts.length) list.append(h('button', { class: 'btn block', onclick: () => openComposer('workout', null) }, icon('send'), 'Share today\'s workout'));
  }
  async function load() { try { const r = await api('/api/log'); sum = r.summary; draw(); } catch { list.replaceChildren(h('div', { class: 'empty card' }, 'Could not load your log.')); } }
  root.append(h('h1', { class: 'hero' }, 'Every Rep', h('b', {}, 'Counts')), pills,
    h('div', { class: 'card plan', style: 'margin-top:14px' },
      h('div', { class: 'art' }, icon('dumbbell')),
      h('div', {}, h('span', { class: 'tag soft' }, 'Live'), h('h3', {}, 'Start a session'), h('p', {}, 'Timer on, hands-free logging with your voice.'), h('button', { class: 'btn sm', onclick: openSession }, icon('play'), 'Start'))),
    h('div', { class: 'section' }, h('h2', {}, 'Today'), h('span', { class: 'link' }, sum ? sum.day : '')), stats, list);
  drawPills(); list.append(h('div', { class: 'spinner' })); load();
  return { reload: load, setSummary: (s) => { sum = s; draw(); } };
}

/** Full-screen live session: timer, frosted control panel, orange progress slider. */
export function openSession({ onMic, onFinish, getSummary }) {
  let secs = 0, running = true; const target = 45 * 60;
  const timer = h('div', { class: 'timer' }, '00:00');
  const what = h('div', { class: 'what' }, 'Say your first set');
  const slider = h('input', { class: 'slider', type: 'range', min: 0, max: target, value: 0, 'aria-label': 'Session progress' });
  const left = h('span', {}, '00:00'); const right = h('span', {}, mmss(target));
  const thumbs = h('div', { class: 'thumbs' });
  const playBtn = h('button', { class: 'big', 'aria-label': 'Pause' }, icon('pause'));
  const wrap = h('div');
  const sheet = openSheet(wrap, { full: true, onClose: () => clearInterval(tick) });
  sheet.el.style.cssText += ';padding:0;background:var(--bg);height:100%;max-height:100%;border-radius:0;overflow:hidden';
  const paintSlider = () => { const pct = Math.min(100, (secs / target) * 100); slider.style.background = `linear-gradient(90deg,#ffb347,#ff8a00 ${pct}%,rgba(255,255,255,.5) ${pct}%)`; slider.value = Math.min(secs, target); left.textContent = mmss(secs); timer.textContent = mmss(secs); };
  const tick = setInterval(() => { if (running) { secs++; paintSlider(); } }, 1000);
  playBtn.onclick = () => { running = !running; clear(playBtn).append(icon(running ? 'pause' : 'play')); playBtn.setAttribute('aria-label', running ? 'Pause' : 'Resume'); };
  slider.oninput = () => { secs = Number(slider.value); paintSlider(); };
  async function refresh() {
    const s = await getSummary(); if (!s) return;
    const ws = s.workouts.slice(-8);
    thumbs.replaceChildren(...(ws.length ? ws : [null]).map((w, i, a) => h('div', { class: 'thumb' + (i === a.length - 1 ? ' on' : '') }, icon(w ? 'dumbbell' : 'mic'), w ? (w.name || 'Set') : 'Speak a set')));
    const last = ws[ws.length - 1]; if (last) what.textContent = last.label || last.name;
  }
  wrap.append(
    h('div', { class: 'session-art' },
      h('div', { class: 'session-top' }, h('button', { class: 'round-btn glass', 'aria-label': 'Close', onclick: sheet.close }, icon('back')), h('h3', { style: 'color:#fff' }, 'Live session'), h('span', { class: 'round-btn glass' }, icon('flame'))),
      timer, what),
    h('div', { class: 'glass-panel' }, h('div', { class: 'grab' }), thumbs, slider, h('div', { class: 'times' }, left, right),
      h('div', { class: 'controls' },
        h('button', { class: 'ghost-btn', 'aria-label': 'Log by voice', onclick: () => onMic(refresh) }, icon('mic')), playBtn,
        h('button', { class: 'ghost-btn', 'aria-label': 'Finish and share', onclick: () => { sheet.close(); onFinish(); } }, icon('check')))));
  paintSlider(); refresh();
  return { refresh };
}
