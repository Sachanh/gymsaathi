'use strict';
/**
 * Optional LLM assist. The app is fully functional without it: when no key is configured every
 * function returns null and the rule-based parsers are used on their own.
 */
const GOALS = ['weight_loss', 'muscle_gain', 'strength', 'fitness'];
const LEVELS = ['beginner', 'intermediate', 'experienced'];

function provider(env = process.env) {
  if (env.OPENAI_API_KEY) return { name: 'openai', key: env.OPENAI_API_KEY, url: 'https://api.openai.com/v1/chat/completions', model: env.OPENAI_MODEL || 'gpt-4o-mini' };
  if (env.GROQ_API_KEY) return { name: 'groq', key: env.GROQ_API_KEY, url: 'https://api.groq.com/openai/v1/chat/completions', model: env.GROQ_MODEL || 'llama-3.3-70b-versatile' };
  return null;
}

async function chatJson(system, user, { env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 7000 } = {}) {
  const p = provider(env);
  if (!p) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(p.url, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
      body: JSON.stringify({ model: p.model, temperature: 0, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
    const data = await res.json();
    return JSON.parse(data.choices[0].message.content);
  } catch (e) {
    console.warn('[llm] falling back to rules:', e.message);
    return null;
  } finally { clearTimeout(timer); }
}

const PROFILE_PROMPT = `You extract a gym profile from a Hindi/Hinglish/English utterance spoken by an Indian user.
Return ONLY JSON with any of these keys (omit what is not stated): level (beginner|intermediate|experienced), city, area, goal (weight_loss|muscle_gain|strength|fitness),
time {hour 0-23, minute}, budget {amount number INR, per "month"|"session"}, coachRate (INR per session, only if the user offers coaching), offersCoaching (boolean), name.`;
const LOG_PROMPT = `You convert a Hindi/Hinglish/English gym or food log sentence into JSON:
{"workouts":[{"name":string,"sets":number,"reps":number,"weightKg":number,"minutes":number,"km":number}],
 "meal":{"items":[{"name":string,"qty":number,"kcal":number,"protein":number}]}}
Omit unknown numbers. Convert Hindi number words to digits (chaalis=40, das=10). Return {} if nothing loggable.`;

const num = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : undefined);

function cleanProfile(o) {
  if (!o || typeof o !== 'object') return null;
  const out = {};
  if (LEVELS.includes(o.level)) out.level = o.level;
  if (typeof o.city === 'string' && o.city.length < 40) out.city = o.city;
  if (typeof o.area === 'string' && o.area.length < 40) out.area = o.area;
  if (GOALS.includes(o.goal)) out.goal = o.goal;
  if (o.time && num(o.time.hour) !== undefined && o.time.hour < 24) out.time = { hour: Math.round(o.time.hour), minute: Math.round(num(o.time.minute) || 0) };
  if (o.budget && num(o.budget.amount)) out.budget = { amount: o.budget.amount, per: o.budget.per === 'session' ? 'session' : 'month' };
  if (num(o.coachRate)) { out.coachRate = o.coachRate; out.offersCoaching = true; }
  if (typeof o.name === 'string' && o.name.length < 30) out.name = o.name;
  return out;
}

async function extractProfile(text, opts) {
  return cleanProfile(await chatJson(PROFILE_PROMPT, text, opts));
}

async function extractLog(text, opts) {
  const o = await chatJson(LOG_PROMPT, text, opts);
  if (!o) return null;
  const entries = (Array.isArray(o.workouts) ? o.workouts : []).filter((w) => typeof w.name === 'string').map((w) => {
    const e = { type: 'workout', exerciseId: w.name.toLowerCase().replace(/\W+/g, '_'), name: w.name, sets: num(w.sets), reps: num(w.reps), weightKg: num(w.weightKg), minutes: num(w.minutes), km: num(w.km) };
    e.volumeKg = e.reps && e.weightKg ? Math.round((e.sets || 1) * e.reps * e.weightKg) : 0;
    e.complete = ['sets', 'reps', 'weightKg', 'minutes', 'km'].some((k) => e[k] !== undefined);
    return e;
  }).filter((e) => e.complete);
  let meal = null;
  if (o.meal && Array.isArray(o.meal.items) && o.meal.items.length) {
    const items = o.meal.items.map((i) => ({ id: String(i.name).toLowerCase(), name: String(i.name), qty: num(i.qty) || 1, unit: 'pc', kcal: Math.round(num(i.kcal) || 0), protein: Math.round((num(i.protein) || 0) * 10) / 10 }));
    meal = { type: 'meal', mealType: 'meal', items, waterGlasses: 0, kcal: items.reduce((s, i) => s + i.kcal, 0), protein: Math.round(items.reduce((s, i) => s + i.protein, 0) * 10) / 10 };
  }
  return entries.length || meal ? { entries, meal } : null;
}

module.exports = { provider, extractProfile, extractLog, cleanProfile };
