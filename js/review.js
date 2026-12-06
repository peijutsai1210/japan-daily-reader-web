import { isItemDue } from './srs.js';
import { getTodayTaipeiDate } from './config.js';

export const REVIEW_MODES = [
  {
    id: 'jp-to-zh',
    title: '日文看中文',
    subtitle: '看到日文單字選出或回想正確繁中釋義',
    icon: 'あ→中',
    badge: '詞彙辨識',
  },
  {
    id: 'zh-to-jp',
    title: '中文猜日文',
    subtitle: '依繁中意思與商務語境輸出對應日文詞彙',
    icon: '中→あ',
    badge: '主動回想',
  },
  {
    id: 'kanji-reading',
    title: '漢字讀音測驗',
    subtitle: '不看振假名，測驗正確的平假名讀音',
    icon: '漢→仮',
    badge: '讀音精準度',
  },
  {
    id: 'cloze',
    title: '例句填空',
    subtitle: '於新聞真實例句語境中填入正確核心單字',
    icon: '【 】',
    badge: '語境運用',
  },
  {
    id: 'grammar-mcq',
    title: '文法選擇題',
    subtitle: '辨析 JLPT N1 商務文法的接續與細微語感',
    icon: '文法',
    badge: '句型辨析',
  },
  {
    id: 'flashcard',
    title: '翻牌記憶卡',
    subtitle: '3D 雙面翻卡搭配快捷鍵，高效刷卡記憶',
    icon: '翻卡',
    badge: '全項記憶',
  },
  {
    id: 'random-vocab',
    title: '隨機單字測驗',
    subtitle: '混合詞義、讀音與例句填空的綜合隨機測驗',
    icon: '綜合',
    badge: '實戰模擬',
  },
  {
    id: 'weak-words',
    title: '不熟悉單字專項複習',
    subtitle: '鎖定熟悉度 Lv.1～Lv.2 與常遺忘單字密集強化',
    icon: '弱點',
    badge: '精準補強',
  },
];

// Curated JLPT N1 fallback distractors so Day-1 sessions always have 4 authentic options
const FALLBACK_VOCAB_DISTRACTORS = [
  { word: '抜本的', reading: 'ばっぽんてき', meaningZh: '徹底的、根本性的（改革・對策）' },
  { word: '懸念', reading: 'けねん', meaningZh: '擔憂、顧慮、憂心' },
  { word: '推移', reading: 'すいい', meaningZh: '演變、變遷、走勢變化' },
  { word: '拡充', reading: 'かくじゅう', meaningZh: '擴充、充實（制度・規模）' },
  { word: '踏襲', reading: 'とうしゅう', meaningZh: '沿襲、繼承（既有方針・做法）' },
  { word: '刷新', reading: 'さっしん', meaningZh: '全面革新、汰舊換新' },
  { word: '顕著', reading: 'けんちょ', meaningZh: '顯著的、明顯突出的' },
  { word: '見直し', reading: 'みなおし', meaningZh: '重新檢討、修訂調整' },
];

const FALLBACK_GRAMMAR_DISTRACTORS = [
  { pattern: '〜ばかりか', meaningZh: '不僅……甚至連……（帶驚訝語氣）' },
  { pattern: '〜に限らず', meaningZh: '不限定於……（涵蓋所有同類對象）' },
  { pattern: '〜を余儀なくされる', meaningZh: '被迫不得不……（受客觀情勢所逼）' },
  { pattern: '〜を踏まえて', meaningZh: '基於……、考量到……（作為前提）' },
  { pattern: '〜に先立ち', meaningZh: '在……之前先行……（正式書面）' },
];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildOptions(correctValue, candidates, limit = 4) {
  const unique = new Set([correctValue]);
  for (const c of shuffle(candidates)) {
    if (unique.size >= limit) break;
    if (c && c !== correctValue) unique.add(c);
  }
  return shuffle([...unique]);
}

function makeReadingDistractors(item, allVocab) {
  const pool = allVocab.filter((v) => v.key !== item.key).map((v) => v.reading);
  const fallback = FALLBACK_VOCAB_DISTRACTORS.map((d) => d.reading);
  // Also generate 1 near-miss reading by tweaking last kana or voicing if needed
  const r = item.reading || '';
  const nearMisses = [];
  if (r.includes('く')) nearMisses.push(r.replace('く', 'ぐ'));
  if (r.includes('か')) nearMisses.push(r.replace('か', 'が'));
  if (r.includes('と')) nearMisses.push(r.replace('と', 'ど'));
  if (r.includes('し')) nearMisses.push(r.replace('し', 'じ'));
  if (r.length >= 3) nearMisses.push(`${r.slice(0, -1)}う`);
  return buildOptions(r, [...nearMisses, ...pool, ...fallback], 4);
}

function buildClozeSentence(item) {
  const rawExample = item.newsExamples?.[0] || item.extensionExamples?.[0] || null;
  if (rawExample?.ja && rawExample.ja.includes(item.word)) {
    return {
      maskedJa: rawExample.ja.replace(item.word, '【　　　】'),
      fullJa: rawExample.ja,
      zh: rawExample.zh,
      sourceLabel: rawExample.sourceLabel || '新聞例句',
    };
  }
  // If verb stem inflected in sentence (e.g. 担う -> 担わせ), mask stem gracefully
  const stem = item.word.length >= 2 ? item.word.slice(0, -1) : item.word;
  if (rawExample?.ja && stem && rawExample.ja.includes(stem)) {
    const regex = new RegExp(`${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ぁ-ん]*`);
    return {
      maskedJa: rawExample.ja.replace(regex, '【　　　】'),
      fullJa: rawExample.ja,
      zh: rawExample.zh,
      sourceLabel: rawExample.sourceLabel || '新聞例句',
    };
  }
  return {
    maskedJa: `この課題の【　　　】に向けて、新たな方針が示された。`,
    fullJa: rawExample?.ja || `${item.word}（${item.meaningZh}）`,
    zh: rawExample?.zh || `語境提示：${item.meaningZh}`,
    sourceLabel: rawExample?.sourceLabel || 'AI 語境提示',
  };
}

function buildGrammarCloze(g) {
  const ex = g.articleExamples?.[0] || g.extensionExamples?.[0] || null;
  const rawPattern = g.pattern.replace(/^[〜～]/, '');
  if (ex?.ja && rawPattern && ex.ja.includes(rawPattern)) {
    return {
      maskedJa: ex.ja.replace(rawPattern, '【　　　　】'),
      fullJa: ex.ja,
      zh: ex.zh,
      sourceLabel: ex.sourceLabel || '本文例句',
    };
  }
  return {
    maskedJa: `今回の取り組みは国内【　　　　】、海外市場にも波及している。`,
    fullJa: ex?.ja || g.pattern,
    zh: ex?.zh || g.meaningZh,
    sourceLabel: ex?.sourceLabel || '例句',
  };
}

/**
 * Generates an interactive review question queue for any of the 8 review modes.
 */
export function buildReviewQueue(store, modeId, { todayStr = getTodayTaipeiDate(), onlyDue = false } = {}) {
  const allVocab = store.getMergedVocabulary();
  const allGrammar = store.getMergedGrammar();

  const sortPrioritized = (items) =>
    [...items].sort((a, b) => {
      const aDue = isItemDue(a.srs, todayStr) ? 0 : 1;
      const bDue = isItemDue(b.srs, todayStr) ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      return (a.masteryLevel || 1) - (b.masteryLevel || 1);
    });

  const filterIfDue = (items) => {
    if (!onlyDue) return items;
    const due = items.filter((i) => isItemDue(i.srs, todayStr));
    return due.length > 0 ? due : items;
  };

  if (modeId === 'grammar-mcq') {
    const pool = sortPrioritized(filterIfDue(allGrammar));
    return pool.map((g) => {
      const cloze = buildGrammarCloze(g);
      const otherPatterns = [
        ...allGrammar.filter((x) => x.key !== g.key).map((x) => x.pattern),
        ...(g.comparisons || []).map((c) => c.pattern),
        ...FALLBACK_GRAMMAR_DISTRACTORS.map((d) => d.pattern),
      ];
      return {
        modeId,
        subType: 'grammar-mcq',
        itemType: 'grammar',
        itemKey: g.key,
        item: g,
        prompt: cloze.maskedJa,
        hintZh: cloze.zh,
        sourceLabel: cloze.sourceLabel,
        answer: g.pattern,
        options: buildOptions(g.pattern, otherPatterns, 4),
        fullSentence: cloze.fullJa,
        explanation: `${g.meaningZh}｜接續：${g.connection.replace(/\n/g, ' ／ ')}｜${g.nuance}`,
      };
    });
  }

  if (modeId === 'flashcard') {
    const combined = [
      ...allVocab.map((v) => ({ ...v, itemType: 'vocab' })),
      ...allGrammar.map((g) => ({ ...g, itemType: 'grammar' })),
    ];
    const pool = sortPrioritized(filterIfDue(combined));
    return pool.map((item) => ({
      modeId,
      subType: 'flashcard',
      itemType: item.itemType,
      itemKey: item.key,
      item,
      frontMain: item.itemType === 'grammar' ? item.pattern : item.word,
      frontSub: item.itemType === 'grammar' ? `文法・${item.jlpt}` : `${item.pos}・${item.jlpt}`,
      backReading: item.reading,
      backMeaning: item.meaningZh,
      backExampleJa:
        item.itemType === 'grammar'
          ? item.articleExamples?.[0]?.ja || item.extensionExamples?.[0]?.ja || ''
          : item.newsExamples?.[0]?.ja || item.extensionExamples?.[0]?.ja || '',
      backExampleZh:
        item.itemType === 'grammar'
          ? item.articleExamples?.[0]?.zh || item.extensionExamples?.[0]?.zh || ''
          : item.newsExamples?.[0]?.zh || item.extensionExamples?.[0]?.zh || '',
    }));
  }

  // Vocabulary-centered modes
  let vocabPool = sortPrioritized(filterIfDue(allVocab));
  if (modeId === 'weak-words') {
    const weak = allVocab.filter(
      (v) => (v.masteryLevel || 1) <= 2 || (v.srs?.lapseCount || 0) > 0,
    );
    vocabPool = sortPrioritized(weak.length > 0 ? weak : allVocab);
  } else if (modeId === 'random-vocab') {
    vocabPool = shuffle(allVocab);
  }

  const meaningCandidates = [
    ...allVocab.map((v) => v.meaningZh),
    ...FALLBACK_VOCAB_DISTRACTORS.map((d) => d.meaningZh),
  ];
  const wordCandidates = [
    ...allVocab.map((v) => v.word),
    ...FALLBACK_VOCAB_DISTRACTORS.map((d) => d.word),
  ];

  const makeVocabQuestion = (v, effectiveSubType) => {
    if (effectiveSubType === 'jp-to-zh') {
      return {
        modeId,
        subType: 'jp-to-zh',
        itemType: 'vocab',
        itemKey: v.key,
        item: v,
        prompt: v.word,
        promptSub: `${v.reading}（${v.pos}）`,
        answer: v.meaningZh,
        options: buildOptions(v.meaningZh, meaningCandidates, 4),
        speakText: v.word,
        explanation: `${v.word}（${v.reading}）：${v.meaningZh}。常見搭配：${(v.collocations || []).slice(0, 2).join('、')}`,
      };
    }
    if (effectiveSubType === 'zh-to-jp') {
      return {
        modeId,
        subType: 'zh-to-jp',
        itemType: 'vocab',
        itemKey: v.key,
        item: v,
        prompt: v.meaningZh,
        promptSub: `詞性：${v.pos}｜情境：${v.context || '商務・新聞'}`,
        answer: v.word,
        acceptedAnswers: [v.word, v.reading].filter(Boolean),
        options: buildOptions(v.word, wordCandidates, 4),
        speakText: v.word,
        explanation: `正確日文：${v.word}（${v.reading}）`,
      };
    }
    if (effectiveSubType === 'kanji-reading') {
      return {
        modeId,
        subType: 'kanji-reading',
        itemType: 'vocab',
        itemKey: v.key,
        item: v,
        prompt: v.word,
        promptSub: `請選出「${v.word}」的正確平假名讀音`,
        answer: v.reading,
        options: makeReadingDistractors(v, allVocab),
        speakText: v.word,
        explanation: `${v.word} 讀作「${v.reading}」，意為「${v.meaningZh}」。`,
      };
    }
    // cloze
    const cloze = buildClozeSentence(v);
    return {
      modeId,
      subType: 'cloze',
      itemType: 'vocab',
      itemKey: v.key,
      item: v,
      prompt: cloze.maskedJa,
      hintZh: cloze.zh,
      sourceLabel: cloze.sourceLabel,
      answer: v.word,
      options: buildOptions(v.word, wordCandidates, 4),
      fullSentence: cloze.fullJa,
      speakText: cloze.fullJa,
      explanation: `正確答案：${v.word}（${v.reading}）— ${v.meaningZh}`,
    };
  };

  const randomCycle = ['jp-to-zh', 'zh-to-jp', 'kanji-reading', 'cloze'];
  return vocabPool.map((v, idx) => {
    const subType =
      modeId === 'random-vocab'
        ? randomCycle[idx % randomCycle.length]
        : modeId === 'weak-words'
          ? idx % 2 === 0
            ? 'jp-to-zh'
            : 'cloze'
          : modeId;
    return makeVocabQuestion(v, subType);
  });
}
