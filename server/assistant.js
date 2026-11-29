'use strict';
/**
 * The voice assistant brain: onboarding conversation, matching, connecting, and hands-free logging.
 * All functions take a `repo` (LocalRepo or SupabaseRepo), so they behave the same in both modes.
 */
const SEED = require('./seed');
const { prep, canon } = require('./text');
const { parseProfile, mergeDraft, missingFields, classifyReply } = require('./onboarding');
const { parseLog, describe, describeMeal } = require('./workout');
const { rankMatches } = require('./matcher');
const { M, REASON, say } = require('./i18n');
const { summarize, bestWeight, chooseNudge } = require('./logbook');
const llm = require('./llm');

const LOW_STT = 0.5; // browser speech-recognition confidence below this => ask before saving a log
const clean = (s) => String(s || '').slice(0, 400);
const langOf = (u) => (u && u.language === 'en' ? 'en' : 'hi');
const out = (msg, lang) => ({ speech: say(msg, lang), lang });

function createAssistant({ llmClient = llm, demo = false } = {}) {
  const pool = async (repo) => [...(demo ? SEED : []), ...(await repo.listProfiles()).filter((u) => u.level && u.city && u.time).map((u) => ({
    ...u, name: u.name || `Member ${String(u.id).slice(-4)}`, area: u.area || u.city, offersCoaching: u.offersCoaching || !!u.coachRate,
  }))];

  function publicMatch(m, lang) {
    const p = m.profile;
    return {
      id: m.id, kind: m.kind, score: m.score, reasons: m.reasons, demo: !!p.seeded,
      reasonText: m.reasons.filter((r) => REASON[r]).map((r) => REASON[r][lang]),
      profile: { id: p.id, name: p.name, username: p.username, avatarUrl: p.avatarUrl, level: p.level, city: p.city, area: p.area, goal: p.goal, time: p.time, coachRate: p.coachRate, budget: p.budget, rating: p.rating, sessions: p.sessions, years: p.years, online: p.online, bio: p.bio },
    };
  }

  async function matchesFor(repo, user) {
    const lang = langOf(user);
    const ranked = rankMatches(user, await pool(repo), 5);
    await repo.patchState(user.id, { lastMatches: ranked.map((m) => m.id) });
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

  /** `save(profile)` is supplied by the HTTP layer (signed-in user, or legacy guest in local mode). */
  async function onboarding(repo, body, { save }) {
    const text = clean(body.text).trim();
    const stage = body.stage === 'confirm' ? 'confirm' : 'collect';
    const draft = body.draft && typeof body.draft === 'object' ? { ...body.draft } : {};
    const lang0 = draft.language || 'hi';
    if (!text) return { status: 'ask', draft, expectReply: true, ...out(M.greeting(), lang0) };

    const { rom, text: ntext } = prep(text);
    let parsed = parseProfile(text);
    let aiUsed = false;
    const keys = (o) => Object.keys(o).filter((k) => k !== 'language');

    if (llm.provider() && stage === 'collect' && missingFields(mergeDraft(draft, parsed).draft).length) {
      const extra = await llmClient.extractProfile(text);
      if (extra) { for (const k of Object.keys(extra)) if (parsed[k] === undefined) { parsed[k] = extra[k]; aiUsed = true; } }
    }
    if (draft._asking && !keys(parsed).some((k) => (draft._asking === 'money' ? ['budget', 'coachRate'] : [draft._asking]).includes(k))) {
      const cls = classifyReply(text);
      if (cls.skip) draft.skipped = [...(draft.skipped || []), draft._asking];
      else parsed = { ...bareFallback(draft._asking, ntext, rom), ...parsed };
    }
    if (draft.level && draft.level !== 'beginner' && !parsed.level && parsed.budget && !/budget|bajat|bajt/.test(rom)) {
      parsed.coachRate = parsed.budget.amount; parsed.offersCoaching = true; delete parsed.budget;
    }

    const { draft: merged, changed } = mergeDraft(draft, parsed);
    if (body.lang === 'en' || body.lang === 'hi') merged.language = body.lang;
    const lang = merged.language;

    if (stage === 'confirm') {
      if (changed.length) {
        delete merged._asking;
        return { status: 'confirm', draft: merged, changed, expectReply: true, speech: `${say(M.corrected(), lang)} ${say(M.readback(merged), lang)}`, lang, aiUsed };
      }
      const cls = classifyReply(text);
      if (cls.yes) {
        const { _asking, skipped, ...profile } = merged;
        const user = await save(profile);
        if (!user) return { status: 'login_required', draft: merged, expectReply: false, ...out(M.loginRequired(), lang) };
        const found = await matchesFor(repo, user);
        return { status: 'saved', user, draft: merged, ...found, speech: say(M.saved(user), lang), matchesSpeech: found.speech, expectReply: true, lang };
      }
      if (cls.no) return { status: 'confirm', draft: merged, expectReply: true, ...out(M.askWrong(), lang) };
      return { status: 'unclear', draft: merged, expectReply: true, ...out(M.unclear(), lang) };
    }

    if (!changed.length && !(merged.skipped || []).length && !draft._asking) return { status: 'unclear', draft: merged, expectReply: true, ...out(M.unclear(), lang) };
    if (!changed.length && draft._asking && (merged.skipped || []).length === (draft.skipped || []).length) return { status: 'unclear', draft: merged, expectReply: true, ...out(M.unclear(), lang) };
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

  async function connect(repo, user, st, text) {
    const lang = langOf(user);
    const ids = st.lastMatches || [];
    if (!ids.length) return { intent: 'connect', status: 'no_matches', expectReply: true, ...out(M.needMatchesFirst(), lang) };
    const { text: nt } = prep(text);
    const pooled = await pool(repo);
    let target = null;
    for (const id of ids.slice(0, 5)) {
      const p = pooled.find((x) => x.id === id);
      if (p && p.name.toLowerCase().split(' ').some((part) => part.length > 2 && nt.split(' ').some((w) => canon(w) === canon(part)))) target = p;
    }
    if (!target) for (const [idx, re] of ORDINALS) if (re.test(nt) && ids[idx]) { target = pooled.find((x) => x.id === ids[idx]); break; }
    if (!target) return { intent: 'connect', status: 'ambiguous', expectReply: true, ...out(M.whichOne(), lang) };
    const conn = await repo.addConnection(user.id, target.id);
    return { intent: 'connect', status: 'connected', connection: conn, target: publicMatch({ id: target.id, kind: 'peer', score: 0, reasons: [], profile: target }, lang).profile, expectReply: false, ...out(M.connected(target, conn.duplicate), lang) };
  }

  // ---------- logging ----------
  async function logTurn(repo, user, text, stt) {
    const lang = langOf(user);
    let r = parseLog(text);
    let aiUsed = false;
    if (!r.recognized && !r.incomplete.length && llm.provider()) {
      const extra = await llmClient.extractLog(text);
      if (extra) { r = { ...r, entries: extra.entries, meal: extra.meal, recognized: extra.entries.length + (extra.meal ? 1 : 0), confidence: 0.7 }; aiUsed = true; }
    }
    if (!r.recognized) {
      if (r.incomplete.length) return { intent: 'log', status: 'needs_detail', expectReply: true, aiUsed, ...out(M.needDetail(describe(r.incomplete[0], lang)), lang) };
      const msg = stt != null && stt < LOW_STT ? M.lowConfidence(text) : M.unclear();
      return { intent: 'log', status: 'unclear', transcript: text, expectReply: true, aiUsed, ...out(msg, lang) };
    }
    const describeAll = (l) => [...r.entries.map((e) => describe(e, l)), ...(r.meal ? [describeMeal(r.meal, l)] : [])].join('; ');
    if ((stt != null && stt < LOW_STT) || r.confidence < 0.6) {
      await repo.patchState(user.id, { pending: { entries: r.entries, meal: r.meal } });
      return { intent: 'log', status: 'confirm', pending: { entries: r.entries, meal: r.meal }, expectReply: true, aiUsed, ...out(M.confirmLog(describeAll(lang)), lang) };
    }
    return commitLog(repo, user, r.entries, r.meal, aiUsed);
  }

  async function commitLog(repo, user, entries, meal, aiUsed = false) {
    const lang = langOf(user);
    const history = await repo.userLogs(user.id);
    const priorWorkouts = history.filter((l) => l.type === 'workout').length;
    let pr = null;
    const toSave = entries.map((e) => {
      const { complete, guessed, ...rest } = e;
      const prev = rest.weightKg ? bestWeight(history, rest.exerciseId) : 0;
      const isPr = !!(rest.weightKg && prev && rest.weightKg > prev);
      if (isPr) pr = rest;
      return { ...rest, pr: isPr, label: describe(rest, lang) };
    });
    if (meal) toSave.push({ ...meal, label: describeMeal(meal, lang) });
    const saved = await repo.addLogs(user.id, toSave);
    await repo.patchState(user.id, { pending: null });
    const summary = await summarize(repo, user.id);
    const nudge = chooseNudge({ lang, pr: !!pr, firstEver: priorWorkouts === 0 && entries.length > 0, streak: summary.streak.current, meal: !!meal && !entries.length, protein: summary.protein, seed: history.length + saved.length });
    const body = entries.length ? say(M.logged(entries.map((e) => describe(e, lang)), summary), lang) : say(M.loggedMeal(describeMeal(meal, lang), summary), lang);
    const mealPart = entries.length && meal ? ` ${say(M.loggedMeal(describeMeal(meal, lang), summary), lang)}` : '';
    return { intent: 'log', status: 'logged', entries: saved, summary, nudge, pr: !!pr, aiUsed, expectReply: false, speech: `${body}${mealPart} ${nudge.text}`, lang };
  }

  async function undoLast(repo, user) {
    const lang = langOf(user);
    const last = (await repo.userLogs(user.id)).slice(-1)[0];
    if (!last) return { intent: 'undo', status: 'empty', ...out(M.nothingToUndo(), lang) };
    await repo.removeLog(user.id, last.id);
    const d = last.type === 'workout' ? describe(last, lang) : describeMeal(last, lang);
    return { intent: 'undo', status: 'removed', summary: await summarize(repo, user.id), ...out(M.undone(d), lang) };
  }

  async function command(repo, user, body) {
    const text = clean(body.text).trim();
    const stt = typeof body.sttConfidence === 'number' ? body.sttConfidence : null;
    const lang = langOf(user);
    if (!text) return { intent: 'none', status: 'unclear', expectReply: true, ...out(M.unclear(), lang) };
    const { rom } = prep(text);
    const st = await repo.getState(user.id);

    if (st.pending) { // a low-confidence log is waiting for yes/no
      const cls = classifyReply(text);
      if (cls.yes) return commitLog(repo, user, st.pending.entries, st.pending.meal);
      if (cls.no) { await repo.patchState(user.id, { pending: null }); return { intent: 'log', status: 'discarded', expectReply: true, ...out(M.discarded(), lang) }; }
      await repo.patchState(user.id, { pending: null });
    }
    if (/\b(?:undo|hatao|hata do|hatado|delete|remove|cancel)\b|galat\s+(?:log|entry)|last entry|pichla/.test(rom)) return undoLast(repo, user);
    if (/connect|kanekt|jodo|jodiye|judna|contact|request|bhejo|message/.test(rom)) return connect(repo, user, st, text);
    const wantsMatches = /\bmatch|saathi|buddy|\bcoach|\bdost\b|partner|suggest|recommend|dhundo|dhoondo|\bfind\b|\bshow\b.*\b(?:people|trainer)|trainer/.test(rom);
    const logRead = parseLog(text);
    if (wantsMatches && !logRead.recognized) return { intent: 'matches', status: 'ok', expectReply: true, ...(await matchesFor(repo, user)) };
    if ((logRead.recognized || logRead.incomplete.length) || !/streak|summary|today|aaj ka|log dikhao|history|progress|status|kitna/.test(rom)) {
      const r = await logTurn(repo, user, text, stt);
      if (r.status !== 'unclear' || !/streak|summary|today|log/.test(rom)) return r;
    }
    const s = await summarize(repo, user.id);
    return { intent: 'summary', status: 'ok', summary: s, expectReply: false, ...out(M.summary(s), lang) };
  }

  return { onboarding, matchesFor, connect, command, publicMatch, pool, langOf, out };
}

module.exports = { createAssistant };
