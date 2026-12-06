import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEmptyUserState, mergeUserStates, ReaderStore } from '../js/store.js';
import { SupabaseSyncClient } from '../js/sync.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('mergeUserStates resolves cross-device conflicts via updatedAt and unions highlights & daily counts', () => {
  const officePC = createEmptyUserState();
  officePC.articleStates['2026-12-06'] = {
    isRead: true,
    readAt: '2026-12-06T01:00:00.000Z',
    isBookmarked: true,
    highlights: [{ id: 'hl-1', paragraphId: 'p1', text: '克服', color: 'coral', createdAt: '2026-12-06T01:00:00.000Z' }],
    readingNote: '公司電腦先寫的筆記',
    noteTags: ['AI'],
    updatedAt: '2026-12-06T01:00:00.000Z',
  };
  officePC.reviewLogs['2026-12-06'] = { readCount: 1, reviewCount: 3, correctCount: 2, updatedAt: '2026-12-06T01:00:00.000Z' };

  const mobilePhone = createEmptyUserState();
  mobilePhone.articleStates['2026-12-06'] = {
    isRead: true,
    readAt: '2026-12-06T01:00:00.000Z',
    isBookmarked: true,
    highlights: [{ id: 'hl-2', paragraphId: 'p3', text: '足かせ', color: 'mist', createdAt: '2026-12-06T09:00:00.000Z' }],
    readingNote: '通勤時在手機補充的完整筆記',
    noteTags: ['AI', '通勤'],
    updatedAt: '2026-12-06T09:00:00.000Z',
  };
  mobilePhone.reviewLogs['2026-12-06'] = { readCount: 1, reviewCount: 7, correctCount: 6, updatedAt: '2026-12-06T09:00:00.000Z' };

  const merged = mergeUserStates(officePC, mobilePhone);
  assert.equal(merged.articleStates['2026-12-06'].readingNote, '通勤時在手機補充的完整筆記');
  assert.equal(merged.articleStates['2026-12-06'].highlights.length, 2);
  assert.equal(merged.reviewLogs['2026-12-06'].reviewCount, 7);
});

test('SupabaseSyncClient performs Auth sign-in and two-way pull-merge-push sync across all 6 tables', async () => {
  const realData = JSON.parse(fs.readFileSync(new URL('../data/editions.json', import.meta.url), 'utf8'));
  const storage = createMemoryStorage();
  const upsertedTables = [];

  const mockFetch = async (url, opts = {}) => {
    if (url.includes('/auth/v1/token?grant_type=password')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'mock-jwt-token',
          refresh_token: 'mock-refresh-token',
          expires_in: 3600,
          user: { id: 'user-uuid-123', email: 'learner@example.com' },
        }),
      };
    }
    if (opts.method === 'GET' && url.includes('/rest/v1/user_notes')) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          {
            note_id: 'remote-note-1',
            edition_id: '2026-12-06',
            source_type: 'free',
            title: '家中電腦建立的遠端筆記',
            quote_text: '',
            content: '跨裝置同步成功驗證',
            tags: ['雲端同步'],
            created_at: '2026-12-06T02:00:00.000Z',
            updated_at: '2026-12-06T02:00:00.000Z',
            deleted_at: null,
          },
        ],
      };
    }
    if (opts.method === 'GET' && url.includes('/rest/v1/')) {
      return { ok: true, status: 200, json: async () => [] };
    }
    if (opts.method === 'POST' && url.includes('/rest/v1/')) {
      const table = url.split('/rest/v1/')[1].split('?')[0];
      upsertedTables.push({ table, rows: JSON.parse(opts.body) });
      return { ok: true, status: 201, text: async () => '' };
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const client = new SupabaseSyncClient({ storage, fetchImpl: mockFetch });
  client.saveConfig({ url: 'https://demo-project.supabase.co', anonKey: 'sb_publishable_demo_key' });
  await client.signIn('learner@example.com', 'password123');

  const store = new ReaderStore({ editions: realData.editions, storage });
  store.toggleArticleRead('2026-12-06', '2026-12-06');

  const result = await client.syncNow(store);
  assert.equal(result.ok, true);
  assert.ok(store.userState.notes['remote-note-1'], 'Remote note should be pulled and merged locally');
  assert.ok(
    upsertedTables.some((u) => u.table === 'user_article_states' && u.rows[0].user_id === 'user-uuid-123'),
    'Local article state should be pushed scoped to authenticated user_id',
  );
  assert.equal(client.getStatusSummary().status, 'synced');
});
