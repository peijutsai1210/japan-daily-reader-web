import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SRS_INTERVALS, createInitialSrs, reviewSrsItem, isItemDue, previewIntervals } from '../js/srs.js';
import { buildReviewQueue, REVIEW_MODES } from '../js/review.js';
import { ReaderStore } from '../js/store.js';

test('SRS interval ladder matches exact [1, 3, 7, 14, 30, 60] days', () => {
  assert.deepEqual(SRS_INTERVALS, [1, 3, 7, 14, 30, 60]);
});

test('SRS 4-grade ratings advance, step back, jump, and reset properly', () => {
  let srs = createInitialSrs('2026-12-06');
  let mastery = 1;

  // Good from initial -> advances to step 1 (3 days)
  let res = reviewSrsItem(srs, mastery, 'good', '2026-12-06');
  assert.equal(res.srs.intervalDays, 3);
  assert.equal(res.srs.dueDate, '2026-12-09');
  assert.equal(res.srs.reviewCount, 1);

  // Good again -> 7 days
  res = reviewSrsItem(res.srs, res.masteryLevel, 'good', '2026-12-09');
  assert.equal(res.srs.intervalDays, 7);
  assert.equal(res.srs.dueDate, '2026-12-16');

  // Easy -> jumps 2 steps (7 -> 30 days)
  res = reviewSrsItem(res.srs, res.masteryLevel, 'easy', '2026-12-16');
  assert.equal(res.srs.intervalDays, 30);
  assert.equal(res.srs.dueDate, '2027-01-15');

  // Easy again -> capped at 60 days
  res = reviewSrsItem(res.srs, res.masteryLevel, 'easy', '2027-01-15');
  assert.equal(res.srs.intervalDays, 60);

  // Hard from 60 days -> steps back to 30 days
  res = reviewSrsItem(res.srs, res.masteryLevel, 'hard', '2027-03-16');
  assert.equal(res.srs.intervalDays, 30);

  // Again -> resets to 1 day and increments lapseCount
  res = reviewSrsItem(res.srs, res.masteryLevel, 'again', '2027-04-15');
  assert.equal(res.srs.step, 0);
  assert.equal(res.srs.intervalDays, 1);
  assert.equal(res.srs.dueDate, '2027-04-16');
  assert.equal(res.srs.lapseCount, 1);
});

test('isItemDue and previewIntervals return accurate scheduling hints', () => {
  const srs = { step: 2, intervalDays: 7, dueDate: '2026-12-10', reviewCount: 2, lapseCount: 0 };
  assert.equal(isItemDue(srs, '2026-12-09'), false);
  assert.equal(isItemDue(srs, '2026-12-10'), true);
  assert.equal(isItemDue(srs, '2026-12-12'), true);

  const preview = previewIntervals(srs, '2026-12-10');
  assert.deepEqual(preview, { again: 1, hard: 3, good: 14, easy: 30 });
});

test('All 8 review modes generate valid interactive questions with 4 options on Day 1', () => {
  const editionsData = JSON.parse(fs.readFileSync(new URL('../data/editions.json', import.meta.url), 'utf8'));
  const store = new ReaderStore({ editions: editionsData.editions });

  assert.equal(REVIEW_MODES.length, 8);
  for (const mode of REVIEW_MODES) {
    const queue = buildReviewQueue(store, mode.id, { todayStr: '2026-12-06' });
    assert.ok(queue.length >= 1, `Mode ${mode.id} should produce at least 1 question`);
    const q = queue[0];
    if (mode.id !== 'flashcard') {
      assert.equal(q.options.length, 4, `Mode ${mode.id} should always provide 4 distinct choices`);
      assert.ok(q.options.includes(q.answer), `Mode ${mode.id} options must contain correct answer`);
    } else {
      assert.ok(q.frontMain && q.backMeaning, 'Flashcard must have front and back content');
    }
  }
});
