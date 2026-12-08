import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  validateEdition,
  appendEditionSafely,
  recordRunStatus,
  isAllowedJapaneseMediaUrl,
} from '../scripts/validator.mjs';

const archive = JSON.parse(fs.readFileSync(new URL('../data/editions.json', import.meta.url), 'utf8'));
const statusFile = JSON.parse(fs.readFileSync(new URL('../data/status.json', import.meta.url), 'utf8'));

test('Initial production data/editions.json passes strict schema, real Japanese media URL, and char-count rules', () => {
  assert.ok(Array.isArray(archive.editions) && archive.editions.length >= 1);
  for (const ed of archive.editions) {
    const check = validateEdition(ed);
    assert.equal(check.valid, true, `Validation errors: ${check.errors.join('; ')}`);
    assert.ok(check.charCount >= 500 && check.charCount <= 1000);
  }
  assert.ok(['ok', 'error'].includes(statusFile.status));
  assert.ok(statusFile.lastSuccessAt, 'status.json must preserve lastSuccessAt');
  assert.equal(statusFile.totalEditions, archive.editions.length);
});

test('Rejects fabricated or non-Japanese-mainstream media URLs and missing disclaimers', () => {
  assert.equal(isAllowedJapaneseMediaUrl('https://www.yomiuri.co.jp/politics/20261205-GYT1T00375/'), true);
  assert.equal(isAllowedJapaneseMediaUrl('https://www3.nhk.or.jp/news/html/20261206/k1001.html'), true);
  assert.equal(isAllowedJapaneseMediaUrl('https://fake-news-blog.example.com/story'), false);

  const bad = structuredClone(archive.editions[0]);
  bad.source.url = 'https://fake-news-blog.example.com/story';
  bad.impactAnalysis.disclaimer = '這是分析';
  const check = validateEdition(bad);
  assert.equal(check.valid, false);
  assert.ok(check.errors.some((e) => e.includes('verified Japanese mainstream media')));
  assert.ok(check.errors.some((e) => e.includes('以下是整理者的分析，不是新聞內容。')));
});

test('appendEditionSafely accumulates permanently without overwriting existing dates unless forced', () => {
  const seed = structuredClone(archive.editions[archive.editions.length - 1]);
  seed.id = '2099-01-01';
  seed.date = '2099-01-01';
  const fixtureArchive = { schemaVersion: '1.0.0', updatedAt: null, editions: [seed] };

  const duplicate = structuredClone(seed);
  const skippedRes = appendEditionSafely(fixtureArchive, duplicate, { force: false });
  assert.equal(skippedRes.skipped, true);
  assert.equal(skippedRes.archive.editions.length, 1);

  const nextDay = structuredClone(seed);
  nextDay.id = '2099-01-02';
  nextDay.date = '2099-01-02';
  const appendedRes = appendEditionSafely(fixtureArchive, nextDay, { force: false });
  assert.equal(appendedRes.added, true);
  assert.equal(appendedRes.archive.editions.length, 2);
  assert.equal(appendedRes.archive.editions[0].date, '2099-01-02');
  assert.equal(appendedRes.archive.editions[1].date, '2099-01-01');
});

test('recordRunStatus preserves lastSuccessAt and totalEditions when a daily generation fails', () => {
  const failed = recordRunStatus(statusFile, {
    ok: false,
    runAt: '2026-12-07T07:30:00+08:00',
    error: '缺少 GEMINI_API_KEY Secret',
  });
  assert.equal(failed.status, 'error');
  assert.equal(failed.lastSuccessAt, statusFile.lastSuccessAt);
  assert.equal(failed.latestEditionDate, statusFile.latestEditionDate);
  assert.equal(failed.totalEditions, statusFile.totalEditions);
  assert.equal(failed.lastError, '缺少 GEMINI_API_KEY Secret');
  assert.equal(failed.history[0].status, 'error');
});
