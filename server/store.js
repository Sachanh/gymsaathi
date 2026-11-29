'use strict';
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const TZ_OFFSET_MIN = Number(process.env.TZ_OFFSET_MIN || 330); // IST by default

/** YYYY-MM-DD in the user's (IST) day, so streaks roll over at local midnight. */
const dayOf = (ts) => new Date(new Date(ts).getTime() + TZ_OFFSET_MIN * 60000).toISOString().slice(0, 10);
const shiftDay = (day, delta) => new Date(Date.parse(day + 'T00:00:00Z') + delta * 86400000).toISOString().slice(0, 10);

/** Tiny JSON-file persistence (atomic writes). Good enough for a single-node prototype. */
class Store {
  constructor(file) {
    this.file = file;
    this.data = { users: {}, logs: [], connections: [], accounts: {}, sessions: {}, posts: [], likes: [] };
    if (file && fs.existsSync(file)) {
      try { this.data = { ...this.data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { console.warn('db unreadable, starting fresh:', e.message); }
    }
  }

  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  saveUser(user) {
    const id = user.id || 'u_' + randomUUID().slice(0, 8);
    this.data.users[id] = { ...(this.data.users[id] || {}), ...user, id };
    this.save();
    return this.data.users[id];
  }
  getUser(id) { return this.data.users[id] || null; }
  allUsers() { return Object.values(this.data.users); }

  addLogs(userId, entries, now = new Date()) {
    const ts = now.toISOString();
    const saved = entries.map((e) => ({ ...e, id: 'l_' + randomUUID().slice(0, 8), userId, ts, day: dayOf(ts) }));
    this.data.logs.push(...saved);
    this.save();
    return saved;
  }
  userLogs(userId) { return this.data.logs.filter((l) => l.userId === userId); }
  removeLog(userId, id) {
    const i = this.data.logs.findIndex((l) => l.id === id && l.userId === userId);
    if (i < 0) return null;
    const [gone] = this.data.logs.splice(i, 1);
    this.save();
    return gone;
  }
  lastLog(userId) { return this.userLogs(userId).slice(-1)[0] || null; }

  addConnection(fromId, toId) {
    const existing = this.data.connections.find((c) => c.from === fromId && c.to === toId);
    if (existing) return { ...existing, duplicate: true };
    const c = { id: 'c_' + randomUUID().slice(0, 8), from: fromId, to: toId, status: 'requested', ts: new Date().toISOString() };
    this.data.connections.push(c);
    this.save();
    return c;
  }
  userConnections(userId) { return this.data.connections.filter((c) => c.from === userId); }

  streak(userId, today = dayOf(new Date())) { return computeStreak(this.userLogs(userId), today); }
}

/** Consecutive-day workout streak. Counts today, or ends yesterday if today has no workout yet. */
function computeStreak(logs, today = dayOf(new Date())) {
  const days = new Set(logs.filter((l) => l.type === 'workout').map((l) => l.day));
  let cursor = days.has(today) ? today : shiftDay(today, -1);
  let current = 0;
  while (days.has(cursor)) { current += 1; cursor = shiftDay(cursor, -1); }
  let best = 0, run = 0, prev = null;
  [...days].sort().forEach((d) => { run = prev && shiftDay(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; });
  return { current, best, loggedToday: days.has(today) };
}

module.exports = { Store, dayOf, shiftDay, computeStreak };
