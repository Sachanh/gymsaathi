/* First-run walkthrough: illustrated intro slides (before login) and skippable coach marks per tab. */
import { h, icon } from './ui.js';
import { art } from './art.js';

export const TOUR_KEY = 'gs_tour_seen';
export const SLIDES = [
  { img: 'mic', title: ['Bol ke', 'Shuru Karo'], body: 'Profile voice se banao. Bas bolo: "Main naya hoon, Kanpur, weight loss, shaam 7 baje." Hindi, Hinglish ya English, sab chalega.' },
  { img: 'buddies', title: ['Apna', 'Saathi Dhundo'], body: 'Aapke area, time aur budget ke hisaab se gym buddies aur peer coaches match hote hain. Ek tap me connect.' },
  { img: 'muscle', title: ['Hands-free', 'Logging'], body: 'Set ke beech me bolo: "bench press 40 kilo 10 reps". Sets, meals aur streak apne aap save ho jaate hain.' },
  { img: 'share', title: ['Dikhao Apni', 'Mehnat'], body: 'Photo, routine ya workout feed pe share karo. Likes lo aur apne doston ko inspire karo.' },
  { img: 'flame', title: ['Streak', 'Banao'], body: 'Roz log karo, streak badhao aur badges jeeto. Chhoti si aadat, badi body.' },
];

/** Full-screen illustrated slides. Resolves when finished or skipped. */
export function showTour(root = document.body) {
  return new Promise((resolve) => {
    let i = 0;
    const slide = h('div', { class: 'tour-slide' });
    const dots = h('div', { class: 'tour-dots' });
    const next = h('button', { class: 'btn block', type: 'button' });
    const skip = h('button', { class: 'link', type: 'button' }, 'Skip');
    const wrap = h('div', { class: 'tour', role: 'dialog', 'aria-label': 'Welcome to GymSaathi' }, h('div', { class: 'tour-top' }, h('div', { class: 'brand' }, h('i', {}, icon('dumbbell')), 'GymSaathi'), skip), slide, dots, next);
    const done = () => { localStorage.setItem(TOUR_KEY, '1'); window.removeEventListener('keydown', key); wrap.classList.add('out'); setTimeout(() => { wrap.remove(); resolve(); }, 250); };
    const draw = (dir = 1) => {
      const s = SLIDES[i];
      slide.className = 'tour-slide'; void slide.offsetWidth; slide.className = 'tour-slide in' + (dir < 0 ? ' back' : '');
      slide.replaceChildren(h('div', { class: 'tour-art' }, h('div', { class: 'glow' }), art(s.img, 'float big')), h('h1', { class: 'hero' }, s.title[0], h('b', {}, s.title[1])), h('p', { class: 'tour-body' }, s.body));
      dots.replaceChildren(...SLIDES.map((_, k) => h('i', { class: k === i ? 'on' : '' })));
      next.textContent = i === SLIDES.length - 1 ? 'Get started' : 'Next';
      skip.hidden = i === SLIDES.length - 1;
    };
    const go = (d) => { const n = i + d; if (n < 0) return; if (n >= SLIDES.length) return done(); i = n; draw(d); };
    const key = (e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') done(); };
    next.onclick = () => go(1); skip.onclick = done;
    let x0 = null;
    wrap.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    wrap.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); });
    window.addEventListener('keydown', key);
    root.append(wrap); draw();
  });
}

const waitFor = (sel, ms = 3000) => new Promise((res) => {
  const t0 = Date.now();
  const tick = () => { const el = document.querySelector(sel); if (el && el.getBoundingClientRect().height > 0) return res(el); if (Date.now() - t0 > ms) return res(null); setTimeout(tick, 120); };
  tick();
});

/** Spotlight coach marks. steps: [{sel, title, body}]. Calls onSeen() when done or skipped, onSkipAll() on "Skip all". */
export async function runCoach(steps, { onSeen, onSkipAll, isStale } = {}) {
  const found = [];
  for (const s of steps) { const el = await waitFor(s.sel, found.length ? 800 : 3500); if (el) found.push({ ...s, el }); }
  if (!found.length) { onSeen && onSeen(); return; }
  if (isStale && isStale()) return;
  await new Promise((resolve) => {
    let i = 0;
    const spot = h('div', { class: 'coach-spot' });
    const tip = h('div', { class: 'coach-tip', role: 'dialog' });
    const layer = h('div', { class: 'coach-layer' }, spot, tip);
    const close = (all) => { window.removeEventListener('resize', place); layer.remove(); if (all) onSkipAll && onSkipAll(); else onSeen && onSeen(); resolve(); };
    function place() {
      const s = found[i]; const r = s.el.getBoundingClientRect(); const pad = 8;
      spot.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;border-radius:${Math.min(28, (r.height + pad * 2) / 2 + 6)}px`;
      const below = r.bottom + 190 < innerHeight;
      tip.style.top = below ? `${r.bottom + pad + 14}px` : 'auto';
      tip.style.bottom = below ? 'auto' : `${innerHeight - r.top + pad + 14}px`;
      const w = Math.min(340, innerWidth - 24), left0 = (innerWidth - w) / 2, cx = r.left + r.width / 2;
      tip.style.setProperty('--arrow', `${Math.max(26, Math.min(w - 26, cx - left0))}px`);
      tip.classList.toggle('above', !below);
    }
    function draw() {
      const s = found[i]; s.el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const last = i === found.length - 1;
      tip.replaceChildren(
        h('div', { class: 'coach-step' }, `${i + 1} of ${found.length}`), h('b', {}, s.title), h('p', {}, s.body),
        h('div', { class: 'coach-actions' }, h('button', { class: 'link', type: 'button', onclick: () => close(true) }, 'Skip all'), h('button', { class: 'btn sm', type: 'button', onclick: () => { if (last) close(false); else { i++; draw(); } } }, last ? 'Got it' : 'Next')));
      tip.classList.remove('in'); void tip.offsetWidth; tip.classList.add('in');
      place();
    }
    window.addEventListener('resize', place);
    document.body.append(layer); draw();
  });
}
