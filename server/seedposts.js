'use strict';
/** Demo feed content from the seeded community, so a new install never shows an empty feed. */
const SEED = require('./seed');

const R = (name, sets, reps, weightKg) => ({ name, sets, reps, weightKg, label: `${name}, ${sets} x ${reps}${weightKg ? `, ${weightKg} kg` : ''}` });
const POSTS = [
  { id: 'sp01', by: 's01', kind: 'photo', ageH: 2, caption: 'Leg day done. Kakadeo gym me aaj bheed kam thi, squats me naya PR 120 kg!', imageUrl: '/seed/legday.svg', tag: 'Strength' },
  { id: 'sp02', by: 's02', kind: 'routine', ageH: 5, caption: 'Fat loss ke liye meri 30 minute ki morning routine. Beginners try karo.', data: { title: 'Morning Fat Burn', minutes: 30, exercises: [R('Burpees', 3, 12), R('Lunges', 3, 15), R('Plank', 3, 1), R('Skipping', 4, 50)] }, tag: 'Cardio' },
  { id: 'sp03', by: 's14', kind: 'workout', ageH: 9, caption: 'Push day. Slow reps, full range. Form pehle, weight baad me.', data: { volumeKg: 6420, sets: 14, streak: 12, entries: [R('Bench Press', 4, 8, 80), R('Shoulder Press', 3, 10, 40), R('Tricep Pushdown', 3, 12, 30)] }, tag: 'Muscle' },
  { id: 'sp04', by: 's07', kind: 'photo', ageH: 14, caption: 'Deadlift Thursday. Hip hinge seekhna hai to DM karo, ₹250 per session.', imageUrl: '/seed/deadlift.svg', tag: 'Strength' },
  { id: 'sp05', by: 's03', kind: 'routine', ageH: 20, caption: 'Shaam 7 baje wali batch ka plan. Ghar ka khana + 4 din weights.', data: { title: 'Evening Lean Plan', minutes: 45, exercises: [R('Squat', 3, 12, 40), R('Row', 3, 12, 30), R('Bench Press', 3, 10, 30), R('Crunches', 3, 20)] }, tag: 'Weight loss' },
  { id: 'sp06', by: 's08', kind: 'workout', ageH: 26, caption: 'Pehla hafta complete! Subah 7 baje ka gym ab habit ban raha hai.', data: { volumeKg: 1860, sets: 9, streak: 5, entries: [R('Squat', 3, 12, 25), R('Lat Pulldown', 3, 10, 30), R('Plank', 3, 1)] }, tag: 'Beginner' },
  { id: 'sp07', by: 's10', kind: 'photo', ageH: 31, caption: 'Meal prep Sunday: dal, chawal, paneer aur 6 ande. 140g protein done.', imageUrl: '/seed/mealprep.svg', tag: 'Nutrition' },
  { id: 'sp08', by: 's13', kind: 'routine', ageH: 40, caption: 'Women-friendly full body routine, 40 minutes, sirf dumbbells.', data: { title: 'Dumbbell Full Body', minutes: 40, exercises: [R('Squat', 4, 12, 12), R('Shoulder Press', 3, 12, 8), R('Row', 3, 12, 10), R('Plank', 3, 1)] }, tag: 'Muscle' },
];

/** Posts shaped like the repo's, with relative timestamps and an author object. */
function seedPosts(now = Date.now()) {
  return POSTS.map((p) => {
    const a = SEED.find((s) => s.id === p.by);
    return {
      id: p.id, userId: a.id, kind: p.kind, caption: p.caption, imageUrl: p.imageUrl || null, data: p.data || {}, tag: p.tag,
      createdAt: new Date(now - p.ageH * 3600000).toISOString(), likes: 3 + (p.ageH * 7) % 23, liked: false, seeded: true,
      authorRow: { id: a.id, name: a.name, username: a.name.toLowerCase().replace(/\W+/g, '_'), avatarUrl: null, level: a.level, city: a.city, isCoach: a.offersCoaching },
    };
  });
}

module.exports = { seedPosts };
