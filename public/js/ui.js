/* Tiny DOM helpers. Text is always set via text nodes, never innerHTML. */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
export const icon = (name, cls = '') => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'ico ' + cls); s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + name);
  s.append(u); return s;
};
export const clear = (el) => { el.replaceChildren(); return el; };

let toastTimer;
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

export function avatar(user, cls = '') {
  const a = h('div', { class: 'avatar ' + cls });
  if (user && user.avatarUrl) {
    const img = h('img', { src: user.avatarUrl, alt: '', loading: 'lazy' });
    img.onerror = () => { img.remove(); a.textContent = initial(user); };
    a.append(img);
  } else a.textContent = initial(user);
  return a;
}
const initial = (u) => ((u && u.name) || '?').trim().charAt(0).toUpperCase();

export function timeAgo(iso) {
  const s = Math.max(1, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 86400 * 7) return Math.floor(s / 86400) + 'd ago';
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
export function fmtTime(t) { if (!t) return ''; const hr = t.hour % 12 || 12; return `${hr}${t.minute ? ':' + String(t.minute).padStart(2, '0') : ''} ${t.hour < 12 ? 'AM' : 'PM'}`; }

export const LABEL = {
  level: { beginner: 'Beginner', intermediate: 'Intermediate', experienced: 'Experienced' },
  goal: { weight_loss: 'Weight loss', muscle_gain: 'Muscle gain', strength: 'Strength', fitness: 'Fitness' },
  kind: { coach: 'Peer coach', buddy: 'Gym buddy', student: 'Learner', peer: 'Partner' },
};

/** Overlay with scrim: returns {el, close}. */
export function openSheet(content, { full = false, onClose } = {}) {
  const scrim = h('div', { class: 'scrim' });
  const sheet = h('div', { class: 'sheet' + (full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true' }, full ? null : h('div', { class: 'grab' }), content);
  const close = () => { scrim.remove(); sheet.remove(); document.removeEventListener('keydown', esc); onClose && onClose(); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  scrim.addEventListener('click', close);
  document.addEventListener('keydown', esc);
  document.body.append(scrim, sheet);
  return { el: sheet, close };
}

export function sheetHead(title, close, right) {
  return h('div', { class: 'sheet-head' },
    h('button', { class: 'round-btn', 'aria-label': 'Back', onclick: close }, icon('back')),
    h('h3', {}, title),
    right || h('span', { style: 'width:44px' }));
}

/** Resize + compress a photo in the browser so uploads stay small. */
export async function shrinkImage(file, max = 1280) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.84));
}
