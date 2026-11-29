'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server/app');

let server, base, dir;
const post = async (url, body) => (await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const get = async (url) => (await fetch(base + url)).json();

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-'));
  server = createApp({ dataFile: path.join(dir, 'db.json'), env: {} }).listen(0);
  await new Promise((r) => server.on('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

let userId, draft;

test('serves the SPA and reports AI-key status', async () => {
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /GymSaathi/);
  const h = await get('/api/health');
  assert.equal(h.ok, true);
  assert.equal(h.seededProfiles, 22);
});

test('voice onboarding: parse -> readback -> correction -> confirm -> matches', async () => {
  const r1 = await post('/api/onboarding', { text: 'main naya hoon, Kanpur mein rehta hoon, weight loss chahiye, shaam ko 7 baje gym jaata hoon, budget 500 rupaye' });
  assert.equal(r1.status, 'confirm');
  assert.match(r1.speech, /Kanpur/);
  const r2 = await post('/api/onboarding', { text: 'nahi, budget 800 rupaye hai', stage: 'confirm', draft: r1.draft });
  assert.equal(r2.status, 'confirm');
  assert.equal(r2.draft.budget.amount, 800);
  const r3 = await post('/api/onboarding', { text: 'haan sahi hai', stage: 'confirm', draft: r2.draft });
  assert.equal(r3.status, 'saved');
  assert.ok(r3.matches.length >= 3);
  assert.ok(r3.matches.slice(0, 3).every((m) => m.profile.city === 'Kanpur'));
  userId = r3.user.id; draft = r3.draft;
});

test('missing fields are asked one at a time, bare answers accepted', async () => {
  const a = await post('/api/onboarding', { text: 'I am experienced, 6 years, Gurugram' });
  assert.equal(a.status, 'ask'); assert.equal(a.draft._asking, 'goal');
  const b = await post('/api/onboarding', { text: 'strength', draft: a.draft });
  assert.equal(b.draft._asking, 'time');
  const c = await post('/api/onboarding', { text: '8', draft: b.draft });
  assert.equal(c.draft.time.hour, 20);
  const d = await post('/api/onboarding', { text: '250 rupees per session', draft: c.draft });
  assert.equal(d.status, 'confirm'); assert.equal(d.draft.coachRate, 250);
});

test('unclear onboarding input asks to repeat', async () => {
  const r = await post('/api/onboarding', { text: 'hmm umm' });
  assert.equal(r.status, 'unclear');
});

test('connect to "pehle wale" (mock) and by name', async () => {
  const first = (await get('/api/matches?userId=' + userId)).matches[0];
  const r = await post('/api/command', { userId, text: 'pehle wale se connect karo' });
  assert.equal(r.status, 'connected');
  assert.equal(r.target.id, first.id);
  const again = await post('/api/command', { userId, text: 'पहले वाले से कनेक्ट करो' });
  assert.equal(again.status, 'connected'); assert.match(again.speech, /पहले ही/);
});

test('hands-free logging: workouts, meals, PR, streak, undo', async () => {
  const a = await post('/api/command', { userId, text: 'bench press 40 kilo 10 reps' });
  assert.equal(a.status, 'logged'); assert.equal(a.entries[0].volumeKg, 400); assert.equal(a.summary.streak.current, 1);
  const b = await post('/api/command', { userId, text: 'squat 3 sets 12 reps 60 kg' });
  assert.equal(b.summary.workoutCount, 2);
  const m = await post('/api/command', { userId, text: 'aaj 2 roti dal khaya' });
  assert.equal(m.summary.kcal, 270);
  const pr = await post('/api/command', { userId, text: 'chaalis kilo nahi, pachas kilo bench press 8 reps' });
  assert.equal(pr.pr, true); assert.match(pr.nudge.text, /रिकॉर्ड|PR/);
  const s = await post('/api/command', { userId, text: 'mera streak dikhao' });
  assert.equal(s.intent, 'summary');
  const u = await post('/api/command', { userId, text: 'undo' });
  assert.equal(u.status, 'removed');
});

test('low STT confidence asks before logging; unclear speech asks to repeat', async () => {
  const before = (await get('/api/log?userId=' + userId)).summary.workoutCount;
  const low = await post('/api/command', { userId, text: 'deadlift 80 kg 5 reps', sttConfidence: 0.3 });
  assert.equal(low.status, 'confirm');
  assert.equal((await get('/api/log?userId=' + userId)).summary.workoutCount, before);
  const yes = await post('/api/command', { userId, text: 'haan' });
  assert.equal(yes.status, 'logged');
  assert.equal((await post('/api/command', { userId, text: 'bench press' })).status, 'needs_detail');
  assert.equal((await post('/api/command', { userId, text: 'qwerty asdf' })).status, 'unclear');
});

test('data persists to the JSON file', () => {
  const db = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
  assert.ok(db.users[userId]); assert.ok(db.logs.length >= 3); assert.equal(db.connections.length, 1);
});

test('English profile replies in English', async () => {
  const r = await post('/api/onboarding', { text: 'I live in Bangalore, beginner, want to lose weight, 7 am, budget 800 rupees' });
  assert.equal(r.lang, 'en'); assert.match(r.speech, /Bengaluru/);
});

test('coach profile gets students first and a named matches list', async () => {
  const a = await post('/api/onboarding', { text: "I'm experienced, 5 saal se gym, ₹200 per session coach kar sakta hoon, Kanpur, weight loss, shaam 7 baje" });
  assert.equal(a.status, 'confirm'); assert.match(a.speech, /₹200/);
  const b = await post('/api/onboarding', { text: 'हाँ', stage: 'confirm', draft: a.draft });
  assert.equal(b.status, 'saved');
  assert.equal(b.matches[0].kind, 'student');
  assert.ok(b.matches.every((m) => m.profile.name && m.profile.area));
});
