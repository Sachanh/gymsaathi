'use strict';
const { NUDGES, pick } = require('./i18n');
const { dayOf, computeStreak } = require('./store');

/** Aggregate one day of logs (default: today, IST) for a user. */
async function summarize(repo, userId, day = dayOf(new Date())) {
  const all = await repo.userLogs(userId);
  const logs = all.filter((l) => l.day === day);
  const workouts = logs.filter((l) => l.type === 'workout');
  const meals = logs.filter((l) => l.type === 'meal' || l.type === 'water');
  return {
    day,
    workouts,
    meals,
    workoutCount: workouts.length,
    sets: workouts.reduce((s, w) => s + (w.sets || 0), 0),
    volumeKg: workouts.reduce((s, w) => s + (w.volumeKg || 0), 0),
    kcal: meals.reduce((s, m) => s + (m.kcal || 0), 0),
    protein: Math.round(meals.reduce((s, m) => s + (m.protein || 0), 0) * 10) / 10,
    waterGlasses: meals.reduce((s, m) => s + (m.waterGlasses || 0), 0),
    streak: computeStreak(all, day),
  };
}

/** Previous best weight for an exercise (to flag personal records). */
const bestWeight = (logs, exerciseId) => logs.filter((l) => l.type === 'workout' && l.exerciseId === exerciseId && l.weightKg)
  .reduce((m, l) => Math.max(m, l.weightKg), 0);

function chooseNudge({ lang, pr, firstEver, streak, meal, protein, seed }) {
  const key = pr ? 'pr' : firstEver ? 'first' : streak >= 7 && streak % 7 === 0 ? 'streak7' : streak === 3 ? 'streak3'
    : meal ? (protein < 15 ? 'protein' : 'meal') : 'generic';
  const pool = NUDGES[key][lang === 'en' ? 'en' : 'hi'];
  return { key, text: pick(pool, seed) };
}

module.exports = { summarize, bestWeight, chooseNudge };
