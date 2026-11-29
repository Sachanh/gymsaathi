/* Feed: cards for photo / routine / workout posts, likes, composer. */
import { h, icon, avatar, timeAgo, LABEL, toast, openSheet, sheetHead, shrinkImage, clear } from './ui.js';
import { api, state } from './state.js';
import { dictate } from './voice.js';
import { art, tilt, emptyState, openInvite, burst } from './art.js';

const FILTERS = [['', 'All', 'home'], ['photo', 'Photos', 'image'], ['routine', 'Routines', 'list'], ['workout', 'Workouts', 'dumbbell']];

export function authorLine(a) { return [a.username ? '@' + a.username : null, a.city].filter(Boolean).join(' · '); }

export function postCard(p, { onOpenAuthor, onDeleted } = {}) {
  const a = p.author || {};
  const mine = state.me && p.userId === state.me.id;
  const head = h('div', { class: 'post-head' },
    h('button', { class: 'round-btn', style: 'width:auto;height:auto;background:none;box-shadow:none;padding:0', onclick: () => onOpenAuthor && onOpenAuthor(a.id), 'aria-label': 'Open profile' }, avatar(a, 'sm')),
    h('div', { class: 'who' }, h('b', {}, a.name || 'Member'), h('small', {}, [authorLine(a), timeAgo(p.createdAt)].filter(Boolean).join(' · '))),
    p.demo ? h('span', { class: 'tag demo', title: 'Sample post from the demo community' }, 'Demo') : null,
    h('span', { class: 'tag' }, { photo: 'Photo', routine: 'Routine', workout: 'Workout' }[p.kind]),
    mine ? h('button', { class: 'round-btn', style: 'width:34px;height:34px', 'aria-label': 'Delete post', onclick: async () => {
      if (!confirm('Delete this post?')) return;
      try { await api('/api/posts/' + p.id, { method: 'DELETE' }); toast('Post deleted'); onDeleted && onDeleted(p.id); } catch { toast('Could not delete'); }
    } }, icon('trash')) : null);

  let body;
  if (p.kind === 'photo') body = h('img', { class: 'post-img', src: p.imageUrl, alt: p.caption || 'Workout photo', loading: 'lazy' });
  else if (p.kind === 'routine') body = routineBody(p);
  else body = workoutBody(p);

  const likeBtn = h('button', { class: 'like' + (p.liked ? ' on' : ''), 'aria-pressed': String(!!p.liked) }, icon('heart'), h('span', {}, String(p.likes)));
  likeBtn.onclick = async () => {
    if (likeBtn.disabled) return; likeBtn.disabled = true;
    try { const r = await api(`/api/posts/${p.id}/like`, { method: 'POST', body: {} }); p.liked = r.liked; p.likes = r.likes; likeBtn.classList.toggle('on', r.liked); if (r.liked) burst(likeBtn.querySelector('svg'), ['♥', '♥', '✦']); likeBtn.setAttribute('aria-pressed', String(r.liked)); likeBtn.lastChild.textContent = String(r.likes); }
    catch { toast('Could not like that'); }
    likeBtn.disabled = false;
  };
  const card = h('article', { class: 'card', 'data-post': p.id }, head, body,
    p.kind !== 'routine' && p.caption ? h('p', { class: 'caption' }, p.caption) : null,
    h('div', { class: 'actions' }, likeBtn));
  return card;
}

function routineBody(p) {
  const d = p.data || {}; const ex = d.exercises || [];
  const list = h('ul', { class: 'ex-list', hidden: true }, ex.map((e) => h('li', {}, h('span', {}, e.name), h('em', {}, (e.sets && e.reps ? `${e.sets} x ${e.reps}` : e.reps ? `${e.reps} reps` : '') + (e.weightKg ? ` @ ${e.weightKg} kg` : '')))));
  const desc = ex.slice(0, 3).map((e) => e.name).join(', ') + (ex.length > 3 ? ` +${ex.length - 3} more` : '');
  const card = h('div', {},
    h('div', { class: 'plan' },
      h('div', { class: 'art' }, icon('list')),
      h('div', {}, h('span', { class: 'tag soft' }, 'Routine'), h('h3', {}, d.title || 'My Routine'), h('p', {}, p.caption || desc),
        h('div', { class: 'meta' }, h('span', {}, icon('clock'), d.minutes ? `${d.minutes} min` : `${ex.length} exercises`), h('span', {}, icon('dumbbell'), `${ex.length} moves`)))),
    list);
  card.firstChild.style.cursor = 'pointer';
  card.firstChild.onclick = () => { list.hidden = !list.hidden; };
  return card;
}

function workoutBody(p) {
  const d = p.data || {};
  return h('div', {},
    h('div', { class: 'stat-row' },
      h('div', { class: 'stat' }, h('b', {}, String(Math.round(d.volumeKg || 0))), h('small', {}, 'kg moved')),
      h('div', { class: 'stat' }, h('b', {}, String(d.sets || 0)), h('small', {}, 'sets')),
      h('div', { class: 'stat' }, h('b', {}, String(d.streak || 0)), h('small', {}, 'day streak'))),
    h('ul', { class: 'ex-list' }, (d.entries || []).slice(0, 6).map((e) => h('li', {}, h('span', {}, e.label || e.name), e.pr ? h('em', {}, 'PR') : null))));
}

export function renderFeed(root, { openAuthor, openComposer }) {
  let kind = '';
  const pills = h('div', { class: 'pills' });
  const list = h('div');
  const drawPills = () => pills.replaceChildren(...FILTERS.map(([k, label, ic]) => h('button', { class: 'pill' + (kind === k ? ' on' : ''), onclick: () => { kind = k; drawPills(); load(); } }, icon(ic), label)));
  async function load() {
    list.replaceChildren(h('div', { class: 'spinner' }));
    try {
      const r = await api('/api/feed' + (kind ? '?kind=' + kind : ''));
      clear(list);
      if (!r.posts.length) list.append(emptyState({
        img: 'share', title: kind ? 'Nothing in this filter yet' : 'The feed is waiting for you',
        body: kind ? 'Share one and it will show up here.' : 'No posts yet. Share your first workout, routine or gym selfie, and invite your gym friends so they can cheer you on.',
        actions: [h('button', { class: 'btn sm', onclick: () => openComposer(kind || 'photo', load) }, icon('camera'), 'Share first post'), h('button', { class: 'btn white sm', onclick: openInvite }, icon('users'), 'Invite friends')] }));
      let i = 0;
      for (const p of r.posts) { const c = postCard(p, { onOpenAuthor: openAuthor, onDeleted: (id) => list.querySelector(`[data-post="${id}"]`)?.remove() }); c.style.setProperty('--i', String(Math.min(i++, 7))); list.append(c); }
    } catch { list.replaceChildren(h('div', { class: 'empty card' }, 'Could not load the feed. Pull to retry.')); }
  }
  const quick = (k, label, ic) => h('button', { class: 'pill', onclick: () => openComposer(k, load) }, icon(ic), label);
  const hero = tilt(h('div', { class: 'card hero-card' },
    art('dumbbell', 'hero-art float'),
    h('div', { class: 'hero-copy' }, h('span', { class: 'tag soft' }, 'Share'), h('h3', {}, 'What did you train today?'),
      h('div', { class: 'composer-row' }, quick('photo', 'Photo', 'camera'), quick('routine', 'Routine', 'list'), quick('workout', 'Workout', 'dumbbell')))));
  const demoNote = state.config && state.config.demoData ? h('div', { class: 'demo-note' }, h('span', { class: 'tag demo' }, 'Demo'), ' Sample community so the app is not empty. Real members show up here too.') : null;
  root.append(h('h1', { class: 'hero' }, 'See What Your Crew', h('b', {}, 'Is Lifting')), hero, demoNote || '', pills,
    h('div', { class: 'section' }, h('h2', {}, 'Fresh From The Crew'), h('button', { class: 'link', onclick: openInvite }, 'Invite +')), list);
  drawPills(); load();
  return { reload: load };
}

export async function openComposer(initialKind, done) {
  let kind = initialKind || 'photo', blob = null;
  const holder = h('div');
  const sheet = openSheet(holder, { full: true });
  const caption = h('textarea', { class: 'input', placeholder: 'Say something about it', maxlength: 600 });
  const title = h('input', { class: 'input', placeholder: 'Routine name, e.g. Push Day', maxlength: 60 });
  const lines = h('textarea', { class: 'input', style: 'min-height:130px', placeholder: 'One exercise per line\nBench press 4x10 60 kg\nSquat 3 sets 12 reps\nPlank 5 minutes' });
  const mins = h('input', { class: 'input', type: 'number', min: 1, max: 300, placeholder: 'Minutes (optional)' });
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const preview = h('div');
  const err = h('div', { class: 'err', role: 'alert' });
  const post = h('button', { class: 'btn block', type: 'button' }, 'Share to feed');
  const mk = (ta) => { const b = h('button', { class: 'pill', type: 'button', style: 'margin-top:8px' }, icon('mic'), 'Speak it'); b.onclick = dictate(ta, () => state.me.language || 'hi', (on) => b.classList.toggle('on', on)); return b; };
  let todayBox = h('div');

  file.onchange = async () => {
    if (!file.files[0]) return;
    try { blob = await shrinkImage(file.files[0]); } catch { err.textContent = 'That image could not be read.'; return; }
    preview.replaceChildren(h('img', { class: 'preview-img', src: URL.createObjectURL(blob), alt: 'Preview' }));
  };

  async function draw() {
    err.textContent = '';
    const seg = h('div', { class: 'pills', style: 'margin-bottom:12px' }, ...[['photo', 'Photo', 'camera'], ['routine', 'Routine', 'list'], ['workout', 'Workout', 'dumbbell']].map(([k, l, ic]) => h('button', { class: 'pill' + (kind === k ? ' on' : ''), type: 'button', onclick: () => { kind = k; draw(); } }, icon(ic), l)));
    const parts = [sheetHead('New post', sheet.close), h('h1', { class: 'hero', style: 'font-size:26px' }, 'Share Your', h('b', {}, 'Grind')), seg];
    if (kind === 'photo') parts.push(preview, h('button', { class: 'dropzone', type: 'button', onclick: () => file.click() }, icon('camera'), blob ? 'Change photo' : 'Add a photo'), file, h('label', { class: 'field' }, h('span', {}, 'Caption'), caption), mk(caption));
    if (kind === 'routine') parts.push(h('label', { class: 'field' }, h('span', {}, 'Name'), title), h('label', { class: 'field' }, h('span', {}, 'Exercises'), lines), mk(lines), h('label', { class: 'field', style: 'margin-top:12px' }, h('span', {}, 'Duration'), mins), h('label', { class: 'field' }, h('span', {}, 'Caption'), caption));
    if (kind === 'workout') {
      parts.push(todayBox, h('label', { class: 'field' }, h('span', {}, 'Duration'), mins), h('label', { class: 'field' }, h('span', {}, 'Caption'), caption), mk(caption));
      loadToday();
    }
    parts.push(err, post);
    clear(holder).append(...parts);
  }
  async function loadToday() {
    todayBox.replaceChildren(h('div', { class: 'spinner' }));
    try {
      const { summary } = await api('/api/log');
      todayBox.replaceChildren(summary.workouts.length
        ? h('div', { class: 'card', style: 'box-shadow:none;background:#faf7f2' }, h('b', {}, `Today: ${summary.workouts.length} exercises, ${summary.sets} sets`), h('ul', { class: 'ex-list' }, summary.workouts.map((w) => h('li', {}, h('span', {}, w.label || w.name), w.pr ? h('em', {}, 'PR') : null))))
        : h('div', { class: 'card', style: 'box-shadow:none;background:#faf7f2' }, 'No workout logged today. Tap the mic and say "bench press 40 kilo 10 reps", then come back.'));
    } catch { todayBox.replaceChildren(); }
  }

  post.onclick = async () => {
    err.textContent = ''; post.disabled = true;
    try {
      const b = { kind, caption: caption.value };
      if (kind === 'photo') {
        if (!blob) throw Object.assign(new Error(), { data: { message: 'Pick a photo first' } });
        const up = await api('/api/upload', { raw: blob, type: 'image/jpeg' }); b.imageUrl = up.url;
      }
      if (kind === 'routine') { b.title = title.value; b.lines = lines.value.split('\n'); if (mins.value) b.minutes = Number(mins.value); }
      if (kind === 'workout' && mins.value) b.minutes = Number(mins.value);
      await api('/api/posts', { body: b });
      toast('Posted to the feed'); sheet.close(); done && done();
    } catch (e) { err.textContent = (e.data && e.data.message) || 'Could not post. Try again.'; }
    post.disabled = false;
  };
  draw();
}
