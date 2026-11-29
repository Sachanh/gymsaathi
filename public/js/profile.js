/* Profile tab, public profile screen, edit profile form. */
import { h, icon, avatar, LABEL, fmtTime, toast, openSheet, sheetHead, shrinkImage, clear } from './ui.js';
import { api, state, signOut } from './state.js';
import { postCard } from './feed.js';
import { art, tilt, countUp, emptyState, openInvite } from './art.js';

function gridTile(p, open) {
  const t = h('button', { class: 'tile', 'aria-label': p.kind + ' post', onclick: () => open(p) });
  if (p.kind === 'photo') t.append(h('img', { src: p.imageUrl, alt: '', loading: 'lazy' }));
  else t.append(icon(p.kind === 'routine' ? 'list' : 'dumbbell'), h('small', {}, p.kind === 'routine' ? (p.data.title || 'Routine') : 'Workout'));
  return t;
}

export function profileCard(user, stats, { isMe, onEdit, onAvatar, extra }) {
  const wrap = h('div', { class: 'avatar-wrap' }, avatar(user, 'lg'));
  if (isMe) { const f = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => onAvatar(f.files[0]) }); wrap.append(f, h('button', { class: 'edit', 'aria-label': 'Change photo', onclick: () => f.click() }, icon('camera'))); }
  const chips = [user.level && LABEL.level[user.level], user.goal && LABEL.goal[user.goal], user.city && ((user.area ? user.area + ', ' : '') + user.city), user.time && fmtTime(user.time)].filter(Boolean);
  const demoTag = user.seeded ? h('span', { class: 'tag demo' }, 'Demo profile') : null;
  return h('div', { class: 'card profile-card' }, wrap,
    h('h2', {}, user.name || 'Member'), h('div', { class: 'handle' }, user.username ? '@' + user.username : ''), demoTag,
    h('div', { class: 'chips' }, (user.offersCoaching || user.coachRate) ? h('span', { class: 'tag' }, 'Peer coach') : null, chips.map((c) => h('span', { class: 'tag soft' }, c))),
    user.bio ? h('p', { class: 'bio' }, user.bio) : null,
    user.gym ? h('div', { class: 'meta', style: 'justify-content:center;margin-bottom:12px' }, h('span', {}, icon('dumbbell'), user.gym)) : null,
    h('div', { class: 'stat-row' },
      h('div', { class: 'stat' }, countUp(h('b', {}), stats.posts || 0), h('small', {}, 'posts')),
      h('div', { class: 'stat' }, countUp(h('b', {}), stats.likes || 0), h('small', {}, 'likes')),
      h('div', { class: 'stat' }, countUp(h('b', {}), stats.streak !== undefined ? (stats.streak.current ?? stats.streak) : 0), h('small', {}, 'day streak'))),
    extra || null);
}

function openPost(p, opts) {
  const holder = h('div'); const sheet = openSheet(holder, { full: true });
  holder.append(sheetHead('Post', sheet.close), postCard(p, { ...opts, onDeleted: (id) => { sheet.close(); opts.onDeleted && opts.onDeleted(id); } }));
}

const BADGES = [
  { key: 'post', img: 'share', title: 'First post', test: (st) => (st.posts || 0) >= 1 },
  { key: 's3', img: 'flame', title: '3 day streak', test: (st) => bestStreak(st) >= 3 },
  { key: 's7', img: 'trophy', title: '7 day streak', test: (st) => bestStreak(st) >= 7 },
  { key: 'coach', img: 'dumbbell', title: 'Peer coach', test: (st, u) => !!(u.offersCoaching || u.coachRate) },
];
const bestStreak = (st) => (st.streak && typeof st.streak === 'object' ? (st.streak.best || st.streak.current || 0) : st.streak || 0);

function badgeShelf(stats, user) {
  return h('div', { class: 'card' }, h('div', { class: 'section', style: 'margin:0 0 10px' }, h('h2', {}, 'Badges')),
    h('div', { class: 'badges' }, BADGES.map((b) => { const on = b.test(stats, user); return h('div', { class: 'badge' + (on ? ' on' : ''), title: on ? 'Unlocked' : 'Locked' }, h('img', { src: `img/${b.img}.webp`, alt: '', loading: 'lazy' }), h('small', {}, b.title)); })));
}

function completeCard(c, onEdit) {
  if (!c || !c.missing.length) return null;
  return h('div', { class: 'card complete-card' }, h('div', { class: 'ring', style: `--p:${c.percent}` }, h('b', {}, c.percent + '%')),
    h('div', { style: 'flex:1;min-width:0' }, h('b', { style: 'font-weight:600' }, 'Complete your profile'), h('p', { class: 'small muted', style: 'margin:2px 0 8px' }, 'Complete profiles get better matches.'),
      h('div', { class: 'reasons', style: 'margin:0' }, c.missing.slice(0, 3).map((m) => h('button', { class: 'chipbtn', onclick: onEdit }, '+ ' + m.label.replace(/^Add (a |your )?/, '').replace(/^Write a /, '').replace(/^Set a /, ''))))));
}

export function renderProfile(root, { onSignOut, onEdit, openComposer, refreshMe, onReplay }) {
  const me = state.me; const box = h('div');
  const grid = h('div', { class: 'grid' });
  async function onAvatar(file) {
    if (!file) return;
    try { const blob = await shrinkImage(file, 512); const up = await api('/api/upload', { raw: blob, type: 'image/jpeg' }); await api('/api/me', { method: 'PUT', body: { avatarUrl: up.url } }); toast('Photo updated'); refreshMe(); }
    catch (e) { toast((e.data && e.data.message) || 'Upload failed'); }
  }
  async function load() {
    try {
      const r = await api('/api/profile/' + me.id);
      const stats = { ...r.stats, streak: state.stats ? state.stats.streak : 0 };
      clear(box).append(tilt(profileCard(r.user, stats, { isMe: true, onAvatar,
        extra: h('div', { style: 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap' }, h('button', { class: 'btn sm', onclick: onEdit }, icon('edit'), 'Edit profile'), h('button', { class: 'btn white sm', onclick: openInvite }, icon('users'), 'Invite'), h('button', { class: 'btn white sm', onclick: onSignOut }, icon('logout'), 'Sign out')) }), 5),
        completeCard(state.completeness, onEdit), badgeShelf(stats, r.user),
        h('button', { class: 'replay-tour', onclick: onReplay }, art('mic', 'mini'), h('span', {}, h('b', {}, 'Replay the walkthrough'), h('small', {}, 'Quick tour of voice, matching, logging and sharing'))));
      clear(grid);
      if (!r.posts.length) grid.replaceWith(emptyState({ img: 'share', title: 'No posts yet', body: 'Your photos, routines and workouts will live here.', actions: [h('button', { class: 'btn sm', onclick: () => openComposer('photo', load) }, icon('camera'), 'Share a post')] }));
      r.posts.forEach((p) => grid.append(gridTile(p, (post) => openPost(post, { onDeleted: load }))));
    } catch { box.replaceChildren(h('div', { class: 'empty card' }, 'Could not load your profile.')); }
  }
  root.append(h('h1', { class: 'hero' }, 'Your', h('b', {}, 'Journey')), box,
    h('div', { class: 'section' }, h('h2', {}, 'Your Posts'), h('button', { class: 'link', onclick: () => openComposer('photo', load) }, 'Share +')), grid);
  box.append(h('div', { class: 'spinner' })); load();
  return { reload: load };
}

export async function openPublicProfile(id, { openAuthor }) {
  const holder = h('div'); const sheet = openSheet(holder, { full: true });
  holder.append(sheetHead('Profile', sheet.close), h('div', { class: 'spinner' }));
  try {
    const r = await api('/api/profile/' + id);
    const grid = h('div', { class: 'grid' }, r.posts.map((p) => gridTile(p, (post) => openPost(post, { onOpenAuthor: () => {} }))));
    clear(holder).append(sheetHead(r.user.name || 'Profile', sheet.close), profileCard(r.user, r.stats, { isMe: r.isMe }),
      h('div', { class: 'section' }, h('h2', {}, 'Posts')), r.posts.length ? grid : h('div', { class: 'empty card' }, 'No posts yet.'));
  } catch { clear(holder).append(sheetHead('Profile', sheet.close), h('div', { class: 'empty card' }, 'Could not load this profile.')); }
}

export function openEditProfile(done) {
  const u = { ...state.me };
  const holder = h('div'); const sheet = openSheet(holder, { full: true });
  const f = {
    name: h('input', { class: 'input', value: u.name || '', maxlength: 40 }),
    username: h('input', { class: 'input', value: u.username || '', maxlength: 24, autocapitalize: 'none' }),
    city: h('input', { class: 'input', value: u.city || '', maxlength: 40 }),
    area: h('input', { class: 'input', value: u.area || '', maxlength: 40 }),
    gym: h('input', { class: 'input', value: u.gym || '', maxlength: 60 }),
    bio: h('textarea', { class: 'input', maxlength: 280 }, u.bio || ''),
    time: h('input', { class: 'input', type: 'time', value: u.time ? `${String(u.time.hour).padStart(2, '0')}:${String(u.time.minute || 0).padStart(2, '0')}` : '' }),
    budget: h('input', { class: 'input', type: 'number', min: 0, value: u.budget ? u.budget.amount : '', placeholder: 'e.g. 500' }),
    rate: h('input', { class: 'input', type: 'number', min: 0, value: u.coachRate || '', placeholder: 'e.g. 200' }),
  };
  let goal = u.goal, level = u.level, coach = !!(u.offersCoaching || u.coachRate);
  const err = h('div', { class: 'err', role: 'alert' });
  const goals = h('div', { class: 'seg' }); const levels = h('div', { class: 'seg' });
  const segDraw = () => {
    goals.replaceChildren(...Object.entries(LABEL.goal).map(([k, l]) => h('button', { type: 'button', class: 'pill' + (goal === k ? ' on' : ''), onclick: () => { goal = k; segDraw(); } }, l)));
    levels.replaceChildren(...Object.entries(LABEL.level).map(([k, l]) => h('button', { type: 'button', class: 'pill' + (level === k ? ' on' : ''), onclick: () => { level = k; segDraw(); } }, l)));
  };
  const coachBox = h('input', { type: 'checkbox', checked: coach, onchange: (e) => { coach = e.target.checked; } });
  const field = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);
  const save = h('button', { class: 'btn block', type: 'button' }, 'Save profile');
  save.onclick = async () => {
    err.textContent = '';
    if (!goal || !level || !f.city.value.trim()) { err.textContent = 'Pick a goal, a level and your city.'; return; }
    save.disabled = true;
    const body = { name: f.name.value, username: f.username.value, city: f.city.value, area: f.area.value, gym: f.gym.value, bio: f.bio.value, goal, level, offersCoaching: coach };
    if (f.time.value) { const [hh, mm] = f.time.value.split(':').map(Number); body.time = { hour: hh, minute: mm }; }
    body.budget = f.budget.value ? { amount: Number(f.budget.value), per: 'month' } : null;
    body.coachRate = f.rate.value ? Number(f.rate.value) : null;
    try { await api('/api/me', { method: 'PUT', body }); toast('Profile saved'); sheet.close(); done && done(); }
    catch (e) { err.textContent = e.data && e.data.error === 'username_taken' ? 'That username is taken.' : (e.data && e.data.message) || 'Could not save.'; }
    save.disabled = false;
  };
  segDraw();
  holder.append(sheetHead('Edit profile', sheet.close), h('h1', { class: 'hero', style: 'font-size:26px' }, 'Make It', h('b', {}, 'Yours')),
    field('Name', f.name), field('Username', f.username),
    h('div', { class: 'row2' }, field('City', f.city), field('Area', f.area)), field('Gym', f.gym),
    h('div', { class: 'field' }, h('span', {}, 'Goal'), goals), h('div', { class: 'field' }, h('span', {}, 'Level'), levels),
    h('div', { class: 'row2' }, field('Usual workout time', f.time), field('Budget per month (₹)', f.budget)),
    h('div', { class: 'switch' }, h('span', {}, 'I can coach others'), coachBox), field('Coaching rate per session (₹)', f.rate),
    field('Bio', f.bio), err, save);
}
