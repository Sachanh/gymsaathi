'use strict';
/**
 * Supabase-mode data layer. Every call runs with the signed-in user's JWT (and the public anon key),
 * so Postgres Row Level Security is what enforces ownership. No service-role key is ever needed.
 */
const { dayOf } = require('../store');

const AUTHOR = 'author:profiles!posts_user_id_fkey(id,name,username,avatar_url,level,city,is_coach)';

const fromRow = (r) => r && ({
  id: r.id, name: r.name, username: r.username, avatarUrl: r.avatar_url, city: r.city, area: r.area, gym: r.gym,
  goal: r.goal, level: r.level, time: r.timings || undefined, budget: r.budget || undefined, coachRate: r.coach_rate ?? undefined,
  offersCoaching: !!r.is_coach, years: r.years == null ? undefined : Number(r.years), language: r.language || 'hi', bio: r.bio, createdAt: r.created_at,
});
const toRow = (f) => {
  const map = { name: 'name', username: 'username', avatarUrl: 'avatar_url', city: 'city', area: 'area', gym: 'gym', goal: 'goal', level: 'level', time: 'timings', budget: 'budget', coachRate: 'coach_rate', years: 'years', language: 'language', bio: 'bio', offersCoaching: 'is_coach' };
  const row = {};
  for (const [k, col] of Object.entries(map)) if (f[k] !== undefined) row[col] = f[k];
  return row;
};
const authorOf = (a) => a && ({ id: a.id, name: a.name, username: a.username, avatarUrl: a.avatar_url, level: a.level, city: a.city, isCoach: !!a.is_coach });

class SupabaseRepo {
  constructor({ url, anonKey, token, fetchImpl }) {
    this.url = url.replace(/\/$/, '');
    this.anonKey = anonKey;
    this.token = token || null;
    this.fetch = fetchImpl || globalThis.fetch;
    this.mode = 'supabase';
  }

  async rest(method, table, { query = '', body, prefer, raw } = {}) {
    const res = await this.fetch(`${this.url}/rest/v1/${table}${query ? '?' + query : ''}`, {
      method,
      headers: { apikey: this.anonKey, authorization: `Bearer ${this.token || this.anonKey}`, 'content-type': 'application/json', ...(prefer ? { prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (raw) return res;
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const err = new Error((data && data.message) || `supabase ${res.status}`);
      err.status = res.status; err.code = data && data.code === '23505' ? 'username_taken' : data && data.code;
      throw err;
    }
    return data;
  }

  async getProfile(id) { return fromRow((await this.rest('GET', 'profiles', { query: `id=eq.${id}&select=*` }))[0]); }
  async listProfiles() { return (await this.rest('GET', 'profiles', { query: 'select=*&limit=500' })).map(fromRow).filter((p) => p.level && p.city); }
  async saveProfile(id, fields) {
    const rows = await this.rest('POST', 'profiles', { query: 'on_conflict=id', prefer: 'resolution=merge-duplicates,return=representation', body: { id, ...toRow(fields), updated_at: new Date().toISOString() } });
    return fromRow(rows[0]);
  }
  async getState(id) {
    const r = (await this.rest('GET', 'user_state', { query: `user_id=eq.${id}&select=data` }))[0];
    const d = (r && r.data) || {};
    return { lastMatches: d.lastMatches || [], pending: d.pending || null, walkthrough: d.walkthrough || {} };
  }
  async patchState(id, patch) {
    const cur = await this.getState(id);
    await this.rest('POST', 'user_state', { query: 'on_conflict=user_id', prefer: 'resolution=merge-duplicates', body: { user_id: id, data: { ...cur, ...patch }, updated_at: new Date().toISOString() } });
  }

  _log(r) { return { ...r.data, id: r.id, userId: r.user_id, type: r.type, ts: r.created_at, day: r.day }; }
  async addLogs(userId, entries) {
    if (!entries.length) return [];
    const day = dayOf(new Date());
    const rows = entries.map((e) => { const { id, userId: _u, type, ts, day: _d, ...data } = e; return { user_id: userId, type, day, data }; });
    return (await this.rest('POST', 'workout_logs', { prefer: 'return=representation', body: rows })).map((r) => this._log(r));
  }
  async userLogs(userId) {
    return (await this.rest('GET', 'workout_logs', { query: `user_id=eq.${userId}&select=*&order=created_at.asc&limit=1000` })).map((r) => this._log(r));
  }
  async removeLog(userId, id) {
    const rows = await this.rest('DELETE', 'workout_logs', { query: `id=eq.${id}&user_id=eq.${userId}`, prefer: 'return=representation' });
    return rows[0] ? this._log(rows[0]) : null;
  }
  async addConnection(userId, targetId) {
    const ins = await this.rest('POST', 'connections', { query: 'on_conflict=user_id,target_id', prefer: 'resolution=ignore-duplicates,return=representation', body: { user_id: userId, target_id: targetId } });
    if (ins && ins[0]) return { id: ins[0].id, from: userId, to: targetId, status: ins[0].status, ts: ins[0].created_at };
    return { from: userId, to: targetId, status: 'requested', duplicate: true };
  }

  _post(r, likedSet) {
    return { id: r.id, userId: r.user_id, kind: r.kind, caption: r.caption || '', imageUrl: r.image_url, data: r.data || {}, createdAt: r.created_at, likes: (r.likes && r.likes[0] && r.likes[0].count) || 0, liked: likedSet.has(r.id), authorRow: authorOf(r.author) };
  }
  async _likedSet(viewerId, ids) {
    if (!viewerId || !ids.length) return new Set();
    const rows = await this.rest('GET', 'likes', { query: `select=post_id&user_id=eq.${viewerId}&post_id=in.(${ids.join(',')})` });
    return new Set(rows.map((r) => r.post_id));
  }
  async createPost(userId, p) {
    const rows = await this.rest('POST', 'posts', { prefer: 'return=representation', body: { user_id: userId, kind: p.kind, caption: p.caption || null, image_url: p.imageUrl || null, data: p.data || {} } });
    return rows[0].id;
  }
  async listPosts({ authorId, viewerId, limit = 40 } = {}) {
    const rows = await this.rest('GET', 'posts', { query: `select=*,${AUTHOR},likes(count)&order=created_at.desc&limit=${limit}${authorId ? `&user_id=eq.${authorId}` : ''}` });
    const liked = await this._likedSet(viewerId, rows.map((r) => r.id));
    return rows.map((r) => this._post(r, liked));
  }
  async getPost(id, viewerId) {
    const rows = await this.rest('GET', 'posts', { query: `select=*,${AUTHOR},likes(count)&id=eq.${id}` });
    if (!rows[0]) return null;
    return this._post(rows[0], await this._likedSet(viewerId, [id]));
  }
  async deletePost(userId, id) {
    return (await this.rest('DELETE', 'posts', { query: `id=eq.${id}&user_id=eq.${userId}`, prefer: 'return=representation' })).length > 0;
  }
  async toggleLike(userId, postId) {
    const existing = await this.rest('GET', 'likes', { query: `select=post_id&post_id=eq.${postId}&user_id=eq.${userId}` });
    if (existing.length) await this.rest('DELETE', 'likes', { query: `post_id=eq.${postId}&user_id=eq.${userId}` });
    else await this.rest('POST', 'likes', { body: { post_id: postId, user_id: userId } });
    const all = await this.rest('GET', 'likes', { query: `select=user_id&post_id=eq.${postId}` });
    return { liked: !existing.length, likes: all.length };
  }
  async profileStats(userId) {
    const rows = await this.rest('GET', 'posts', { query: `select=id,likes(count)&user_id=eq.${userId}` });
    return { posts: rows.length, likes: rows.reduce((s, r) => s + ((r.likes && r.likes[0] && r.likes[0].count) || 0), 0) };
  }

  async uploadImage(userId, buf, contentType) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[contentType];
    if (!ext) throw Object.assign(new Error('unsupported_image'), { code: 'unsupported_image' });
    const name = `${userId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const res = await this.fetch(`${this.url}/storage/v1/object/media/${name}`, {
      method: 'POST', headers: { apikey: this.anonKey, authorization: `Bearer ${this.token}`, 'content-type': contentType, 'x-upsert': 'false' }, body: buf,
    });
    if (!res.ok) throw Object.assign(new Error(`storage ${res.status}`), { status: res.status });
    return `${this.url}/storage/v1/object/public/media/${name}`;
  }
  isOwnUpload(url, userId) { return typeof url === 'string' && url.startsWith(`${this.url}/storage/v1/object/public/media/${userId}/`) && !url.includes('..'); }
}

module.exports = { SupabaseRepo, fromRow, toRow };
