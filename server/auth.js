'use strict';
const crypto = require('crypto');
const { randomUUID } = require('crypto');

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
const SESSION_DAYS = 30;

const hashPass = (pass, salt) => crypto.scryptSync(String(pass), salt, 32).toString('hex');
const safeEq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/** Local mode: username + passcode accounts (scrypt-hashed) with random session tokens kept in the JSON store. */
class LocalAuth {
  constructor(store) { this.store = store; }

  _session(userId) {
    const token = crypto.randomBytes(24).toString('hex');
    this.store.data.sessions[token] = { userId, ts: Date.now() };
    this.store.save();
    return token;
  }

  signup({ username, passcode, name }) {
    username = String(username || '').trim().toLowerCase();
    if (!USERNAME_RE.test(username)) return { error: 'invalid_username', message: 'Username: 3-24 letters, numbers or _' };
    if (String(passcode || '').length < 4) return { error: 'weak_passcode', message: 'Passcode must be at least 4 characters' };
    if (this.store.data.accounts[username]) return { error: 'username_taken', message: 'That username is taken' };
    const salt = crypto.randomBytes(8).toString('hex');
    const user = this.store.saveUser({ id: 'u_' + randomUUID().slice(0, 8), username, name: String(name || username).slice(0, 40), language: 'hi', createdAt: new Date().toISOString() });
    this.store.data.accounts[username] = { userId: user.id, salt, hash: hashPass(passcode, salt) };
    return { token: this._session(user.id), user };
  }

  login({ username, passcode }) {
    const acc = this.store.data.accounts[String(username || '').trim().toLowerCase()];
    if (!acc || !safeEq(hashPass(passcode || '', acc.salt), acc.hash)) return { error: 'bad_credentials', message: 'Wrong username or passcode' };
    return { token: this._session(acc.userId), user: this.store.getUser(acc.userId) };
  }

  /** One-tap demo account with a ready profile, so reviewers can skip sign-up and onboarding. */
  demo() {
    if (!this.store.data.accounts.demo) {
      const r = this.signup({ username: 'demo', passcode: 'demo1234', name: 'Demo Saathi' });
      this.store.saveUser({
        id: r.user.id, level: 'beginner', city: 'Kanpur', area: 'Kakadeo', goal: 'weight_loss', time: { hour: 19, minute: 0 },
        budget: { amount: 500, per: 'month' }, offersCoaching: false, language: 'hi', gym: 'Iron House Gym', bio: 'Naya hoon, shaam 7 baje train karta hoon. Saath chalne wala dost chahiye!',
      });
    }
    return this.login({ username: 'demo', passcode: 'demo1234' });
  }

  logout(token) { if (this.store.data.sessions[token]) { delete this.store.data.sessions[token]; this.store.save(); } }

  userIdFor(token) {
    const s = token && this.store.data.sessions[token];
    if (!s) return null;
    if (Date.now() - s.ts > SESSION_DAYS * 86400000) { delete this.store.data.sessions[token]; return null; }
    return s.userId;
  }
}

/** Supabase mode: tokens are Supabase Auth JWTs (magic link / Google). We ask Supabase who they belong to. */
class SupabaseAuth {
  constructor({ url, anonKey, fetchImpl }) {
    this.url = url.replace(/\/$/, ''); this.anonKey = anonKey; this.fetch = fetchImpl || globalThis.fetch;
    this.cache = new Map(); this.settingsCache = null;
  }

  async verify(token) {
    if (!token) return null;
    const hit = this.cache.get(token);
    if (hit && hit.exp > Date.now()) return hit.user;
    const res = await this.fetch(`${this.url}/auth/v1/user`, { headers: { apikey: this.anonKey, authorization: `Bearer ${token}` } });
    if (!res.ok) { this.cache.delete(token); return null; }
    const u = await res.json();
    const user = { id: u.id, email: u.email, meta: u.user_metadata || {} };
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(token, { user, exp: Date.now() + 60000 });
    return user;
  }

  /** Which providers the project has switched on (public endpoint), cached for 2 minutes. */
  async providers() {
    if (this.settingsCache && this.settingsCache.exp > Date.now()) return this.settingsCache.value;
    let value = { email: true, google: false };
    try {
      const res = await this.fetch(`${this.url}/auth/v1/settings`, { headers: { apikey: this.anonKey } });
      if (res.ok) { const s = await res.json(); value = { email: !!(s.external && s.external.email), google: !!(s.external && s.external.google) }; }
    } catch (e) { /* keep defaults */ }
    this.settingsCache = { value, exp: Date.now() + 120000 };
    return value;
  }
}

/** Tiny in-memory rate limiter for the credential endpoints. */
function rateLimiter(max = 20, windowMs = 60000) {
  const hits = new Map();
  return (req, res, next) => {
    const k = req.ip; const now = Date.now();
    const arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
    arr.push(now); hits.set(k, arr);
    if (arr.length > max) return res.status(429).json({ error: 'rate_limited', message: 'Too many attempts, try again in a minute' });
    return next();
  };
}

module.exports = { LocalAuth, SupabaseAuth, rateLimiter, USERNAME_RE };
