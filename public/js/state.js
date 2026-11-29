/* Shared app state, API client and auth session (local passcode or Supabase). */
export const state = { config: null, sb: null, me: null, stats: null, tab: 'feed', lang: 'hi' };

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); });
}

export async function loadConfig() {
  state.config = await (await fetch('/api/config')).json();
  if (state.config.mode === 'supabase' && !state.sb) {
    await loadScript('vendor/supabase.js');
    const { url, anonKey } = state.config.supabase;
    state.sb = window.supabase.createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  }
  return state.config;
}

export async function getToken() {
  if (state.sb) { const { data } = await state.sb.auth.getSession(); return (data.session && data.session.access_token) || null; }
  return localStorage.getItem('gs_token');
}

export class ApiError extends Error { constructor(status, data) { super((data && data.message) || `HTTP ${status}`); this.status = status; this.data = data || {}; } }

export async function api(path, { method, body, raw, type } = {}) {
  const headers = {};
  const t = await getToken();
  if (t) headers.authorization = 'Bearer ' + t;
  if (raw) headers['content-type'] = type; else if (body) headers['content-type'] = 'application/json';
  const res = await fetch(path, { method: method || (body || raw ? 'POST' : 'GET'), headers, body: raw || (body ? JSON.stringify(body) : undefined) });
  let data = null; try { data = await res.json(); } catch { /* empty */ }
  if (res.status === 401) window.dispatchEvent(new Event('gs:unauth'));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export async function signOut() {
  if (state.sb) await state.sb.auth.signOut();
  else { try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ } localStorage.removeItem('gs_token'); }
}
