import { APP_CONFIG, DEFAULT_SUPABASE_CONFIG } from './config.js';
import { createEmptyUserState, mergeUserStates } from './store.js';

/**
 * Native zero-dependency Supabase Auth (GoTrue) + PostgREST Two-Way Sync Client.
 * Runs purely on standard Fetch API so it works reliably on GitHub Pages & mobile browsers.
 */
export class SupabaseSyncClient {
  constructor({ storage = null, fetchImpl = null } = {}) {
    this.storage = storage || (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);
    this.fetch = fetchImpl || globalThis.fetch?.bind(globalThis);
    this.syncState = { status: 'idle', lastSyncedAt: null, error: null };
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of this.listeners) {
      try {
        fn(this.getStatusSummary());
      } catch (e) {
        console.error('Sync listener error:', e);
      }
    }
  }

  getConfig() {
    if (this.storage) {
      try {
        const raw = this.storage.getItem(APP_CONFIG.supabaseConfigKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.url && parsed.anonKey) {
            return {
              url: parsed.url.replace(/\/+$/, ''),
              anonKey: parsed.anonKey.trim(),
            };
          }
        }
      } catch {
        // fall through to defaults
      }
    }
    return {
      url: (DEFAULT_SUPABASE_CONFIG.url || '').replace(/\/+$/, ''),
      anonKey: (DEFAULT_SUPABASE_CONFIG.anonKey || '').trim(),
    };
  }

  saveConfig({ url, anonKey }) {
    const clean = {
      url: String(url || '').trim().replace(/\/+$/, ''),
      anonKey: String(anonKey || '').trim(),
    };
    if (clean.url && !/^https:\/\/[a-z0-9.-]+/i.test(clean.url)) {
      throw new Error('Supabase Project URL 必須以 https:// 開頭');
    }
    if (this.storage) {
      this.storage.setItem(APP_CONFIG.supabaseConfigKey, JSON.stringify(clean));
    }
    this._emit();
    return clean;
  }

  isConfigured() {
    const { url, anonKey } = this.getConfig();
    return Boolean(url && anonKey);
  }

  getSession() {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(APP_CONFIG.supabaseSessionKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  _saveSession(session) {
    if (!this.storage) return;
    if (!session) {
      this.storage.removeItem(APP_CONFIG.supabaseSessionKey);
    } else {
      this.storage.setItem(APP_CONFIG.supabaseSessionKey, JSON.stringify(session));
    }
    this._emit();
  }

  getStatusSummary() {
    const session = this.getSession();
    return {
      configured: this.isConfigured(),
      authenticated: Boolean(session?.access_token && session?.user?.id),
      userEmail: session?.user?.email || null,
      userId: session?.user?.id || null,
      ...this.syncState,
    };
  }

  async _authRequest(path, body, accessToken = null) {
    const { url, anonKey } = this.getConfig();
    if (!url || !anonKey) {
      throw new Error('尚未設定 Supabase Project URL 與 Anon Key');
    }
    const headers = {
      'Content-Type': 'application/json',
      apikey: anonKey,
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const res = await this.fetch(`${url}/auth/v1/${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error_description || data.msg || data.message || `Auth 請求失敗 (HTTP ${res.status})`);
    }
    return data;
  }

  async signUp(email, password) {
    const data = await this._authRequest('signup', { email: email.trim(), password });
    if (data.access_token && data.user) {
      this._saveSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
        user: { id: data.user.id, email: data.user.email },
      });
      return { needsEmailConfirm: false, user: data.user };
    }
    return { needsEmailConfirm: true, user: data.user || null };
  }

  async signIn(email, password) {
    const data = await this._authRequest('token?grant_type=password', {
      email: email.trim(),
      password,
    });
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
      user: { id: data.user.id, email: data.user.email },
    };
    this._saveSession(session);
    return session;
  }

  async signOut() {
    const session = this.getSession();
    try {
      if (session?.access_token && this.isConfigured()) {
        await this._authRequest('logout', {}, session.access_token);
      }
    } catch {
      // Clear local session regardless
    }
    this._saveSession(null);
    this.syncState = { status: 'idle', lastSyncedAt: null, error: null };
    this._emit();
  }

  async ensureValidToken() {
    let session = this.getSession();
    if (!session?.access_token) {
      throw new Error('請先登入 Supabase 帳號再執行同步');
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (session.expires_at && session.expires_at - nowSec < 60 && session.refresh_token) {
      const refreshed = await this._authRequest('token?grant_type=refresh_token', {
        refresh_token: session.refresh_token,
      });
      session = {
        access_token: refreshed.access_token,
        refresh_token: refreshed.refresh_token || session.refresh_token,
        expires_at: nowSec + (refreshed.expires_in || 3600),
        user: refreshed.user ? { id: refreshed.user.id, email: refreshed.user.email } : session.user,
      };
      this._saveSession(session);
    }
    return session;
  }

  async _restGet(table, session) {
    const { url, anonKey } = this.getConfig();
    const res = await this.fetch(`${url}/rest/v1/${table}?select=*`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${session.access_token}`,
      },
    });
    if (!res.ok) {
      const err = await res.text().catch(() => '');
      throw new Error(`讀取 ${table} 失敗 (HTTP ${res.status}): ${err.slice(0, 160)}`);
    }
    return res.json();
  }

  async _restUpsert(table, rows, onConflict, session) {
    if (!rows || rows.length === 0) return;
    const { url, anonKey } = this.getConfig();
    const res = await this.fetch(`${url}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${session.access_token}`,
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(rows),
    });
    if (!res.ok) {
      const err = await res.text().catch(() => '');
      throw new Error(`寫入 ${table} 失敗 (HTTP ${res.status}): ${err.slice(0, 160)}`);
    }
  }

  /**
   * Maps remote PostgreSQL table rows into local userState shape.
   */
  remoteRowsToUserState({ profiles, articleStates, vocabulary, grammar, notes, reviewLogs }) {
    const state = createEmptyUserState();
    const profile = profiles?.[0];
    if (profile?.preferences) {
      state.preferences = { ...state.preferences, ...profile.preferences, updatedAt: profile.updated_at };
    }
    for (const row of articleStates || []) {
      state.articleStates[row.edition_id] = {
        isRead: Boolean(row.is_read),
        readAt: row.read_at || null,
        isBookmarked: Boolean(row.is_bookmarked),
        highlights: Array.isArray(row.highlights) ? row.highlights : [],
        readingNote: row.reading_note || '',
        noteTags: Array.isArray(row.note_tags) ? row.note_tags : [],
        updatedAt: row.updated_at,
      };
    }
    for (const row of vocabulary || []) {
      state.vocabMeta[row.word_key] = {
        isCustom: Boolean(row.is_custom),
        customData: row.custom_data || null,
        isBookmarked: Boolean(row.is_bookmarked),
        masteryLevel: row.mastery_level || 1,
        note: row.note || '',
        srs: {
          step: row.srs_step ?? 0,
          intervalDays: row.srs_interval_days ?? 1,
          dueDate: row.srs_due_date,
          reviewCount: row.srs_review_count ?? 0,
          lapseCount: row.srs_lapse_count ?? 0,
          lastReviewedAt: row.srs_last_reviewed_at || null,
        },
        deletedAt: row.deleted_at || null,
        updatedAt: row.updated_at,
      };
    }
    for (const row of grammar || []) {
      state.grammarMeta[row.grammar_key] = {
        isCustom: Boolean(row.is_custom),
        customData: row.custom_data || null,
        isBookmarked: Boolean(row.is_bookmarked),
        masteryLevel: row.mastery_level || 1,
        note: row.note || '',
        srs: {
          step: row.srs_step ?? 0,
          intervalDays: row.srs_interval_days ?? 1,
          dueDate: row.srs_due_date,
          reviewCount: row.srs_review_count ?? 0,
          lapseCount: row.srs_lapse_count ?? 0,
          lastReviewedAt: row.srs_last_reviewed_at || null,
        },
        deletedAt: row.deleted_at || null,
        updatedAt: row.updated_at,
      };
    }
    for (const row of notes || []) {
      state.notes[row.note_id] = {
        id: row.note_id,
        editionId: row.edition_id || null,
        sourceType: row.source_type || 'free',
        title: row.title || '',
        quoteText: row.quote_text || '',
        content: row.content || '',
        tags: Array.isArray(row.tags) ? row.tags : [],
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at || null,
      };
    }
    for (const row of reviewLogs || []) {
      state.reviewLogs[row.log_date] = {
        readCount: row.read_count || 0,
        reviewCount: row.review_count || 0,
        correctCount: row.correct_count || 0,
        updatedAt: row.updated_at,
      };
    }
    return state;
  }

  /**
   * Maps merged local userState back into PostgreSQL upsert payloads scoped to user_id.
   */
  userStateToRemoteRows(userId, state, streaks = { current: 0, longest: 0 }) {
    const profileRow = [
      {
        user_id: userId,
        preferences: state.preferences || {},
        streak_current: streaks.current || 0,
        streak_longest: streaks.longest || 0,
        updated_at: state.preferences?.updatedAt || new Date().toISOString(),
      },
    ];

    const articleRows = Object.entries(state.articleStates || {}).map(([editionId, st]) => ({
      user_id: userId,
      edition_id: editionId,
      is_read: Boolean(st.isRead),
      read_at: st.readAt || null,
      is_bookmarked: Boolean(st.isBookmarked),
      highlights: st.highlights || [],
      reading_note: st.readingNote || '',
      note_tags: st.noteTags || [],
      updated_at: st.updatedAt || new Date().toISOString(),
    }));

    const vocabRows = Object.entries(state.vocabMeta || {}).map(([wordKey, meta]) => ({
      user_id: userId,
      word_key: wordKey,
      is_custom: Boolean(meta.isCustom),
      custom_data: meta.customData || null,
      is_bookmarked: Boolean(meta.isBookmarked),
      mastery_level: meta.masteryLevel || 1,
      note: meta.note || '',
      srs_step: meta.srs?.step ?? 0,
      srs_interval_days: meta.srs?.intervalDays ?? 1,
      srs_due_date: meta.srs?.dueDate || new Date().toISOString().slice(0, 10),
      srs_review_count: meta.srs?.reviewCount ?? 0,
      srs_lapse_count: meta.srs?.lapseCount ?? 0,
      srs_last_reviewed_at: meta.srs?.lastReviewedAt || null,
      deleted_at: meta.deletedAt || null,
      updated_at: meta.updatedAt || new Date().toISOString(),
    }));

    const grammarRows = Object.entries(state.grammarMeta || {}).map(([grammarKey, meta]) => ({
      user_id: userId,
      grammar_key: grammarKey,
      is_custom: Boolean(meta.isCustom),
      custom_data: meta.customData || null,
      is_bookmarked: Boolean(meta.isBookmarked),
      mastery_level: meta.masteryLevel || 1,
      note: meta.note || '',
      srs_step: meta.srs?.step ?? 0,
      srs_interval_days: meta.srs?.intervalDays ?? 1,
      srs_due_date: meta.srs?.dueDate || new Date().toISOString().slice(0, 10),
      srs_review_count: meta.srs?.reviewCount ?? 0,
      srs_lapse_count: meta.srs?.lapseCount ?? 0,
      srs_last_reviewed_at: meta.srs?.lastReviewedAt || null,
      deleted_at: meta.deletedAt || null,
      updated_at: meta.updatedAt || new Date().toISOString(),
    }));

    const noteRows = Object.entries(state.notes || {}).map(([noteId, n]) => ({
      user_id: userId,
      note_id: noteId,
      edition_id: n.editionId || null,
      source_type: n.sourceType || 'free',
      title: n.title || '',
      quote_text: n.quoteText || '',
      content: n.content || '',
      tags: n.tags || [],
      created_at: n.createdAt || new Date().toISOString(),
      updated_at: n.updatedAt || new Date().toISOString(),
      deleted_at: n.deletedAt || null,
    }));

    const reviewLogRows = Object.entries(state.reviewLogs || {}).map(([logDate, log]) => ({
      user_id: userId,
      log_date: logDate,
      read_count: log.readCount || 0,
      review_count: log.reviewCount || 0,
      correct_count: log.correctCount || 0,
      updated_at: log.updatedAt || new Date().toISOString(),
    }));

    return { profileRow, articleRows, vocabRows, grammarRows, noteRows, reviewLogRows };
  }

  /**
   * Executes full Pull -> Merge -> Push two-way sync across all 6 tables.
   */
  async syncNow(store) {
    this.syncState = { ...this.syncState, status: 'syncing', error: null };
    this._emit();

    try {
      const session = await this.ensureValidToken();
      const userId = session.user.id;

      // 1. Pull remote state
      const [profiles, articleStates, vocabulary, grammar, notes, reviewLogs] = await Promise.all([
        this._restGet('user_learning_profiles', session),
        this._restGet('user_article_states', session),
        this._restGet('user_vocabulary', session),
        this._restGet('user_grammar', session),
        this._restGet('user_notes', session),
        this._restGet('user_review_logs', session),
      ]);

      const remoteState = this.remoteRowsToUserState({
        profiles,
        articleStates,
        vocabulary,
        grammar,
        notes,
        reviewLogs,
      });

      // 2. Merge locally (conflict-safe LWW + union)
      const merged = mergeUserStates(store.userState, remoteState);
      store.applyMergedRemoteState(merged);

      // 3. Push merged rows back to Supabase
      const streaks = store.computeStreaks();
      const rows = this.userStateToRemoteRows(userId, store.userState, streaks);

      await Promise.all([
        this._restUpsert('user_learning_profiles', rows.profileRow, 'user_id', session),
        this._restUpsert('user_article_states', rows.articleRows, 'user_id,edition_id', session),
        this._restUpsert('user_vocabulary', rows.vocabRows, 'user_id,word_key', session),
        this._restUpsert('user_grammar', rows.grammarRows, 'user_id,grammar_key', session),
        this._restUpsert('user_notes', rows.noteRows, 'user_id,note_id', session),
        this._restUpsert('user_review_logs', rows.reviewLogRows, 'user_id,log_date', session),
      ]);

      const syncedAt = new Date().toISOString();
      this.syncState = { status: 'synced', lastSyncedAt: syncedAt, error: null };
      this._emit();
      return {
        ok: true,
        syncedAt,
        counts: {
          articles: rows.articleRows.length,
          vocabulary: rows.vocabRows.length,
          grammar: rows.grammarRows.length,
          notes: rows.noteRows.length,
        },
      };
    } catch (err) {
      this.syncState = { ...this.syncState, status: 'error', error: err.message };
      this._emit();
      throw err;
    }
  }
}
