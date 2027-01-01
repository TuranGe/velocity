import { writable, get } from 'svelte/store';
import { browser } from '$app/environment';
import { setCachedProfilePhoto } from '$lib/utils/profilePhotoCache';
import { keepInvite, openInvite } from '$lib/utils/invite';

// Changes whenever somebody else may be looking at the page: after signing in or out,
// here or in another tab. The layout rebuilds the page then, so that nothing of the
// previous account stays on screen or in a half-filled form.
export const pageOwner = writable(0);

// ─── Auth store ──────────────────────────────────────────────
function createAuthStore() {
  const storedUser = browser ? localStorage.getItem('velocity-user') : null;
  const storedToken = browser ? localStorage.getItem('velocity-token') : null;
  const { subscribe, set, update } = writable({
    user: storedUser ? JSON.parse(storedUser) : null,
    token: storedToken || null,
  });

  let renewing = null;
  // Goes up with every sign-in and sign-out. An answer that belongs to an earlier
  // session is dropped, so it can't bring that session back or act for someone else.
  let session = 0;
  let signedInHere = false; // rather than in another tab

  const readUser = () => { try { return JSON.parse(localStorage.getItem('velocity-user')); } catch { return null; } };
  // All tabs share localStorage. This is false once another tab signed out or switched accounts.
  const ownsStorage = () => readUser()?.id === get({ subscribe }).user?.id;

  function changeSession() {
    session++;
    renewing = null;
    signedInHere = false;
    setCachedProfilePhoto(''); // it belongs to the previous account
  }

  /** Takes over what another tab stored. */
  function adopt() {
    const switched = !ownsStorage();
    if (switched) { session++; renewing = null; signedInHere = false; }
    const user = readUser();
    const token = localStorage.getItem('velocity-token');
    set(user && token ? { user, token } : { user: null, token: null });
    if (switched) pageOwner.update(n => n + 1);
  }
  if (browser) window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === 'velocity-user' || e.key === 'velocity-token') {
      const before = session;
      adopt();
      if (session !== before) userStats.refresh();
    }
  });

  function begin(data) {
    changeSession();
    signedInHere = true;
    persist(data.user, data.token, data.refreshToken);
    set({ user: data.user, token: data.token });
    userStats.refresh();
  }

  function persist(user, token, refreshToken) {
    if (!browser) return;
    if (user) localStorage.setItem('velocity-user', JSON.stringify(user));
    else localStorage.removeItem('velocity-user');
    if (token) localStorage.setItem('velocity-token', token);
    else localStorage.removeItem('velocity-token');
    if (refreshToken) localStorage.setItem('velocity-refresh-token', refreshToken);
    else if (refreshToken === null) localStorage.removeItem('velocity-refresh-token');
  }

  return {
    subscribe,
    session: () => session,
    signedInHere: () => signedInHere,
    async register(username, email, password) {
      const data = await apiFetch('/api/auth/register', { method: 'POST', body: JSON.stringify({ username, email, password }) });
      begin(data);
      pageOwner.update(n => n + 1);
      return data.user;
    },
    async login(email, password) {
      const data = await apiFetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      begin(data);
      pageOwner.update(n => n + 1);
      return data.user;
    },
    // Leaves for Discord. `link` connects it to the signed-in account.
    async startDiscord({ link = false } = {}) {
      const token = get({ subscribe }).token;
      const data = await apiFetch(link ? '/api/auth/discord/link/start' : '/api/auth/discord/start',
        { method: 'POST', body: '{}', token: link ? token : undefined });
      keepInvite(localStorage, link ? '' : openInvite(window.location), new URL(data.url).searchParams.get('state'));
      window.location.href = data.url;
    },
    // Back from Discord: the server checks the code and answers with a session.
    async completeDiscord(code, state) {
      const token = get({ subscribe }).token;
      const started = session;
      const data = await apiFetch('/api/auth/discord/complete', { method: 'POST', body: JSON.stringify({ code, state }), token });
      if (session !== started || !ownsStorage())
        throw new Error('You signed in or out in another tab meanwhile, please start again');
      begin(data); // the page moves on by itself, so it isn't rebuilt here
      return data;
    },
    async updateProfile(updates) {
      const token = get({ subscribe }).token;
      const started = session;
      const data = await apiFetch('/api/auth/me', { method: 'PATCH', body: JSON.stringify(updates), token });
      if (session !== started || !ownsStorage()) return data.user;
      persist(data.user, data.token, undefined); // don't touch refreshToken
      set({ user: data.user, token: data.token });
      return data.user;
    },
    async refresh() {
      const token = get({ subscribe }).token;
      if (!token) return;
      const started = session;
      try {
        // An expired token is renewed inside apiFetch, and a rejected one logs out there.
        const data = await apiFetch('/api/auth/me', { token });
        if (session !== started || !ownsStorage()) return;
        update(s => {
          persist(data.user, s.token, undefined);
          return { ...s, user: data.user };
        });
      } catch {
        // Offline or a server problem — keep the session and try again next time.
      }
    },
    // Trades the refresh token for a new access token. Returns null if the session is
    // over or has changed. Requests that fail together share one attempt.
    renew() {
      const started = session;
      const attempt = renewing ??= (async () => {
        const refreshToken = browser && ownsStorage() ? localStorage.getItem('velocity-refresh-token') : null;
        if (!refreshToken) return null;
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (res.status === 401) return null;
        if (!res.ok) throw new Error(`API error ${res.status}`);
        const data = await res.json();
        if (session !== started || !ownsStorage() || data.user.id !== get({ subscribe }).user?.id) return null;
        persist(data.user, data.token, data.refreshToken);
        set({ user: data.user, token: data.token });
        return data.token;
      })().finally(() => { if (renewing === attempt) renewing = null; });
      return attempt;
    },
    // The server no longer accepts this session. If the browser has already moved on to
    // another one, that one stays.
    expire(started) {
      if (session !== started) return;
      if (ownsStorage()) this.logout();
      else adopt();
    },
    logout() {
      changeSession();
      persist(null, null, null);
      set({ user: null, token: null });
      userStats.reset();
      pageOwner.update(n => n + 1);
    },
  };
}
export const auth = createAuthStore();

// Convenience derived
export const currentUser = { subscribe: (fn) => auth.subscribe(s => fn(s.user)) };

// ─── API fetch helper ─────────────────────────────────────────
export async function apiFetch(path, opts = {}) {
  const { token, signal, renewed = false, ...fetchOpts } = opts;
  const session = auth.session();
  const headers = { 'Content-Type': 'application/json', ...(fetchOpts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(path, { ...fetchOpts, headers, signal });

  let data = null;
  try { data = await res.json(); } catch { /* empty or non-JSON body */ }

  if (!res.ok) {
    if (res.status === 401 && token && session === auth.session()) {
      // The access token may just have expired — renew it once and repeat the request.
      const newToken = renewed ? null : await auth.renew();
      if (newToken) return apiFetch(path, { ...opts, token: newToken, renewed: true });
      // Stale/invalid token (e.g. leftover localStorage from a deleted account) —
      // clear local auth state so the UI stops thinking we're logged in.
      auth.expire(session);
    }
    const error = new Error(data?.error || `API error ${res.status}`);
    error.code = data?.code || `ERR_${res.status}`;
    throw error;
  }
  return data ?? {};
}

// Helper to get current token
export function getToken() {
  if (!browser) return null;
  return localStorage.getItem('velocity-token');
}

export function authedFetch(path, opts = {}) {
  return apiFetch(path, { ...opts, token: getToken() });
}

// ─── Leaderboard ─────────────────────────────────────────────
export async function fetchLeaderboard({ period = 'week', limit = 15, search = '', offset = 0, signal } = {}) {
  let url = `/api/leaderboard?period=${period}&limit=${limit}&offset=${offset}`;
  if (search) url += `&search=${encodeURIComponent(search)}`;
  return apiFetch(url, { token: getToken(), signal });
}

// ─── Sessions ────────────────────────────────────────────────
export async function recordSession(mode = 'focus', duration = 1500) {
  return authedFetch('/api/sessions', { method: 'POST', body: JSON.stringify({ mode, duration }) });
}
export async function fetchMySessions() {
  return authedFetch('/api/sessions/me');
}
// Previous calendar week (Mon-Sun), used by the Monday recap modal/card.
export async function fetchLastWeekStats() {
  return authedFetch('/api/sessions/last-week');
}

// ─── Canonical user stats (DB-backed) ─────────────────────────
// Single source of truth for "total sessions" / "total focus time" for
// logged-in users. Several pages used to independently fall back to
// localStorage (Math.max(remote, local)), which meant a manually-edited
// localStorage value could permanently inflate the displayed numbers
// beyond what's actually recorded in the database. Every page now reads
// from this store instead.
function createUserStatsStore() {
  const { subscribe, set, update } = writable({
    loaded: false,
    totalSessions: 0,
    totalMinutes: 0,
    daily: [],
    currentStreak: 0,
  });

  return {
    subscribe,
    async refresh() {
      if (!get(auth).user) {
        set({ loaded: false, totalSessions: 0, totalMinutes: 0, daily: [], currentStreak: 0 });
        return;
      }
      try {
        const data = await fetchMySessions();
        set({
          loaded: true,
          totalSessions: data.stats?.total_sessions ?? 0,
          totalMinutes: Math.floor((data.stats?.total_seconds ?? 0) / 60),
          daily: data.daily || [],
          currentStreak: data.currentStreak || 0,
        });
      } catch {
        // Leave previous (possibly empty) state — don't fall back to
        // localStorage, that's the whole point.
      }
    },
    // Bump the displayed numbers immediately after a session completes,
    // before the network round-trip to refresh() resolves — purely
    // cosmetic, refresh() will reconcile with the real DB value shortly
    // after and this never persists anywhere.
    optimisticIncrement(durationSeconds) {
      update(s => ({
        ...s,
        totalSessions: s.totalSessions + 1,
        totalMinutes: s.totalMinutes + Math.floor(durationSeconds / 60),
      }));
    },
    reset() {
      set({ loaded: false, totalSessions: 0, totalMinutes: 0, daily: [], currentStreak: 0 });
    },
  };
}
export const userStats = createUserStatsStore();

// ─── Tasks ───────────────────────────────────────────────────
export async function fetchRemoteTasks(type) {
  let url = '/api/tasks';
  if (type) url += `?type=${type}`;
  return authedFetch(url);
}
export async function createRemoteTask(text, pomodoros, team_id, type = 'personal') {
  return authedFetch('/api/tasks', { method: 'POST', body: JSON.stringify({ text, pomodoros, team_id, type }) });
}
export async function updateRemoteTask(id, updates) {
  return authedFetch(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
}
export async function deleteRemoteTask(id) {
  return authedFetch(`/api/tasks/${id}`, { method: 'DELETE' });
}

// ─── Teams ───────────────────────────────────────────────────
const TEAMS_PER_PAGE = 100;

/** The biggest teams up to `limit`, or all of them, page by page. */
export async function fetchTeams({ category, limit } = {}) {
  const teams = new Map(); // a team can move between pages while they load
  for (let offset = 0; ; offset += TEAMS_PER_PAGE) {
    const p = new URLSearchParams({ limit: limit ?? TEAMS_PER_PAGE, offset });
    if (category) p.set('category', category);
    const page = (await apiFetch(`/api/teams?${p}`, { token: getToken() })).teams;
    for (const team of page) teams.set(team.id, team);
    if (limit || page.length < TEAMS_PER_PAGE) return { teams: [...teams.values()] };
  }
}
export async function fetchTeam(teamId) {
  return apiFetch(`/api/teams/${teamId}`, { token: getToken() });
}
export async function createTeam(name, color, category, inviteOnly = false) {
  return authedFetch(inviteOnly ? '/api/teams/invite-only' : '/api/teams', { method: 'POST', body: JSON.stringify({ name, color, category }) });
}
export async function setTeamInviteOnly(teamId, invite_only) {
  return authedFetch(`/api/teams/${teamId}`, { method: 'PATCH', body: JSON.stringify({ invite_only }) });
}
export async function joinTeamByCode(invite_code) {
  return authedFetch('/api/teams/join', { method: 'POST', body: JSON.stringify({ invite_code }) });
}
export async function leaveTeam(teamId) {
  return authedFetch(`/api/teams/${teamId}/leave`, { method: 'DELETE' });
}
export async function deleteTeam(teamId) {
  return authedFetch(`/api/teams/${teamId}`, { method: 'DELETE' });
}
export async function transferLeadership(teamId, new_leader_id) {
  return authedFetch(`/api/teams/${teamId}/transfer`, { method: 'POST', body: JSON.stringify({ new_leader_id }) });
}
export async function updateMemberRole(teamId, userId, role) {
  return authedFetch(`/api/teams/${teamId}/members/${userId}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
}
export async function kickMember(teamId, userId) {
  return authedFetch(`/api/teams/${teamId}/members/${userId}`, { method: 'DELETE' });
}
export async function fetchTeamTasks(teamId) {
  return authedFetch(`/api/tasks/team/${teamId}`);
}