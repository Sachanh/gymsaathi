'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const { Store } = require('./store');
const SEED = require('./seed');
const { prep } = require('./text');
const { parseProfile } = require('./onboarding');
const { parseLog, describe } = require('./workout');
const { M, say } = require('./i18n');
const { summarize } = require('./logbook');
const { createAssistant } = require('./assistant');
const { LocalRepo } = require('./repo/local');
const { SupabaseRepo } = require('./repo/supabase');
const { LocalAuth, SupabaseAuth, rateLimiter, USERNAME_RE } = require('./auth');
const { seedPosts } = require('./seedposts');
const llm = require('./llm');

const GOALS = ['weight_loss', 'muscle_gain', 'strength', 'fitness'];
const LEVELS = ['beginner', 'intermediate', 'experienced'];
const KINDS = ['photo', 'routine', 'workout'];
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
const num = (v, lo, hi) => (typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : undefined);

/** Whitelist-validate editable profile fields; returns only what is valid. */
function cleanProfile(b, repo, userId) {
  const f = {};
  const set = (k, v) => { if (v !== undefined && v !== '') f[k] = v; };
  if ('name' in b) set('name', str(b.name, 40));
  if ('username' in b) { const u = str(b.username, 24); if (u && USERNAME_RE.test(u.toLowerCase())) f.username = u.toLowerCase(); }
  if ('city' in b) set('city', str(b.city, 40));
  if ('area' in b) set('area', str(b.area, 40));
  if ('gym' in b) set('gym', str(b.gym, 60));
  if ('bio' in b) f.bio = str(b.bio, 280) || '';
  if (GOALS.includes(b.goal)) f.goal = b.goal;
  if (LEVELS.includes(b.level)) f.level = b.level;
  if (['hi', 'en'].includes(b.language)) f.language = b.language;
  if (typeof b.offersCoaching === 'boolean') f.offersCoaching = b.offersCoaching;
  if (b.time && num(b.time.hour, 0, 23) !== undefined) f.time = { hour: Math.floor(b.time.hour), minute: Math.floor(num(b.time.minute, 0, 59) || 0) };
  if (b.budget && num(b.budget.amount, 0, 100000) !== undefined) f.budget = { amount: Math.round(b.budget.amount), per: b.budget.per === 'session' ? 'session' : 'month' };
  if (b.budget === null) f.budget = null;
  if (num(b.coachRate, 0, 10000) !== undefined) f.coachRate = Math.round(b.coachRate);
  if (b.coachRate === null) f.coachRate = null;
  if (num(b.years, 0, 60) !== undefined) f.years = b.years;
  if (typeof b.avatarUrl === 'string' && b.avatarUrl && (repo.isOwnUpload(b.avatarUrl, userId) || /^https:\/\/[^\s"'<>]{4,300}$/.test(b.avatarUrl))) f.avatarUrl = b.avatarUrl;
  if (b.avatarUrl === null) f.avatarUrl = null;
  return f;
}

/** What would make this profile feel finished? Shown as a friendly checklist, never blocks anything. */
const completeness = (u) => {
  const items = [
    ['avatar', 'Add a profile photo', !!u.avatarUrl], ['bio', 'Write a short bio', !!(u.bio && u.bio.trim())],
    ['gym', 'Add your gym', !!u.gym], ['area', 'Add your area', !!u.area], ['money', 'Set a budget or coaching rate', !!(u.budget || u.coachRate)],
  ];
  const done = items.filter((i) => i[2]).length;
  return { percent: Math.round(((done + 3) / (items.length + 3)) * 100), missing: items.filter((i) => !i[2]).map(([key, label]) => ({ key, label })) };
};
const WALK_KEYS = ['feed', 'match', 'log', 'profile', 'mic', 'tour'];

const publicUser = (u) => { if (!u) return null; const { lastMatches, pending, guest, hidden, ...pub } = u; return pub; };
const publicAuthor = (u) => ({ id: u.id, name: u.name || 'Member', username: u.username || null, avatarUrl: u.avatarUrl || null, level: u.level || null, city: u.city || null, isCoach: !!(u.offersCoaching || u.coachRate) });

function createApp({ dataFile, llmClient = llm, env = process.env, fetchImpl } = {}) {
  const sbUrl = env.SUPABASE_URL, sbKey = env.SUPABASE_ANON_KEY;
  const supabaseMode = !!(sbUrl && sbKey);
  // Demo community (fake profiles + posts) exists only in local mode, so judges' `docker compose up` is not empty.
  // Supabase mode never shows it. Set DEMO_DATA=false to start local mode empty too.
  const demo = !supabaseMode && !/^(false|0|off|no)$/i.test(String(env.DEMO_DATA ?? 'true').trim());
  const store = new Store(dataFile);
  const uploadDir = path.join(dataFile ? path.dirname(dataFile) : fs.mkdtempSync(path.join(os.tmpdir(), 'gs-up-')), 'uploads');
  const localRepo = new LocalRepo(store, { uploadDir });
  const localAuth = new LocalAuth(store);
  const sbAuth = supabaseMode ? new SupabaseAuth({ url: sbUrl, anonKey: sbKey, fetchImpl }) : null;
  const assistant = createAssistant({ llmClient, demo });
  const seedLikes = new Map(); // seeded demo posts: likes live in memory only

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));
  app.use('/uploads', (req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); }, express.static(uploadDir, { maxAge: '7d', fallthrough: false }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
    console.error(e);
    if (e.code === 'username_taken') return res.status(409).json({ error: 'username_taken', message: 'That username is taken' });
    return res.status(e.status && e.status < 500 ? e.status : 500).json({ error: 'server_error', message: 'Something went wrong', speech: say(M.unclear(), 'hi') });
  });

  /** Who is calling? Bearer token first; in local mode, legacy anonymous guest ids still work (tests, curl). */
  async function identify(req) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    const token = m ? m[1] : null;
    if (supabaseMode) {
      const u = await sbAuth.verify(token);
      return u ? { userId: u.id, token, email: u.email, meta: u.meta } : { token: null };
    }
    const uid = localAuth.userIdFor(token);
    if (uid) return { userId: uid, token };
    const gid = (req.body && req.body.userId) || req.query.userId;
    const g = gid && store.getUser(gid);
    return g && g.guest ? { userId: gid, guest: true } : {};
  }
  const repoFor = (ctx) => (supabaseMode ? new SupabaseRepo({ url: sbUrl, anonKey: sbKey, token: ctx.token, fetchImpl }) : localRepo);

  /** Resolve caller + repo + profile, answering 401/404 itself when something is missing. */
  async function session(req, res, { needProfile = true } = {}) {
    const ctx = await identify(req);
    if (!ctx.userId) { res.status(401).json({ error: 'auth_required', message: 'Please sign in' }); return null; }
    const repo = repoFor(ctx);
    const user = await repo.getProfile(ctx.userId);
    if (needProfile && !(user && user.level)) { res.status(404).json({ error: 'profile_required', message: 'Create your profile first' }); return null; }
    return { ctx, repo, user, uid: ctx.userId };
  }

  // ---------- post presentation ----------
  async function presentPosts(repo, posts, viewerId) {
    const authors = new Map();
    const view = [];
    for (const p of posts) {
      let author = p.authorRow;
      if (!author) {
        if (!authors.has(p.userId)) authors.set(p.userId, await repo.getProfile(p.userId));
        const u = authors.get(p.userId);
        author = u ? publicAuthor(u) : { id: p.userId, name: 'Member' };
      }
      const { authorRow, ...rest } = p;
      const set = seedLikes.get(p.id);
      view.push({ ...rest, demo: !!p.seeded, author, likes: p.likes + (p.seeded && set ? set.size : 0), liked: p.seeded ? !!(set && viewerId && set.has(viewerId)) : p.liked });
    }
    return view;
  }

  async function buildFeed(repo, { viewerId, authorId, kind, limit = 30 }) {
    const real = await repo.listPosts({ authorId, viewerId, limit });
    const seeded = !demo ? [] : seedPosts().filter((p) => (!authorId || p.userId === authorId));
    const all = [...real, ...seeded].filter((p) => !kind || p.kind === kind)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
    return presentPosts(repo, all, viewerId);
  }

  // ---------- routes ----------
  app.get('/api/health', (req, res) => {
    const p = llm.provider();
    res.json({ ok: true, mode: supabaseMode ? 'supabase' : 'local', llm: { enabled: !!p, provider: p ? p.name : null, note: p ? null : 'AI key not set, using built-in Hinglish parser' }, users: store.allUsers().length, seededProfiles: demo ? SEED.length : 0, demoData: demo });
  });

  app.get('/api/config', wrap(async (req, res) => {
    const p = llm.provider();
    res.json({
      mode: supabaseMode ? 'supabase' : 'local',
      demoData: demo,
      supabase: supabaseMode ? { url: sbUrl, anonKey: sbKey } : null,
      providers: supabaseMode ? await sbAuth.providers() : { email: false, google: false },
      local: supabaseMode ? null : { demo },
      llm: { enabled: !!p, provider: p ? p.name : null },
    });
  }));

  // Local auth (disabled in Supabase mode, where Supabase Auth owns identity).
  const limiter = rateLimiter();
  const localOnly = (req, res, next) => (supabaseMode ? res.status(404).json({ error: 'not_found' }) : next());
  const authReply = (res, r) => (r.error ? res.status(r.error === 'bad_credentials' ? 401 : 400).json(r) : res.json({ token: r.token, user: publicUser(r.user) }));
  app.post('/api/auth/signup', localOnly, limiter, (req, res) => authReply(res, localAuth.signup(req.body || {})));
  app.post('/api/auth/login', localOnly, limiter, (req, res) => authReply(res, localAuth.login(req.body || {})));
  app.post('/api/auth/demo', localOnly, (req, res, next) => (demo ? next() : res.status(404).json({ error: 'not_found' })), limiter, (req, res) => authReply(res, localAuth.demo()));
  app.post('/api/auth/logout', localOnly, (req, res) => { const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''); if (m) localAuth.logout(m[1]); res.json({ ok: true }); });

  app.get('/api/me', wrap(async (req, res) => {
    const ctx = await identify(req);
    if (!ctx.userId) return res.json({ authed: false, mode: supabaseMode ? 'supabase' : 'local' });
    const repo = repoFor(ctx);
    const user = await repo.getProfile(ctx.userId);
    const complete = !!(user && user.level);
    res.json({
      authed: true, mode: supabaseMode ? 'supabase' : 'local', email: ctx.email || null,
      user: user ? publicUser(user) : null, profileComplete: complete,
      suggest: { name: (ctx.meta && (ctx.meta.full_name || ctx.meta.name)) || (ctx.email ? ctx.email.split('@')[0] : null), avatarUrl: (ctx.meta && (ctx.meta.avatar_url || ctx.meta.picture)) || null },
      stats: complete ? { ...(await repo.profileStats(ctx.userId)), streak: (await summarize(repo, ctx.userId)).streak } : null,
      walkthrough: complete ? (await repo.getState(ctx.userId)).walkthrough : {},
      completeness: complete ? completeness(user) : null,
      demoData: demo,
    });
  }));

  async function saveProfileFor(ctx, repo, fields) {
    const existing = await repo.getProfile(ctx.userId);
    const suggestName = (ctx.meta && (ctx.meta.full_name || ctx.meta.name)) || (ctx.email ? ctx.email.split('@')[0] : null);
    const f = { ...fields };
    if (!existing || !existing.name) f.name = f.name || suggestName || 'Gym Saathi';
    if (!existing && !f.avatarUrl && ctx.meta && (ctx.meta.avatar_url || ctx.meta.picture) && /^https:\/\//.test(ctx.meta.avatar_url || ctx.meta.picture)) f.avatarUrl = ctx.meta.avatar_url || ctx.meta.picture;
    if (!(existing && existing.username) && !f.username) {
      const base = (f.name || suggestName || 'saathi').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 16) || 'saathi';
      for (let i = 0; i < 4; i++) {
        f.username = `${base}${Math.floor(100 + Math.random() * 900)}`;
        try { return await repo.saveProfile(ctx.userId, f); } catch (e) { if (e.code !== 'username_taken') throw e; }
      }
    }
    return repo.saveProfile(ctx.userId, f);
  }

  app.put('/api/me', wrap(async (req, res) => {
    const ctx = await identify(req);
    if (!ctx.userId) return res.status(401).json({ error: 'auth_required', message: 'Please sign in' });
    const repo = repoFor(ctx);
    const fields = cleanProfile(req.body || {}, repo, ctx.userId);
    if (!Object.keys(fields).length) return res.status(400).json({ error: 'nothing_to_update', message: 'No valid fields' });
    res.json({ user: publicUser(await saveProfileFor(ctx, repo, fields)) });
  }));

  /** First-run walkthrough state, stored per signed-in user (seen coach marks). `reset` replays everything. */
  app.get('/api/walkthrough', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    res.json({ walkthrough: (await s.repo.getState(s.uid)).walkthrough, keys: WALK_KEYS });
  }));
  app.post('/api/walkthrough', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    const b = req.body || {};
    let wt = { ...(await s.repo.getState(s.uid)).walkthrough };
    if (b.reset === true) wt = {};
    if (b.skipAll === true) wt = Object.fromEntries(WALK_KEYS.map((k) => [k, true]));
    for (const k of [].concat(b.seen || [])) if (WALK_KEYS.includes(k)) wt[k] = true;
    await s.repo.patchState(s.uid, { walkthrough: wt });
    res.json({ walkthrough: wt });
  }));

  app.post('/api/onboarding', wrap(async (req, res) => {
    const ctx = await identify(req);
    const repo = repoFor(ctx);
    const save = async (profile) => {
      const fields = cleanProfile({ ...profile, offersCoaching: !!profile.offersCoaching }, repo, ctx.userId || '');
      if (ctx.userId) return saveProfileFor(ctx, repo, fields);
      if (supabaseMode) return null; // must sign in first
      return store.saveUser({ ...profile, id: req.body.userId, name: profile.name || null, guest: true, createdAt: new Date().toISOString() });
    };
    res.json(await assistant.onboarding(repo, req.body || {}, { save }));
  }));

  app.get('/api/matches', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    res.json(await assistant.matchesFor(s.repo, s.user));
  }));

  app.post('/api/connect', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    const target = (await assistant.pool(s.repo)).find((p) => p.id === req.body.matchId);
    if (!target) return res.status(404).json({ error: 'unknown match' });
    const conn = await s.repo.addConnection(s.uid, target.id);
    res.json({ status: 'connected', connection: conn, ...assistant.out(M.connected(target, conn.duplicate), assistant.langOf(s.user)) });
  }));

  app.post('/api/command', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    res.json(await assistant.command(s.repo, s.user, req.body || {}));
  }));

  app.get('/api/log', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    const summary = await summarize(s.repo, s.uid);
    res.json({ summary, ...assistant.out(M.summary(summary), assistant.langOf(s.user)) });
  }));

  app.delete('/api/log/:id', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    const gone = await s.repo.removeLog(s.uid, req.params.id);
    if (!gone) return res.status(404).json({ error: 'not found' });
    res.json({ removed: gone.id, summary: await summarize(s.repo, s.uid) });
  }));

  app.post('/api/language', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    const language = req.body.language === 'en' ? 'en' : 'hi';
    const saved = await s.repo.saveProfile(s.uid, { language });
    res.json({ language: saved.language, ...assistant.out(M.welcomeBack(saved), language) });
  }));

  // ---------- media + feed ----------
  app.post('/api/upload', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '4mb' }), wrap(async (req, res) => {
    const ctx = await identify(req);
    if (!ctx.userId) return res.status(401).json({ error: 'auth_required', message: 'Please sign in' });
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(415).json({ error: 'unsupported_image', message: 'Send a JPEG, PNG or WebP image (max 4 MB)' });
    const url = await repoFor(ctx).uploadImage(ctx.userId, req.body, req.headers['content-type']);
    res.json({ url });
  }));

  app.get('/api/feed', wrap(async (req, res) => {
    const ctx = await identify(req);
    const kind = KINDS.includes(req.query.kind) ? req.query.kind : undefined;
    const limit = Math.min(Number(req.query.limit) || 30, 60);
    res.json({ posts: await buildFeed(repoFor(ctx), { viewerId: ctx.userId, authorId: req.query.authorId, kind, limit }) });
  }));

  /** Turn "Bench press 4x10 80kg" lines into structured routine exercises with the Hinglish parser. */
  function parseRoutine(lines) {
    return lines.slice(0, 12).map((l) => String(l).trim().slice(0, 120)).filter(Boolean).map((line) => {
      const r = parseLog(line);
      const e = r.entries[0] || r.incomplete[0];
      return e ? { name: e.name, sets: e.sets, reps: e.reps, weightKg: e.weightKg, minutes: e.minutes, label: describe(e, 'en') } : { name: line, label: line };
    });
  }

  app.post('/api/posts', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    const b = req.body || {};
    if (!KINDS.includes(b.kind)) return res.status(400).json({ error: 'invalid_kind', message: 'kind must be photo, routine or workout' });
    const caption = str(b.caption, 600) || '';
    const post = { kind: b.kind, caption, imageUrl: null, data: {} };
    if (b.imageUrl) {
      if (!s.repo.isOwnUpload(b.imageUrl, s.uid)) return res.status(400).json({ error: 'invalid_image', message: 'Upload the image through the app first' });
      post.imageUrl = b.imageUrl;
    }
    if (b.kind === 'photo' && !post.imageUrl) return res.status(400).json({ error: 'image_required', message: 'Photo posts need a photo' });
    if (b.kind === 'routine') {
      const lines = Array.isArray(b.lines) ? b.lines : String(b.lines || '').split('\n');
      const exercises = parseRoutine(lines);
      if (!exercises.length) return res.status(400).json({ error: 'exercises_required', message: 'Add at least one exercise' });
      post.data = { title: str(b.title, 60) || 'My Routine', minutes: num(b.minutes, 1, 300) || null, exercises };
    }
    if (b.kind === 'workout') {
      const sum = await summarize(s.repo, s.uid);
      if (!sum.workoutCount) return res.status(400).json({ error: 'no_workout_today', message: 'Log a workout today, then share it' });
      post.data = {
        volumeKg: sum.volumeKg, sets: sum.sets, streak: sum.streak.current, minutes: num(b.minutes, 1, 600) || null,
        entries: sum.workouts.map((w) => ({ name: w.name, sets: w.sets, reps: w.reps, weightKg: w.weightKg, minutes: w.minutes, km: w.km, label: w.label, pr: !!w.pr })),
      };
    }
    const id = await s.repo.createPost(s.uid, post);
    res.status(201).json({ post: (await presentPosts(s.repo, [await s.repo.getPost(id, s.uid)], s.uid))[0] });
  }));

  app.delete('/api/posts/:id', wrap(async (req, res) => {
    const s = await session(req, res, { needProfile: false }); if (!s) return;
    if (!(await s.repo.deletePost(s.uid, req.params.id))) return res.status(404).json({ error: 'not found' });
    res.json({ removed: req.params.id });
  }));

  app.post('/api/posts/:id/like', wrap(async (req, res) => {
    const s = await session(req, res); if (!s) return;
    const id = req.params.id;
    if (demo && seedPosts().some((p) => p.id === id)) { // demo content: in-memory likes
      const set = seedLikes.get(id) || new Set(); seedLikes.set(id, set);
      const liked = !set.has(s.uid); if (liked) set.add(s.uid); else set.delete(s.uid);
      const base = seedPosts().find((p) => p.id === id).likes;
      return res.json({ liked, likes: base + set.size });
    }
    if (!(await s.repo.getPost(id, s.uid))) return res.status(404).json({ error: 'not found' });
    res.json(await s.repo.toggleLike(s.uid, id));
  }));

  app.get('/api/profile/:id', wrap(async (req, res) => {
    const ctx = await identify(req);
    const repo = repoFor(ctx);
    const id = req.params.id;
    const seed = demo ? SEED.find((p) => p.id === id) : null;
    const user = seed ? { ...seed } : await repo.getProfile(id);
    if (!user) return res.status(404).json({ error: 'not found' });
    const posts = await buildFeed(repo, { viewerId: ctx.userId, authorId: id, limit: 60 });
    const stats = seed ? { posts: posts.length, likes: posts.reduce((s, p) => s + p.likes, 0) } : await repo.profileStats(id);
    res.json({ user: publicUser(user), stats, posts, isMe: ctx.userId === id });
  }));

  // Debug/dev helper: see exactly what the rule-based parsers extract.
  app.post('/api/parse', (req, res) => {
    const text = String((req.body && req.body.text) || '').slice(0, 400);
    const kind = req.body && req.body.kind === 'log' ? 'log' : 'profile';
    if (kind === 'profile') return res.json({ kind, text, normalized: prep(text).text, parsed: parseProfile(text) });
    const r = parseLog(text);
    res.json({ kind, text, normalized: r.text, entries: r.entries, incomplete: r.incomplete, meal: r.meal, confidence: r.confidence });
  });
  app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

  app.store = store;
  app.mode = supabaseMode ? 'supabase' : 'local';
  app.demo = demo;
  return app;
}

module.exports = { createApp };
