'use strict';
const { editDistance } = require('./text');

const SESSIONS_PER_MONTH = 3; // assumption used to turn a monthly budget into a per-session ceiling
const RELATED_GOALS = { muscle_gain: ['strength'], strength: ['muscle_gain'], fitness: ['weight_loss'], weight_loss: ['fitness'] };

/** Highest per-session fee (INR) a seeker can afford. */
function maxRate(budget) {
  if (!budget || !budget.amount) return null;
  return budget.per === 'session' ? budget.amount : Math.round(budget.amount / SESSIONS_PER_MONTH);
}

const hourDist = (a, b) => Math.abs(a.hour - b.hour);

function timeScore(a, b) {
  if (!a || !b) return 0.5;
  const d = hourDist(a, b);
  return d <= 1 ? 1 : d <= 2 ? 0.7 : d <= 4 ? 0.35 : 0;
}

function goalScore(a, b) {
  if (!a || !b) return 0.4;
  if (a === b) return 1;
  return (RELATED_GOALS[a] || []).includes(b) ? 0.55 : 0.15;
}

const sameText = (a, b) => !!a && !!b && editDistance(a.toLowerCase(), b.toLowerCase()) <= 1;

/**
 * Rank community members for `user`.
 * Seekers (beginners) are matched with peer coaches they can afford and with fellow beginners as gym buddies.
 * Coaches (experienced / intermediate who offer coaching) are matched with nearby beginners as students.
 */
function rankMatches(user, pool, limit = 5) {
  const seeker = user.level === 'beginner';
  const out = [];
  for (const c of pool) {
    if (c.id === user.id) continue;
    const candidateIsSeeker = c.level === 'beginner';
    let kind;
    if (seeker) kind = c.offersCoaching ? 'coach' : 'buddy';
    else kind = candidateIsSeeker ? 'student' : 'peer';
    if (kind === 'buddy' && c.level === 'experienced') continue;

    const sameCity = sameText(user.city, c.city);
    if (!sameCity && !(kind === 'coach' && c.online)) continue; // different city only for online coaches
    const reasons = [];
    let cityPts = 0;
    if (sameCity) {
      cityPts = sameText(user.area, c.area) ? 1 : 0.8;
      reasons.push(cityPts === 1 ? 'same_area' : 'same_city');
    } else { cityPts = 0.25; reasons.push('online'); }

    const tPts = timeScore(user.time, c.time);
    if (tPts >= 1) reasons.push('same_time'); else if (tPts >= 0.7) reasons.push('close_time');
    const gPts = goalScore(user.goal, c.goal);
    if (gPts === 1) reasons.push('same_goal'); else if (gPts >= 0.55) reasons.push('related_goal');

    let bPts = 0.6;
    if (kind === 'coach') {
      const cap = maxRate(user.budget);
      if (cap != null && c.coachRate != null) {
        bPts = c.coachRate <= cap ? 1 : Math.max(0, 1 - (c.coachRate - cap) / Math.max(cap, 1));
        reasons.push(c.coachRate <= cap ? 'in_budget' : 'above_budget');
      }
    } else if (kind === 'buddy' || kind === 'peer') { bPts = 1; reasons.push('free'); }
    else if (kind === 'student') {
      const cap = maxRate(c.budget);
      if (cap != null && user.coachRate != null) {
        bPts = user.coachRate <= cap ? 1 : Math.max(0, 1 - (user.coachRate - cap) / Math.max(cap, 1));
        reasons.push(user.coachRate <= cap ? 'in_budget' : 'above_budget');
      }
    }

    const qPts = c.rating ? c.rating / 5 : 0.6;
    if (c.rating >= 4.7 && kind === 'coach') reasons.push('top_rated');
    let score = 30 * cityPts + 20 * tPts + 20 * gPts + 20 * bPts + 10 * qPts;
    if (kind === 'coach' || kind === 'student') score += 4; // the product's core promise: peer coaching
    if (kind === 'peer') score *= 0.85; // coaches see students first, other coaches second
    out.push({ id: c.id, kind, score: Math.round(Math.min(score, 100)), reasons, profile: c });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

module.exports = { rankMatches, maxRate, SESSIONS_PER_MONTH };
