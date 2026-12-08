import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ReaderStore } from '../js/store.js';
import { annotateVocabInRubyHtml } from '../js/views/reader.js';

const realData = JSON.parse(fs.readFileSync(new URL('../data/editions.json', import.meta.url), 'utf8'));
const baseEdition = realData.editions.find((e) => e.date === '2026-12-06') || realData.editions[0];

test('Deduplicates vocabulary & grammar and merges multi-article examples across editions', () => {
  const firstWord = baseEdition.vocabulary[0].word;
  const secondEdition = structuredClone(baseEdition);
  secondEdition.id = '2099-01-02';
  secondEdition.date = '2099-01-02';
  secondEdition.titleJa = '第2期テスト見出し：AI活用の進展';
  secondEdition.vocabulary[0].newsExample = {
    ja: `地方自治体でも${firstWord}に向けた実証実験が進んでいる。`,
    zh: '地方自治體亦正推進相關實證實驗。',
    sourceLabel: '出自 2099-01-02 晨報',
  };
  secondEdition.grammar.articleExample = {
    ja: '観光業にとどまらず、農業分野でもデジタル化が加速している。',
    zh: '不僅限於觀光業，農業領域的數位化亦在加速。',
    sourceLabel: '出自 2099-01-02 晨報',
  };

  const store = new ReaderStore({ editions: [baseEdition, secondEdition] });
  const mergedVocab = store.getMergedVocabulary();
  const mergedGrammar = store.getMergedGrammar();

  // Deduplicated: still 5 unique words & 1 unique grammar
  assert.equal(mergedVocab.length, 5);
  assert.equal(mergedGrammar.length, 1);

  // Merged multi-article examples
  const firstEntry = mergedVocab.find((v) => v.word === firstWord);
  assert.equal(firstEntry.newsExamples.length, 2);
  assert.equal(firstEntry.editionIds.length, 2);
  assert.equal(mergedGrammar[0].articleExamples.length, 2);
});

test('Supports manual custom vocabulary/grammar, highlights, unified notes, streaks, and Dashboard stats', () => {
  const store = new ReaderStore({ editions: [baseEdition] });
  const sampleWord = baseEdition.vocabulary[0].word;
  const samplePattern = baseEdition.grammar.pattern;

  // Mark read on baseEdition.date
  const isRead = store.toggleArticleRead(baseEdition.id, baseEdition.date);
  assert.equal(isRead, true);

  // Add highlight & notes
  const hl = store.addHighlight(baseEdition.id, { paragraphId: 'p1', text: sampleWord, color: 'coral' });
  assert.ok(hl.id);
  store.saveArticleReadingNote(baseEdition.id, '今天整理了日本新聞精讀重點', ['AI政策']);
  store.saveVocabNote(sampleWord, '常見商務搭配筆記');
  store.saveGrammarNote(samplePattern, '正式書面語感筆記');
  store.saveNote({
    editionId: baseEdition.id,
    sourceType: 'highlight',
    title: '重要句子',
    quoteText: '成長戦略の足かせになりかねない',
    content: 'なりかねない＝很有可能演變成（負面結果）',
    tags: ['N1文法'],
  });

  // Add custom vocab & grammar
  store.addCustomVocab({ word: '抜本的', reading: 'ばっぽんてき', meaningZh: '根本性的', masteryLevel: 3 });
  store.addCustomGrammar({ pattern: '〜を踏まえて', meaningZh: '基於……', masteryLevel: 4 });

  assert.equal(store.getMergedVocabulary().length, 6);
  assert.equal(store.getMergedGrammar().length, 2);

  // Unified notes aggregates article note + vocab note + grammar note + standalone highlight note = 4
  const unifiedNotes = store.getAllUnifiedNotes();
  assert.equal(unifiedNotes.length, 4);

  // Record SRS review & check dashboard metrics
  store.recordSrsReview('vocab', sampleWord, 'good', baseEdition.date);
  const stats = store.computeDashboardStats(baseEdition.date);
  assert.equal(stats.totalRead, 1);
  assert.equal(stats.streakCurrent, 1);
  assert.equal(stats.totalVocab, 6);
  assert.equal(stats.totalGrammar, 2);
  assert.equal(stats.weeklyProgress.length, 7);
  assert.equal(stats.topicDistribution.length, 1);

  // Export & import backup
  const json = store.exportBackupJson();
  const store2 = new ReaderStore({ editions: [baseEdition] });
  store2.importBackupJson(json);
  assert.equal(store2.getMergedVocabulary().length, 6);
  assert.equal(store2.getArticleState(baseEdition.id).readingNote, '今天整理了日本新聞精讀重點');
});

test('Inline ruby vocab highlighter marks all 5 featured words cleanly without breaking ruby tags', () => {
  const combinedHtml = baseEdition.article.paragraphs
    .map((p) => annotateVocabInRubyHtml(p.jaRuby, baseEdition.vocabulary))
    .join('\n');

  for (const v of baseEdition.vocabulary) {
    assert.ok(
      combinedHtml.includes(`data-word="${v.word}"`),
      `Expected featured word "${v.word}" to be interactively marked inside article ruby HTML`,
    );
  }
  // Verify balanced <ruby> and </ruby> tags
  const openRuby = (combinedHtml.match(/<ruby>/g) || []).length;
  const closeRuby = (combinedHtml.match(/<\/ruby>/g) || []).length;
  assert.equal(openRuby, closeRuby);
});
