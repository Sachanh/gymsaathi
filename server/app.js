'use strict';
const path = require('path');
const express = require('express');
const { Store } = require('./store');
const SEED = require('./seed');
const { prep, canon } = require('./text');
const { parseProfile, mergeDraft, missingFields, classifyReply } = require('./onboarding');
const { parseLog, describe, describeMeal } = require('./workout');
const { rankMatches } = require('./matcher');
const { M, REASON, say } = require('./i18n');
const { summarize, bestWeight, chooseNudge } = require('./logbook');
const llm = require('./llm');

const LOW_STT = 0.5; // browser speech-recognition confidence below this => ask before saving a log

function createApp({ dataFile, llmClient = llm } = {}) {
  const store = new Store(dataFile);
  const app = express();
  app.use(express.json({ limit: '50kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const clean = (s) => String(s || '').slice(0, 400);
  const pool = () => [...SEED, ...store.allUsers().filter((u) => u.level && u.city && u.time).map((u) => ({
    ...u, name: u.name || `Member ${u.id.slice(-4)}`, area: u.area || u.city, offersCoaching: u.offersCoaching || !!u.coachRate,
  }))];
  const langOf = (u) => (u && u.language === 'en' ? 'en' : 'hi');
  const out = (msg, lang) => ({ speech: say(msg, lang), lang });

  // ---------- matching ----------
  function publicMatch(m, lang) {
    const p = m.profile;
    return {
      id: m.id, kind: m.kind, score: m.score, reasons: m.reasons,
      reasonText: m.reasons.filter((r) => REASON[r]).map((r) => REASON[r][lang]),
      profile: { id: p.id, name: p.name, level: p.level, city: p.city, area: p.area, goal: p.goal, time: p.time, coachRate: p.coachRate, budget: p.budget, rating: p.rating, sessions: p.sessions, years: p.years, online: p.online, bio: p.bio },
    };
  }

  function matchesFor(user) {
    const lang = langOf(user);
    const ranked = rankMatches(user, pool(), 5);
    store.saveUser({ id: user.id, lastMatches: ranked.map((m) => m.id) });
    const top = ranked.slice(0, 3);
    if (!top.length) return { matches: [], ...out(M.noMatches(), lang) };
    const lines = top.map((m, i) => M.matchLine(i + 1, m, lang));
    const speech = [say(M.matchesIntro(top.length), lang), ...lines, say(M.connectPrompt(), lang)].join(' ');
    return { matches: ranked.map((m) => publicMatch(m, lang)), speech, lang };
  }

  // ---------- onboarding ----------
  const bareFallback = (field, text, rom) => {
    const num = text.match(/\b(\d{1,5})\b/);
    if (field === 'time' && num && Number(num[1]) <= 23) { const h = Number(num[1]); return { time: { hour: h >= 1 && h <= 9 ? h + 12 : h, minute: 0 } }; }
    if (field === 'money' && num) return { budget: { amount: Number(num[1]), per: 'month' } };
    if (field === 'city' && /^[a-z]{3,20}$/.test(rom)) return { city: rom[0].toUpperCase() + rom.slice(1) };
    return {};
  };

  async function onboarding(body) {
    const text = clean(body.text).trim();
    const stage = body.stage === 'confirm' ? 'confirm' : 'collect';
    let draft = body.draft && typeof body.draft === 'object' ? { ...body.draft } : {};
    const lang0 = draft.language || 'hi';
    if (!text) return { status: 'ask', draft, expectReply: true, ...out(M.greeting(), lang0) };

    const { rom, text: ntext } = prep(text);
    let parsed = parseProfile(text);
    let aiUsed = false;
    const keys = (o) => Object.keys(o).filter((k) => k !== 'language');

    // Optional LLM fills in what the rules could not find (never overrides rule results).
    if (llm.provider() && stage === 'collect' && missingFields(mergeDraft(draft, parsed).draft).length) {
      const extra = await llmClient.extractProfile(text);
      if (extra) { for (const k of Object.keys(extra)) if (parsed[k] === undefined) { parsed[k] = extra[k]; aiUsed = true; } }
    }
    // Bare answers to the question we just asked ("7", "Delhi", "500").
    if (draft._asking && !keys(parsed).some((k) => (draft._asking === 'money' ? ['budget', 'coachRate'] : [draft._asking]).includes(k))) {
      const cls = classifyReply(text);
      if (cls.skip) draft.skipped = [...(draft.skipped || []), draft._asking];
      else parsed = { ...bareFallback(draft._asking, ntext, rom), ...parsed };
    }
    // "200 rupaye per session" answered to a coach: that is a rate, not a budget.
    if (draft.level && draft.level !== 'beginner' && !parsed.level && parsed.budget && !/budget|bajat|bajt/.test(rom)) {
      parsed.coachRate = parsed.budget.amount; parsed.offersCoaching = true; delete parsed.budget;
    }

    const { draft: merged, changed } = mergeDraft(draft, parsed);
    if (body.lang === 'en' || body.lang === 'hi') merged.language = body.lang; // explicit toggle in the UI wins
    const lang = merged.language;

    if (stage === 'confirm') {
      if (changed.length) {
        delete merged._asking;
        return { status: 'confirm', draft: merged, changed, expectReply: true, speech: `${say(M.corrected(), lang)} ${say(M.readback(merged), lang)}`, lang, aiUsed };
      }
      const cls = classifyReply(text);
      if (cls.yes) {
        const { _asking, skipped, ...profile } = merged;
        const user = store.saveUser({ ...profile, id: body.userId, name: profile.name || null, createdAt: new Date().toISOString() });
        const found = matchesFor(user);
        return { status: 'saved', user, draft: merged, ...found, speech: say(M.saved(user), lang), matchesSpeech: found.speech, expectReply: true, lang };
      }
      if (cls.no) return { status: 'confirm', draft: merged, expectReply: true, ...out(M.askWrong(), lang) };
      return { status: 'unclear', draft: merged, expectReply: true, ...out(M.unclear(), lang) };
    }

    if (!changed.length && !(merged.skipped || []).length && !draft._asking) {
      return { status: 'unclear', draft: merged, expectReply: true, ...out(M.unclear(), lang) };
    }
    if (!changed.length && draft._asking && (merged.skipped || []).length === (draft.skipped || []).length) {
      return { status: 'unclear', draft: merged, expectReply: true, ...out(M.unclear(), lang) };
    }
    const missing = missingFields(merged);
    if (missing.length) {
      merged._asking = missing[0];
      return { status: 'ask', draft: merged, changed, expectReply: true, aiUsed, ...out(M.ask(missing[0], merged.level), lang) };
    }
    delete merged._asking;
    return { status: 'confirm', draft: merged, changed, expectReply: true, aiUsed, ...out(M.readback(merged), lang) };
  }

  // ---------- connect ----------
  const ORDINALS = [
    [0, /\bp[ae]h?[ae]?l[eai]\b|\bfirst\b|\b1st\b|\btop\b|\bpahla\b|\b1\b/],
    [1, /\bdusr[eai]\b|\bdoosr[eai]\b|\bsecond\b|\b2nd\b|\b2\b/],
    [2, /\bt[ei]+sr[eai]\b|\bthird\b|\b3rd\b|\b3\b/],
  ];

  function connect(user, text) {
    const lang = langOf(user);
    const ids = user.lastMatches || [];
    if (!ids.length) return { intent: 'connect', status: 'no_matches', expectReply: true, ...out(M.needMatchesFirst(), lang) };
    const { text: nt } = prep(text);
    const pooled = pool();
    let target = null;
    for (const id of ids.slice(0, 5)) { // by name
      const p = pooled.find((x) => x.id === id);
      if (p && p.name.toLowerCase().split(' ').some((part) => part.length > 2 && nt.split(' ').some((w) => canon(w) === canon(part)))) target = p;
    }
    if (!target) for (const [idx, re] of ORDINALS) if (re.test(nt) && ids[idx]) { target = pooled.find((x) => x.id === ids[idx]); break; }
    if (!target) return { intent: 'connect', status: 'ambiguous', expectReply: true, ...out(M.whichOne(), lang) };
    const conn = store.addConnection(user.id, target.id);
    return { intent: 'connect', status: 'connected', connection: conn, target: publicMatch({ id: target.id, kind: 'peer', score: 0, reasons: [], profile: target }, lang).profile, expectReply: false, ...out(M.connected(target, conn.duplicate), lang) };
  }

  // ---------- logging ----------
  async function logTurn(user, text, stt) {
    const lang = langOf(user);
    let r = parseLog(text);
    let aiUsed = false;
    if (!r.recognized && !r.incomplete.length && llm.provider()) {
      const extra = await llmClient.extractLog(text);
      if (extra) { r = { ...r, entries: extra.entries, meal: extra.meal, recognized: extra.entries.length + (extra.meal ? 1 : 0), confidence: 0.7 }; aiUsed = true; }
    }
    if (!r.recognized) {
      if (r.incomplete.length) {
        const ex = r.incomplete[0];
        return { intent: 'log', status: 'needs_detail', expectReply: true, aiUsed, ...out(M.needDetail(describe(ex, lang)), lang) };
      }
      const msg = stt != null && stt < LOW_STT ? M.lowConfidence(text) : M.unclear();
      return { intent: 'log', status: 'unclear', transcript: text, expectReply: true, aiUsed, ...out(msg, lang) };
    }
    const describeAll = (l) => [...r.entries.map((e) => describe(e, l)), ...(r.meal ? [describeMeal(r.meal, l)] : [])].join('; ');
    if ((stt != null && stt < LOW_STT) || r.confidence < 0.6) {
      store.saveUser({ id: user.id, pending: { entries: r.entries, meal: r.meal } });
      return { intent: 'log', status: 'confirm', pending: { entries: r.entries, meal: r.meal }, expectReply: true, aiUsed, ...out(M.confirmLog(describeAll(lang)), lang) };
    }
    return commitLog(user, r.entries, r.meal, aiUsed);
  }

  function commitLog(user, entries, meal, aiUsed = false) {
    const lang = langOf(user);
    const priorWorkouts = store.userLogs(user.id).filter((l) => l.type === 'workout').length;
    let pr = null;
    const toSave = entries.map((e) => {
      const { complete, guessed, ...rest } = e;
      const prev = rest.weightKg ? bestWeight(store, user.id, rest.exerciseId) : 0;
      const isPr = !!(rest.weightKg && prev && rest.weightKg > prev);
      if (isPr) pr = rest;
      return { ...rest, pr: isPr, label: describe(rest, lang) };
    });
    if (meal) toSave.push({ ...meal, label: describeMeal(meal, lang) });
    const saved = store.addLogs(user.id, toSave);
    store.saveUser({ id: user.id, pending: null });
    const summary = summarize(store, user.id);
    const descs = (l) => entries.map((e) => describe(e, l));
    const nudge = chooseNudge({ lang, pr: !!pr, firstEver: priorWorkouts === 0 && entries.length > 0, streak: summary.streak.current, meal: !!meal && !entries.length, protein: summary.protein, seed: store.userLogs(user.id).length });
    const body = entries.length
      ? say(M.logged(descs(lang), summary), lang)
      : say(M.loggedMeal(describeMeal(meal, lang), summary), lang);
    const mealPart = entries.length && meal ? ` ${say(M.loggedMeal(describeMeal(meal, lang), summary), lang)}` : '';
    return { intent: 'log', status: 'logged', entries: saved, summary, nudge, pr: !!pr, aiUsed, expectReply: false, speech: `${body}${mealPart} ${nudge.text}`, lang };
  }

  function undoLast(user) {
    const lang = langOf(user);
    const last = store.lastLog(user.id);
    if (!last) return { intent: 'undo', status: 'empty', ...out(M.nothingToUndo(), lang) };
    store.removeLog(user.id, last.id);
    const d = last.type === 'workout' ? describe(last, lang) : describeMeal(last, lang);
    return { intent: 'undo', status: 'removed', summary: summarize(store, user.id), ...out(M.undone(d), lang) };
  }

  async function command(body) {
    const user = store.getUser(body.userId);
    if (!user) return { status: 404, body: { error: 'unknown user' } };
    const text = clean(body.text).trim();
    const stt = typeof body.sttConfidence === 'number' ? body.sttConfidence : null;
    const lang = langOf(user);
    if (!text) return { body: { intent: 'none', status: 'unclear', expectReply: true, ...out(M.unclear(), lang) } };
    const { rom, text: nt } = prep(text);

    if (user.pending) { // a low-confidence log is waiting for yes/no
      const cls = classifyReply(text);
      const p = user.pending;
      if (cls.yes) return { body: commitLog(user, p.entries, p.meal) };
      if (cls.no) { store.saveUser({ id: user.id, pending: null }); return { body: { intent: 'log', status: 'discarded', expectReply: true, ...out(M.discarded(), lang) } }; }
      store.saveUser({ id: user.id, pending: null });
    }
    if (/\b(?:undo|hatao|hata do|hatado|delete|remove|cancel)\b|galat\s+(?:log|entry)|last entry|pichla/.test(rom)) return { body: undoLast(user) };
    if (/connect|kanekt|jodo|jodiye|judna|contact|request|bhejo|message/.test(rom)) return { body: connect(user, text) };
    const wantsMatches = /\bmatch|saathi|buddy|\bcoach|\bdost\b|partner|suggest|recommend|dhundo|dhoondo|\bfind\b|\bshow\b.*\b(?:people|trainer)|trainer/.test(rom);
    const logRead = parseLog(text);
    if (wantsMatches && !logRead.recognized) return { body: { intent: 'matches', status: 'ok', expectReply: true, ...matchesFor(user) } };
    if ((logRead.recognized || logRead.incomplete.length) || !/streak|summary|today|aaj ka|log dikhao|history|progress|status|kitna/.test(rom)) {
      const r = await logTurn(user, text, stt);
      if (r.status !== 'unclear' || !/streak|summary|today|log/.test(rom)) return { body: r };
    }
    const s = summarize(store, user.id);
    return { body: { intent: 'summary', status: 'ok', summary: s, expectReply: false, ...out(M.summary(s), lang) } };
  }

  // ---------- routes ----------
  const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => { console.error(e); res.status(500).json({ error: 'server_error', speech: say(M.unclear(), 'hi') }); });

  app.get('/api/health', (req, res) => {
    const p = llm.provider();
    res.json({ ok: true, llm: { enabled: !!p, provider: p ? p.name : null, note: p ? null : 'AI key not set - using built-in Hinglish parser' }, users: store.allUsers().length, seededProfiles: SEED.length });
  });
  app.get('/api/users/:id', (req, res) => {
    const u = store.getUser(req.params.id);
    if (!u) return res.status(404).json({ error: 'unknown user' });
    const { pending, ...pub } = u;
    res.json({ user: pub, ...out(M.welcomeBack(u), langOf(u)) });
  });
  app.post('/api/onboarding', wrap(async (req, res) => res.json(await onboarding(req.body || {}))));
  app.get('/api/matches', wrap((req, res) => {
    const u = store.getUser(req.query.userId);
    if (!u) return res.status(404).json({ error: 'unknown user' });
    res.json(matchesFor(u));
  }));
  app.post('/api/connect', wrap((req, res) => {
    const u = store.getUser(req.body.userId);
    const target = u && pool().find((p) => p.id === req.body.matchId);
    if (!u || !target) return res.status(404).json({ error: 'unknown user or match' });
    const conn = store.addConnection(u.id, target.id);
    res.json({ status: 'connected', connection: conn, ...out(M.connected(target, conn.duplicate), langOf(u)) });
  }));
  app.post('/api/language', wrap((req, res) => {
    const u = store.getUser(req.body.userId);
    if (!u) return res.status(404).json({ error: 'unknown user' });
    const language = req.body.language === 'en' ? 'en' : 'hi';
    const saved = store.saveUser({ id: u.id, language });
    res.json({ language: saved.language, ...out(M.welcomeBack(saved), language) });
  }));
  app.post('/api/command', wrap(async (req, res) => {
    const r = await command(req.body || {});
    res.status(r.status || 200).json(r.body);
  }));
  app.get('/api/log', wrap((req, res) => {
    const u = store.getUser(req.query.userId);
    if (!u) return res.status(404).json({ error: 'unknown user' });
    res.json({ summary: summarize(store, u.id), ...out(M.summary(summarize(store, u.id)), langOf(u)) });
  }));
  app.delete('/api/log/:id', wrap((req, res) => {
    const gone = store.removeLog(req.query.userId, req.params.id);
    if (!gone) return res.status(404).json({ error: 'not found' });
    res.json({ removed: gone.id, summary: summarize(store, req.query.userId) });
  }));
  // Debug/dev helper: see exactly what the rule-based parsers extract.
  app.post('/api/parse', (req, res) => {
    const text = clean(req.body && req.body.text);
    const kind = req.body && req.body.kind === 'log' ? 'log' : 'profile';
    if (kind === 'profile') return res.json({ kind, text, normalized: prep(text).text, parsed: parseProfile(text) });
    const r = parseLog(text);
    res.json({ kind, text, normalized: r.text, entries: r.entries, incomplete: r.incomplete, meal: r.meal, confidence: r.confidence });
  });
  app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

  app.store = store;
  return app;
}

module.exports = { createApp };
