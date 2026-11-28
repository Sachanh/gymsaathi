'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { prep } = require('../server/text');
const { parseProfile, mergeDraft, missingFields, classifyReply } = require('../server/onboarding');
const { parseLog } = require('../server/workout');
const { rankMatches } = require('../server/matcher');
const SEED = require('../server/seed');

test('Hindi number words become digits (Roman and Devanagari)', () => {
  assert.equal(prep('chaalis kilo').text, '40 kilo');
  assert.equal(prep('das reps').text, '10 reps');
  assert.equal(prep('paanch sau rupaye').text, '500 rupaye');
  assert.equal(prep('dedh sau').text, '150');
  assert.equal(prep('twenty five kg').text, '25 kg');
  assert.equal(prep('पैंतालीस').text, '45');
  assert.equal(prep('पचास साठ अस्सी').text, '50 60 80');
});

test('beginner onboarding utterance (Hinglish)', () => {
  const p = parseProfile('main naya hoon, Kanpur mein rehta hoon, weight loss chahiye, shaam ko 7 baje gym jaata hoon, budget 500 rupaye');
  assert.equal(p.level, 'beginner');
  assert.equal(p.city, 'Kanpur');
  assert.equal(p.goal, 'weight_loss');
  assert.deepEqual(p.time, { hour: 19, minute: 0 });
  assert.deepEqual(p.budget, { amount: 500, per: 'month' });
  assert.equal(p.language, 'hi');
});

test('experienced coach utterance', () => {
  const p = parseProfile("I'm experienced, 5 saal se gym, ₹200 per session coach kar sakta hoon");
  assert.equal(p.level, 'experienced');
  assert.equal(p.years, 5);
  assert.equal(p.coachRate, 200);
  assert.equal(p.offersCoaching, true);
  assert.equal(p.budget, undefined);
});

test('Devanagari speech-to-text output', () => {
  const p = parseProfile('मैं नया हूँ, दिल्ली में रहता हूँ, वज़न घटाना है, सुबह 6 बजे, बजट पाँच सौ रुपये');
  assert.equal(p.level, 'beginner'); assert.equal(p.city, 'Delhi'); assert.equal(p.goal, 'weight_loss');
  assert.equal(p.time.hour, 6); assert.equal(p.budget.amount, 500);
});

test('English-only utterance and unknown city', () => {
  const p = parseProfile('I live in Bangalore, beginner, want to lose weight, 7 am, budget 800 rupees');
  assert.equal(p.city, 'Bengaluru'); assert.equal(p.time.hour, 7); assert.equal(p.language, 'en');
  assert.equal(parseProfile('main Jhansi mein rehta hoon').city, 'Jhansi');
});

test('draft merging asks for the next missing field and supports corrections', () => {
  let { draft } = mergeDraft({}, parseProfile('main naya hoon, Kanpur, fitness chahiye'));
  assert.deepEqual(missingFields(draft), ['time', 'money']);
  ({ draft } = mergeDraft(draft, parseProfile('7 baje, budget 400')));
  assert.deepEqual(missingFields(draft), []);
  const r = mergeDraft(draft, parseProfile('nahi city Delhi hai'));
  assert.deepEqual(r.changed, ['city']);
});

test('yes / no / skip classification', () => {
  assert.ok(classifyReply('haan sahi hai').yes);
  assert.ok(classifyReply('हाँ').yes);
  assert.ok(classifyReply('nahi galat hai').no);
  assert.ok(classifyReply('skip karo').skip);
});

test('workout logging variants', () => {
  const a = parseLog('bench press 40 kilo 10 reps').entries[0];
  assert.deepEqual([a.exerciseId, a.weightKg, a.reps], ['bench_press', 40, 10]);
  const b = parseLog('squat 3 sets 12 reps 60 kg').entries[0];
  assert.deepEqual([b.exerciseId, b.sets, b.reps, b.weightKg, b.volumeKg], ['squat', 3, 12, 60, 2160]);
  const c = parseLog('chaalis kilo bench press das reps').entries[0];
  assert.deepEqual([c.weightKg, c.reps], [40, 10]);
  const d = parseLog('चालीस किलो बेंच प्रेस दस रेप्स').entries[0];
  assert.deepEqual([d.exerciseId, d.weightKg, d.reps], ['bench_press', 40, 10]);
  assert.equal(parseLog('deadlift 3x8 80 kg').entries[0].sets, 3);
  assert.equal(parseLog('bench press 40 kilo 10 reps aur squat 3 sets 12 reps 60 kg').entries.length, 2);
  assert.equal(parseLog('plank 2 minute').entries[0].minutes, 2);
});

test('meals, protein and water', () => {
  const m = parseLog('aaj 2 roti dal khaya').meal;
  assert.deepEqual(m.items.map((i) => [i.id, i.qty]), [['roti', 2], ['dal', 1]]);
  assert.equal(m.kcal, 270);
  assert.equal(parseLog('200 gram chicken khaya').meal.protein, 62);
  assert.equal(parseLog('2 glass paani piya').meal.waterGlasses, 2);
});

test('low-confidence / incomplete input is not silently logged', () => {
  const none = parseLog('blah blah');
  assert.equal(none.recognized, 0); assert.equal(none.confidence, 0);
  const partial = parseLog('bench press');
  assert.equal(partial.recognized, 0); assert.equal(partial.incomplete.length, 1);
  assert.ok(parseLog('bench press 10 40').confidence < 0.6); // ambiguous order -> confirm first
});

test('matcher ranks same-city, same-time, in-budget coaches first', () => {
  const me = { id: 'me', level: 'beginner', city: 'Kanpur', area: 'Kakadeo', goal: 'weight_loss', time: { hour: 19, minute: 0 }, budget: { amount: 500, per: 'month' } };
  const top = rankMatches(me, SEED, 3);
  assert.equal(top.length, 3);
  assert.ok(top.every((m) => m.profile.city === 'Kanpur'));
  assert.ok(top[0].score >= top[1].score && top[1].score >= top[2].score);
  assert.ok(top.some((m) => m.kind === 'coach'));
  const coach = { id: 'c', level: 'experienced', city: 'Kanpur', goal: 'weight_loss', time: { hour: 19, minute: 0 }, coachRate: 150 };
  assert.ok(rankMatches(coach, SEED, 3).every((m) => m.kind === 'student' || m.kind === 'peer'));
});
