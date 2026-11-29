'use strict';
/* Login, profile, uploads, feed and likes in local mode, plus Supabase mode against a mocked HTTP layer. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server/app');
const { computeStreak } = require('../server/store');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function boot(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-social-'));
  const server = createApp({ dataFile: path.join(dir, 'db.json'), env: {}, ...opts }).listen(0);
  const ready = new Promise((r) => server.on('listening', r));
  return { dir, server, ready, base: () => `http://127.0.0.1:${server.address().port}` };
}
const call = (base, token) => async (method, url, body, extra = {}) => {
  const headers = { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body && !extra.raw ? { 'content-type': 'application/json' } : {}), ...(extra.headers || {}) };
  const res = await fetch(base + url, { method, headers, body: extra.raw || (body ? JSON.stringify(body) : undefined) });
  let json = null; try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, json };
};

test.describe('local mode', () => {
  let app, A, B, a, b;
  test.before(async () => {
    app = boot(); await app.ready;
    const anon = call(app.base());
    const s1 = await anon('POST', '/api/auth/signup', { username: 'Asha_01', passcode: 'secret1', name: 'Asha' });
    const s2 = await anon('POST', '/api/auth/signup', { username: 'ravi_02', passcode: 'secret2', name: 'Ravi' });
    A = s1.json; B = s2.json; a = call(app.base(), A.token); b = call(app.base(), B.token);
  });
  test.after(() => { app.server.close(); fs.rmSync(app.dir, { recursive: true, force: true }); });

  test('config reports local mode with demo login', async () => {
    const r = await call(app.base())('GET', '/api/config');
    assert.equal(r.json.mode, 'local'); assert.equal(r.json.supabase, null); assert.equal(r.json.local.demo, true);
  });

  test('signup validates and rejects duplicates, login checks the passcode', async () => {
    const anon = call(app.base());
    assert.equal((await anon('POST', '/api/auth/signup', { username: 'x', passcode: 'abcd' })).json.error, 'invalid_username');
    assert.equal((await anon('POST', '/api/auth/signup', { username: 'okname', passcode: '12' })).json.error, 'weak_passcode');
    assert.equal((await anon('POST', '/api/auth/signup', { username: 'asha_01', passcode: 'secret1' })).json.error, 'username_taken');
    assert.equal((await anon('POST', '/api/auth/login', { username: 'asha_01', passcode: 'wrong' })).status, 401);
    const ok = await anon('POST', '/api/auth/login', { username: 'ASHA_01', passcode: 'secret1' });
    assert.equal(ok.status, 200); assert.ok(ok.json.token);
    assert.equal(JSON.stringify(ok.json).includes('hash'), false);
  });

  test('protected routes need a session; /api/me reflects it', async () => {
    const anon = call(app.base());
    assert.equal((await anon('GET', '/api/me')).json.authed, false);
    assert.equal((await anon('POST', '/api/posts', { kind: 'routine', lines: ['squat 3x10'] })).status, 401);
    assert.equal((await anon('POST', '/api/upload', null, { raw: PNG, headers: { 'content-type': 'image/png' } })).status, 401);
    const me = await a('GET', '/api/me');
    assert.equal(me.json.authed, true); assert.equal(me.json.profileComplete, false);
    assert.equal((await a('POST', '/api/posts', { kind: 'routine', lines: ['squat 3x10'] })).status, 404); // profile first
  });

  test('profile create/edit is validated and usernames are unique', async () => {
    const r = await a('PUT', '/api/me', { name: 'Asha K', city: 'Pune', goal: 'strength', level: 'beginner', time: { hour: 7, minute: 30 }, budget: { amount: 600, per: 'month' }, bio: 'Lift heavy', goal2: 'ignored', id: 'hack' });
    assert.equal(r.status, 200); assert.equal(r.json.user.id, A.user.id); assert.equal(r.json.user.city, 'Pune');
    assert.equal((await a('GET', '/api/me')).json.profileComplete, true);
    assert.equal((await a('PUT', '/api/me', { level: 'god' })).status, 400);
    await b('PUT', '/api/me', { name: 'Ravi', city: 'Pune', goal: 'fitness', level: 'experienced', time: { hour: 18, minute: 0 } });
    const clash = await b('PUT', '/api/me', { username: 'asha_01' });
    assert.equal(clash.status, 409); assert.equal(clash.json.error, 'username_taken');
    assert.equal((await b('PUT', '/api/me', { avatarUrl: 'javascript:alert(1)' })).status, 400);
  });

  test('upload accepts images only and serves them back', async () => {
    const bad = await a('POST', '/api/upload', null, { raw: Buffer.from('<svg/>'), headers: { 'content-type': 'image/svg+xml' } });
    assert.equal(bad.status, 415);
    const up = await a('POST', '/api/upload', null, { raw: PNG, headers: { 'content-type': 'image/png' } });
    assert.equal(up.status, 200); assert.match(up.json.url, new RegExp(`^/uploads/${A.user.id}/`));
    const img = await fetch(app.base() + up.json.url);
    assert.equal(img.status, 200); assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
  });

  test('posts: photo, routine, workout; image url must be your own upload', async () => {
    const up = (await a('POST', '/api/upload', null, { raw: PNG, headers: { 'content-type': 'image/png' } })).json.url;
    assert.equal((await a('POST', '/api/posts', { kind: 'photo', caption: 'x' })).json.error, 'image_required');
    assert.equal((await a('POST', '/api/posts', { kind: 'photo', imageUrl: 'https://evil.example/a.png' })).json.error, 'invalid_image');
    assert.equal((await b('POST', '/api/posts', { kind: 'photo', imageUrl: up })).json.error, 'invalid_image'); // someone else's file
    const photo = await a('POST', '/api/posts', { kind: 'photo', caption: 'Leg day', imageUrl: up });
    assert.equal(photo.status, 201); assert.equal(photo.json.post.author.name, 'Asha K');
    const routine = await a('POST', '/api/posts', { kind: 'routine', title: 'Push', lines: ['bench press 4x10 60 kg', 'squat 3 sets 12 reps'] });
    assert.equal(routine.json.post.data.exercises[0].weightKg, 60); assert.equal(routine.json.post.data.exercises[0].sets, 4);
    assert.equal((await a('POST', '/api/posts', { kind: 'routine', lines: [] })).json.error, 'exercises_required');
    assert.equal((await a('POST', '/api/posts', { kind: 'nope' })).status, 400);
    assert.equal((await a('POST', '/api/posts', { kind: 'workout' })).json.error, 'no_workout_today');
    await a('POST', '/api/command', { text: 'bench press 40 kilo 10 reps' });
    const w = await a('POST', '/api/posts', { kind: 'workout', caption: 'Done', minutes: 45 });
    assert.equal(w.status, 201); assert.equal(w.json.post.data.sets, 1); assert.equal(w.json.post.data.entries[0].name, 'Bench Press'); assert.equal(w.json.post.data.minutes, 45);
  });

  test('feed lists real and seeded posts, filters by kind, likes toggle per user', async () => {
    const feed = await b('GET', '/api/feed');
    assert.ok(feed.json.posts.length >= 8);
    assert.ok(feed.json.posts.some((p) => p.author.username === 'asha_01'));
    assert.ok(feed.json.posts.every((p) => p.author && p.author.name));
    const routines = await b('GET', '/api/feed?kind=routine');
    assert.ok(routines.json.posts.length >= 1 && routines.json.posts.every((p) => p.kind === 'routine'));
    const mine = feed.json.posts.find((p) => p.author.username === 'asha_01');
    const l1 = await b('POST', `/api/posts/${mine.id}/like`, {}); assert.deepEqual(l1.json, { liked: true, likes: 1 });
    const l2 = await a('POST', `/api/posts/${mine.id}/like`, {}); assert.equal(l2.json.likes, 2);
    const l3 = await b('POST', `/api/posts/${mine.id}/like`, {}); assert.deepEqual(l3.json, { liked: false, likes: 1 });
    const seeded = feed.json.posts.find((p) => p.id.startsWith('sp'));
    assert.equal((await b('POST', `/api/posts/${seeded.id}/like`, {})).json.liked, true);
    assert.equal((await a('POST', '/api/posts/nope/like', {})).status, 404);
  });

  test('profile page shows stats; only the owner can delete a post', async () => {
    const p = await b('GET', `/api/profile/${A.user.id}`);
    assert.equal(p.json.user.username, 'asha_01'); assert.equal(p.json.stats.posts, 3); assert.equal(p.json.isMe, false);
    assert.equal(JSON.stringify(p.json).includes('passcode'), false);
    const target = p.json.posts[0].id;
    assert.equal((await b('DELETE', `/api/posts/${target}`)).status, 404);
    assert.equal((await a('DELETE', `/api/posts/${target}`)).status, 200);
    assert.equal((await b('GET', `/api/profile/${A.user.id}`)).json.stats.posts, 2);
  });

  test('demo account is ready to use and logout ends the session', async () => {
    const anon = call(app.base());
    const d = await anon('POST', '/api/auth/demo');
    const me = await call(app.base(), d.json.token)('GET', '/api/me');
    assert.equal(me.json.profileComplete, true); assert.equal(me.json.user.username, 'demo');
    assert.equal((await anon('POST', '/api/auth/demo')).status, 200); // idempotent
    await call(app.base(), d.json.token)('POST', '/api/auth/logout', {});
    assert.equal((await call(app.base(), d.json.token)('GET', '/api/me')).json.authed, false);
  });

  test('legacy anonymous flow still works without an account', async () => {
    const r = await call(app.base())('POST', '/api/onboarding', { userId: 'guest_1', text: 'main naya hoon, Kanpur, weight loss, shaam 7 baje, budget 500 rupaye' });
    const r2 = await call(app.base())('POST', '/api/onboarding', { userId: 'guest_1', text: 'haan sahi hai', stage: 'confirm', draft: r.json.draft });
    assert.equal(r2.json.status, 'saved');
  });
});

test('computeStreak counts consecutive logged days', () => {
  const logs = ['2026-11-27', '2026-11-28', '2026-11-29'].map((day) => ({ day, type: 'workout' }));
  assert.equal(computeStreak(logs, '2026-11-29').current, 3);
  assert.equal(computeStreak(logs, '2026-12-02').current, 0);
});


test.describe('demo data flag and walkthrough', () => {
  let on, off, onT, offT;
  const mkUser = async (app, name) => {
    const anon = call(app.base());
    const r = await anon('POST', '/api/auth/signup', { username: name, passcode: 'pass1234', name });
    const c = call(app.base(), r.json.token);
    await c('PUT', '/api/me', { city: 'Kanpur', goal: 'fitness', level: 'beginner', time: { hour: 19, minute: 0 }, budget: { amount: 500, per: 'month' } });
    return c;
  };
  test.before(async () => {
    on = boot(); off = boot({ env: { DEMO_DATA: 'false' } });
    await Promise.all([on.ready, off.ready]);
    onT = await mkUser(on, 'walker_on'); offT = await mkUser(off, 'walker_off');
  });
  test.after(() => { for (const a of [on, off]) { a.server.close(); fs.rmSync(a.dir, { recursive: true, force: true }); } });

  test('local mode shows a clearly flagged demo community by default', async () => {
    assert.equal((await call(on.base())('GET', '/api/config')).json.demoData, true);
    const feed = (await onT('GET', '/api/feed')).json.posts;
    assert.ok(feed.length >= 8 && feed.every((p) => p.demo === true));
    const m = (await onT('GET', '/api/matches')).json.matches;
    assert.ok(m.length >= 3 && m.every((x) => x.demo === true));
    assert.equal((await call(on.base())('POST', '/api/auth/demo', {})).status, 200);
  });

  test('DEMO_DATA=false starts empty: no fake feed, matches, profiles or demo login', async () => {
    assert.equal((await call(off.base())('GET', '/api/config')).json.demoData, false);
    assert.deepEqual((await offT('GET', '/api/feed')).json.posts, []);
    const m = await offT('GET', '/api/matches');
    assert.deepEqual(m.json.matches, []); assert.match(m.json.speech, /Invite|बुलाइए/);
    assert.equal((await offT('GET', '/api/profile/s01')).status, 404);
    assert.equal((await call(off.base())('POST', '/api/auth/demo', {})).status, 404);
    assert.equal((await call(off.base())('GET', '/api/health')).json.seededProfiles, 0);
  });

  test('two real users match each other when demo data is off', async () => {
    const other = await mkUser(off, 'walker_two');
    const m = (await offT('GET', '/api/matches')).json.matches;
    assert.equal(m.length, 1); assert.equal(m[0].profile.username, 'walker_two'); assert.equal(m[0].demo, false);
    assert.equal((await other('GET', '/api/matches')).json.matches[0].profile.username, 'walker_off');
  });

  test('walkthrough state is per user, validated, resettable', async () => {
    assert.equal((await call(on.base())('GET', '/api/walkthrough')).status, 401);
    assert.deepEqual((await onT('GET', '/api/me')).json.walkthrough, {});
    const a = await onT('POST', '/api/walkthrough', { seen: ['feed', 'mic', 'bogus'] });
    assert.deepEqual(a.json.walkthrough, { feed: true, mic: true });
    assert.deepEqual((await onT('GET', '/api/me')).json.walkthrough, { feed: true, mic: true });
    const other = await mkUser(on, 'walker_x');
    assert.deepEqual((await other('GET', '/api/walkthrough')).json.walkthrough, {});
    const all = await onT('POST', '/api/walkthrough', { skipAll: true });
    assert.ok(['feed', 'match', 'log', 'profile', 'mic', 'tour'].every((k) => all.json.walkthrough[k] === true));
    assert.deepEqual((await onT('POST', '/api/walkthrough', { reset: true })).json.walkthrough, {});
    assert.deepEqual((await onT('GET', '/api/me')).json.walkthrough, {});
  });

  test('profile completeness suggests what to add and rises as it is filled', async () => {
    const before = (await onT('GET', '/api/me')).json.completeness;
    assert.ok(before.missing.some((i) => i.key === 'avatar') && before.percent < 100);
    await onT('PUT', '/api/me', { bio: 'Lift and chai', gym: 'Iron House', area: 'Kakadeo' });
    const after = (await onT('GET', '/api/me')).json.completeness;
    assert.ok(after.percent > before.percent); assert.ok(!after.missing.some((i) => i.key === 'bio'));
  });
});

test.describe('supabase mode (mocked HTTP)', () => {
  const calls = [];
  const USER = '11111111-1111-1111-1111-111111111111';
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const u = String(url); const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
    if (u.endsWith('/auth/v1/settings')) return json({ external: { email: true, google: true } });
    if (u.endsWith('/auth/v1/user')) return init.headers.authorization === 'Bearer good' ? json({ id: USER, email: 'a@b.co', user_metadata: { full_name: 'Test User' } }) : json({ msg: 'bad' }, 401);
    if (u.includes('/rest/v1/profiles') && init.method === 'GET') return json([]);
    return json([]);
  };
  let app;
  test.before(async () => {
    app = boot({ env: { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon-key' }, fetchImpl }); await app.ready;
  });
  test.after(() => { app.server.close(); fs.rmSync(app.dir, { recursive: true, force: true }); });

  test('config switches to supabase mode, exposes only the anon key and enabled providers', async () => {
    const r = await call(app.base())('GET', '/api/config');
    assert.equal(r.json.mode, 'supabase'); assert.equal(r.json.supabase.anonKey, 'anon-key');
    assert.deepEqual(r.json.providers, { email: true, google: true });
    assert.equal(JSON.stringify(r.json).includes('service'), false);
    assert.equal(r.json.demoData, false);
  });

  test('supabase mode never serves demo data, even if DEMO_DATA=true', async () => {
    const mark = calls.length;
    const sb = boot({ env: { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'k', DEMO_DATA: 'true' }, fetchImpl }); await sb.ready;
    try {
      assert.equal(sb.server.listening, true);
      assert.deepEqual((await call(sb.base())('GET', '/api/feed')).json.posts, []);
      assert.equal((await call(sb.base())('GET', '/api/profile/s01')).status, 404);
      assert.equal((await call(sb.base())('GET', '/api/config')).json.demoData, false);
      assert.equal((await call(sb.base())('GET', '/api/health')).json.seededProfiles, 0);
    } finally { calls.length = mark; sb.server.close(); fs.rmSync(sb.dir, { recursive: true, force: true }); }
  });

  test('local credential endpoints are disabled; tokens are verified with Supabase', async () => {
    assert.equal((await call(app.base())('POST', '/api/auth/demo', {})).status, 404);
    assert.equal((await call(app.base(), 'bad')('GET', '/api/me')).json.authed, false);
    const me = await call(app.base(), 'good')('GET', '/api/me');
    assert.equal(me.json.authed, true); assert.equal(me.json.profileComplete, false); assert.equal(me.json.suggest.name, 'Test User');
  });

  test('data calls carry the user JWT (so RLS applies) and never a service key', async () => {
    const r = await call(app.base(), 'good')('GET', '/api/feed');
    assert.equal(r.status, 200);
    const rest = calls.filter((c) => c.url.includes('/rest/v1/'));
    assert.ok(rest.length > 0);
    for (const c of rest) { assert.equal(c.init.headers.authorization, 'Bearer good'); assert.equal(c.init.headers.apikey, 'anon-key'); }
  });
});
