/* 3D illustrations (webp), tilt/parallax, count-up, particles, empty states and the invite sheet. */
import { h, icon, openSheet, sheetHead, toast } from './ui.js';

export const art = (name, cls = '') => h('span', { class: 'depth ' + cls }, h('img', { class: 'art3d', src: `img/${name}.webp`, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' }));

/** Pointer/touch tilt with parallax on .depth children. Cheap: only sets CSS variables. */
export function tilt(el, max = 9) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return el;
  let raf = 0;
  const set = (e) => {
    const r = el.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { el.style.setProperty('--rx', (-y * max).toFixed(2) + 'deg'); el.style.setProperty('--ry', (x * max).toFixed(2) + 'deg'); el.style.setProperty('--mx', x.toFixed(3)); el.style.setProperty('--my', y.toFixed(3)); el.classList.add('tilting'); });
  };
  const reset = () => { cancelAnimationFrame(raf); ['--rx', '--ry', '--mx', '--my'].forEach((k) => el.style.setProperty(k, '0')); el.classList.remove('tilting'); };
  el.classList.add('tilt');
  el.addEventListener('pointermove', set); el.addEventListener('pointerleave', reset); el.addEventListener('pointerup', reset); el.addEventListener('pointercancel', reset);
  return el;
}

export function countUp(el, to, ms = 700) {
  const n = Number(to) || 0; if (!n || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = String(n); return el; }
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); el.textContent = String(Math.round(n * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
  el.textContent = '0'; requestAnimationFrame(step); return el;
}

/** Little burst of particles from an element (like hearts, post success). */
export function burst(from, glyphs = ['♥'], n = 9) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = from.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const p = h('i', { class: 'particle' }, glyphs[i % glyphs.length]);
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.5, d = 34 + Math.random() * 38;
    p.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 24}px;--s:${0.7 + Math.random() * 0.8};`;
    document.body.append(p); setTimeout(() => p.remove(), 900);
  }
}

export function emptyState({ img, title, body, actions = [], tone = '' }) {
  return h('div', { class: 'card empty-card ' + tone }, h('div', { class: 'empty-art' }, art(img, 'float')), h('h3', {}, title), h('p', {}, body), actions.length ? h('div', { class: 'empty-actions' }, actions) : null);
}

export function inviteText() { return `Main GymSaathi pe train kar raha hoon. Bol ke workout log karo aur apna gym buddy dhundo: ${location.origin}`; }

export function openInvite() {
  const box = h('div'); const sheet = openSheet(box);
  const text = inviteText();
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast('Link copied. Paste it in your gym group.'); } catch { toast(location.origin); } };
  box.append(
    h('div', { class: 'sheet-head' }, h('div', {}, h('h3', {}, 'Invite your gym friends'), h('div', { class: 'small muted' }, 'More people means better matches')), h('button', { class: 'round-btn', 'aria-label': 'Close', onclick: sheet.close }, icon('x'))),
    h('div', { class: 'invite-art' }, h('img', { src: 'img/buddies.webp', alt: '', class: 'multiply', loading: 'lazy' })),
    h('a', { class: 'btn block', style: 'margin-bottom:10px', target: '_blank', rel: 'noopener', href: 'https://wa.me/?text=' + encodeURIComponent(text) }, icon('send'), 'Invite on WhatsApp'),
    h('div', { style: 'display:flex;gap:10px' },
      navigator.share ? h('button', { class: 'btn white block', onclick: () => navigator.share({ title: 'GymSaathi', text, url: location.origin }).catch(() => {}) }, 'Share') : null,
      h('button', { class: 'btn white block', onclick: copy }, 'Copy invite')));
}
