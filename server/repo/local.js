'use strict';
/**
 * Local-mode data layer: the JSON Store plus file uploads. Same async interface as SupabaseRepo,
 * so the HTTP layer and the UI do not care which one is active.
 */
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

class LocalRepo {
  constructor(store, { uploadDir } = {}) {
    this.store = store;
    this.mode = 'local';
    this.uploadDir = uploadDir || null;
  }

  async getProfile(id) { return this.store.getUser(id); }
  async listProfiles() { return this.store.allUsers().filter((u) => !u.hidden); }
  async saveProfile(id, fields) {
    if (fields.username) {
      const clash = this.store.allUsers().find((u) => u.username === fields.username && u.id !== id);
      if (clash) { const e = new Error('username_taken'); e.code = 'username_taken'; throw e; }
    }
    return this.store.saveUser({ ...fields, id });
  }
  async getState(id) { const u = this.store.getUser(id) || {}; return { lastMatches: u.lastMatches || [], pending: u.pending || null, walkthrough: u.walkthrough || {} }; }
  async patchState(id, patch) { this.store.saveUser({ id, ...patch }); }

  async addLogs(userId, entries) { return this.store.addLogs(userId, entries); }
  async userLogs(userId) { return this.store.userLogs(userId); }
  async removeLog(userId, id) { return this.store.removeLog(userId, id); }
  async addConnection(userId, targetId) { return this.store.addConnection(userId, targetId); }

  async createPost(userId, p) {
    const post = { id: 'p_' + randomUUID().slice(0, 10), userId, kind: p.kind, caption: p.caption || '', imageUrl: p.imageUrl || null, data: p.data || {}, createdAt: new Date().toISOString() };
    this.store.data.posts.push(post);
    this.store.save();
    return post.id;
  }
  _decorate(p, viewerId) {
    const likes = this.store.data.likes.filter((l) => l.postId === p.id);
    return { ...p, likes: likes.length, liked: !!viewerId && likes.some((l) => l.userId === viewerId) };
  }
  async listPosts({ authorId, viewerId, limit = 40 } = {}) {
    return this.store.data.posts.filter((p) => !authorId || p.userId === authorId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map((p) => this._decorate(p, viewerId));
  }
  async getPost(id, viewerId) {
    const p = this.store.data.posts.find((x) => x.id === id);
    return p ? this._decorate(p, viewerId) : null;
  }
  async deletePost(userId, id) {
    const i = this.store.data.posts.findIndex((p) => p.id === id && p.userId === userId);
    if (i < 0) return false;
    this.store.data.posts.splice(i, 1);
    this.store.data.likes = this.store.data.likes.filter((l) => l.postId !== id);
    this.store.save();
    return true;
  }
  async toggleLike(userId, postId) {
    const likes = this.store.data.likes;
    const i = likes.findIndex((l) => l.postId === postId && l.userId === userId);
    if (i >= 0) likes.splice(i, 1); else likes.push({ postId, userId });
    this.store.save();
    return { liked: i < 0, likes: likes.filter((l) => l.postId === postId).length };
  }
  async profileStats(userId) {
    const posts = this.store.data.posts.filter((p) => p.userId === userId);
    const ids = new Set(posts.map((p) => p.id));
    return { posts: posts.length, likes: this.store.data.likes.filter((l) => ids.has(l.postId)).length };
  }

  /** Stores an image under <uploadDir>/<userId>/ and returns the URL it is served from. */
  async uploadImage(userId, buf, contentType) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[contentType];
    if (!ext || !this.uploadDir) throw Object.assign(new Error('unsupported_image'), { code: 'unsupported_image' });
    const dir = path.join(this.uploadDir, userId);
    fs.mkdirSync(dir, { recursive: true });
    const name = `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}.${ext}`;
    fs.writeFileSync(path.join(dir, name), buf);
    return `/uploads/${userId}/${name}`;
  }
  isOwnUpload(url, userId) { return typeof url === 'string' && url.startsWith(`/uploads/${userId}/`) && !url.includes('..'); }
}

module.exports = { LocalRepo };
