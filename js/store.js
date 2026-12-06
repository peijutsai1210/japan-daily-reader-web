import { APP_CONFIG, getTodayTaipeiDate } from './config.js';
import { addDaysToDate, createInitialSrs, isItemDue, reviewSrsItem } from './srs.js';

export function createDefaultPreferences() {
  return {
    layoutMode: 'spread', // 'spread' | 'single' | 'focus'
    showFurigana: true,
    showTitleZh: true,
    showTranslation: false, // 預設隱藏繁中翻譯
    fontSize: 'md', // 'sm' | 'md' | 'lg' | 'xl'
    ttsRate: 1.0,
    ttsVoice: '',
    autoSync: true,
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyUserState() {
  return {
    schemaVersion: '1.0.0',
    preferences: createDefaultPreferences(),
    articleStates: {},
    vocabMeta: {},
    grammarMeta: {},
    notes: {},
    reviewLogs: {},
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeKey(text = '') {
  return String(text).trim().replace(/\s+/g, '');
}

/**
 * Pure two-way state merger for cross-device sync (PC / Office / Phone).
 * Uses Last-Write-Wins (updatedAt) per entity and union-merges highlights & daily counts.
 */
export function mergeUserStates(localState, remoteState) {
  const local = localState ? structuredClone(localState) : createEmptyUserState();
  const remote = remoteState ? structuredClone(remoteState) : createEmptyUserState();

  const pickNewer = (a, b) => {
    if (!a) return b;
    if (!b) return a;
    const tA = Date.parse(a.updatedAt || 0) || 0;
    const tB = Date.parse(b.updatedAt || 0) || 0;
    return tB > tA ? b : a;
  };

  // 1. Preferences
  const mergedPrefs = {
    ...createDefaultPreferences(),
    ...pickNewer(local.preferences, remote.preferences),
  };

  // 2. Article States (merge highlights by id union, pick newer scalar fields)
  const articleIds = new Set([
    ...Object.keys(local.articleStates || {}),
    ...Object.keys(remote.articleStates || {}),
  ]);
  const mergedArticleStates = {};
  for (const id of articleIds) {
    const a = local.articleStates?.[id];
    const b = remote.articleStates?.[id];
    if (!a) {
      mergedArticleStates[id] = b;
      continue;
    }
    if (!b) {
      mergedArticleStates[id] = a;
      continue;
    }
    const newer = pickNewer(a, b);
    const hlMap = new Map();
    for (const hl of [...(a.highlights || []), ...(b.highlights || [])]) {
      if (hl?.id) hlMap.set(hl.id, hl);
    }
    mergedArticleStates[id] = {
      ...newer,
      isRead: Boolean(newer.isRead),
      readAt: newer.readAt || a.readAt || b.readAt || null,
      highlights: [...hlMap.values()],
    };
  }

  // 3. Vocab Meta
  const vocabKeys = new Set([
    ...Object.keys(local.vocabMeta || {}),
    ...Object.keys(remote.vocabMeta || {}),
  ]);
  const mergedVocabMeta = {};
  for (const key of vocabKeys) {
    mergedVocabMeta[key] = pickNewer(local.vocabMeta?.[key], remote.vocabMeta?.[key]);
  }

  // 4. Grammar Meta
  const grammarKeys = new Set([
    ...Object.keys(local.grammarMeta || {}),
    ...Object.keys(remote.grammarMeta || {}),
  ]);
  const mergedGrammarMeta = {};
  for (const key of grammarKeys) {
    mergedGrammarMeta[key] = pickNewer(local.grammarMeta?.[key], remote.grammarMeta?.[key]);
  }

  // 5. Notes
  const noteIds = new Set([
    ...Object.keys(local.notes || {}),
    ...Object.keys(remote.notes || {}),
  ]);
  const mergedNotes = {};
  for (const id of noteIds) {
    mergedNotes[id] = pickNewer(local.notes?.[id], remote.notes?.[id]);
  }

  // 6. Review Logs (take max counts per date so offline progress from multiple devices never drops)
  const logDates = new Set([
    ...Object.keys(local.reviewLogs || {}),
    ...Object.keys(remote.reviewLogs || {}),
  ]);
  const mergedReviewLogs = {};
  for (const date of logDates) {
    const a = local.reviewLogs?.[date];
    const b = remote.reviewLogs?.[date];
    if (!a) {
      mergedReviewLogs[date] = b;
    } else if (!b) {
      mergedReviewLogs[date] = a;
    } else {
      mergedReviewLogs[date] = {
        readCount: Math.max(Number(a.readCount) || 0, Number(b.readCount) || 0),
        reviewCount: Math.max(Number(a.reviewCount) || 0, Number(b.reviewCount) || 0),
        correctCount: Math.max(Number(a.correctCount) || 0, Number(b.correctCount) || 0),
        updatedAt: new Date(
          Math.max(Date.parse(a.updatedAt || 0) || 0, Date.parse(b.updatedAt || 0) || 0),
        ).toISOString(),
      };
    }
  }

  return {
    schemaVersion: '1.0.0',
    preferences: mergedPrefs,
    articleStates: mergedArticleStates,
    vocabMeta: mergedVocabMeta,
    grammarMeta: mergedGrammarMeta,
    notes: mergedNotes,
    reviewLogs: mergedReviewLogs,
    updatedAt: new Date().toISOString(),
  };
}

export class ReaderStore {
  constructor({ editions = [], status = null, userState = null, storage = null } = {}) {
    this.editions = [...editions].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    this.status = status;
    this.storage = storage || (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);
    this.listeners = new Set();
    this.userState = userState || this._loadFromStorage();
    this._ensureInitialSrsEntries();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify(changeType = 'state') {
    this._saveToStorage();
    for (const fn of this.listeners) {
      try {
        fn(changeType, this);
      } catch (e) {
        console.error('Store listener error:', e);
      }
    }
  }

  _loadFromStorage() {
    if (!this.storage) return createEmptyUserState();
    try {
      const raw = this.storage.getItem(APP_CONFIG.storageKey);
      if (!raw) return createEmptyUserState();
      const parsed = JSON.parse(raw);
      return mergeUserStates(createEmptyUserState(), parsed);
    } catch {
      return createEmptyUserState();
    }
  }

  _saveToStorage() {
    if (!this.storage) return;
    try {
      this.storage.setItem(APP_CONFIG.storageKey, JSON.stringify(this.userState));
    } catch (e) {
      console.warn('LocalStorage save failed:', e);
    }
  }

  setEditionsAndStatus(editions, status) {
    this.editions = [...editions].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    this.status = status;
    this._ensureInitialSrsEntries();
    this._notify('editions');
  }

  _ensureInitialSrsEntries() {
    const today = getTodayTaipeiDate();
    for (const ed of this.editions) {
      for (const v of ed.vocabulary || []) {
        const key = normalizeKey(v.word);
        if (key && !this.userState.vocabMeta[key]) {
          this.userState.vocabMeta[key] = {
            isCustom: false,
            customData: null,
            isBookmarked: false,
            masteryLevel: 1,
            note: '',
            srs: createInitialSrs(today),
            deletedAt: null,
            updatedAt: ed.date ? `${ed.date}T00:00:00Z` : new Date().toISOString(),
          };
        }
      }
      if (ed.grammar?.pattern) {
        const gKey = normalizeKey(ed.grammar.pattern);
        if (gKey && !this.userState.grammarMeta[gKey]) {
          this.userState.grammarMeta[gKey] = {
            isCustom: false,
            customData: null,
            isBookmarked: false,
            masteryLevel: 1,
            note: '',
            srs: createInitialSrs(today),
            deletedAt: null,
            updatedAt: ed.date ? `${ed.date}T00:00:00Z` : new Date().toISOString(),
          };
        }
      }
    }
  }

  getEdition(editionId) {
    if (!editionId) return this.editions[0] || null;
    return this.editions.find((e) => e.id === editionId || e.date === editionId) || this.editions[0] || null;
  }

  getPreferences() {
    return { ...createDefaultPreferences(), ...(this.userState.preferences || {}) };
  }

  updatePreferences(patch) {
    this.userState.preferences = {
      ...this.getPreferences(),
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.userState.updatedAt = new Date().toISOString();
    this._notify('preferences');
  }

  getArticleState(editionId) {
    const existing = this.userState.articleStates[editionId];
    if (existing) return existing;
    return {
      isRead: false,
      readAt: null,
      isBookmarked: false,
      highlights: [],
      readingNote: '',
      noteTags: [],
      updatedAt: null,
    };
  }

  _touchDailyLog(dateStr, patch) {
    const prev = this.userState.reviewLogs[dateStr] || {
      readCount: 0,
      reviewCount: 0,
      correctCount: 0,
      updatedAt: new Date().toISOString(),
    };
    this.userState.reviewLogs[dateStr] = {
      readCount: prev.readCount + (patch.readDelta || 0),
      reviewCount: prev.reviewCount + (patch.reviewDelta || 0),
      correctCount: prev.correctCount + (patch.correctDelta || 0),
      updatedAt: new Date().toISOString(),
    };
  }

  toggleArticleRead(editionId, todayStr = getTodayTaipeiDate()) {
    const prev = this.getArticleState(editionId);
    const nextRead = !prev.isRead;
    const nowIso = new Date().toISOString();
    this.userState.articleStates[editionId] = {
      ...prev,
      isRead: nextRead,
      readAt: nextRead ? nowIso : null,
      updatedAt: nowIso,
    };
    if (nextRead) {
      this._touchDailyLog(todayStr, { readDelta: 1 });
    }
    this.userState.updatedAt = nowIso;
    this._notify('article');
    return nextRead;
  }

  toggleArticleBookmark(editionId) {
    const prev = this.getArticleState(editionId);
    const next = !prev.isBookmarked;
    const nowIso = new Date().toISOString();
    this.userState.articleStates[editionId] = {
      ...prev,
      isBookmarked: next,
      updatedAt: nowIso,
    };
    this.userState.updatedAt = nowIso;
    this._notify('article');
    return next;
  }

  saveArticleReadingNote(editionId, content, tags = null) {
    const prev = this.getArticleState(editionId);
    const nowIso = new Date().toISOString();
    this.userState.articleStates[editionId] = {
      ...prev,
      readingNote: content,
      noteTags: Array.isArray(tags) ? tags : prev.noteTags || [],
      updatedAt: nowIso,
    };
    this.userState.updatedAt = nowIso;
    this._notify('article-note');
  }

  addHighlight(editionId, { paragraphId, text, color = 'coral' }) {
    const cleanText = String(text || '').trim();
    if (!cleanText) return null;
    const prev = this.getArticleState(editionId);
    const nowIso = new Date().toISOString();
    const hl = {
      id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      paragraphId,
      text: cleanText,
      color,
      createdAt: nowIso,
    };
    this.userState.articleStates[editionId] = {
      ...prev,
      highlights: [...(prev.highlights || []), hl],
      updatedAt: nowIso,
    };
    this.userState.updatedAt = nowIso;
    this._notify('highlight');
    return hl;
  }

  removeHighlight(editionId, highlightId) {
    const prev = this.getArticleState(editionId);
    const nowIso = new Date().toISOString();
    this.userState.articleStates[editionId] = {
      ...prev,
      highlights: (prev.highlights || []).filter((h) => h.id !== highlightId),
      updatedAt: nowIso,
    };
    this.userState.updatedAt = nowIso;
    this._notify('highlight');
  }

  /**
   * Deduplicates vocabulary across all archived editions + custom entries,
   * merging multiple news examples & source editions under a single canonical word entry!
   */
  getMergedVocabulary() {
    const map = new Map();
    const today = getTodayTaipeiDate();

    for (const ed of this.editions) {
      for (const v of ed.vocabulary || []) {
        const key = normalizeKey(v.word);
        if (!key) continue;
        const occurrence = {
          editionId: ed.id,
          editionDate: ed.date,
          editionTitleJa: ed.titleJa,
          editionSource: ed.source?.name || '',
          ja: v.newsExample?.ja || '',
          zh: v.newsExample?.zh || '',
          sourceLabel: v.newsExample?.sourceLabel || `出自 ${ed.date} 晨報`,
        };

        if (!map.has(key)) {
          const meta = this.userState.vocabMeta[key] || {
            isCustom: false,
            customData: null,
            isBookmarked: false,
            masteryLevel: 1,
            note: '',
            srs: createInitialSrs(today),
            deletedAt: null,
            updatedAt: null,
          };
          map.set(key, {
            key,
            word: v.word,
            reading: v.reading,
            pos: v.pos,
            jlpt: v.jlpt || 'N1',
            meaningZh: v.meaningZh,
            collocations: [...(v.collocations || [])],
            context: v.context || '',
            extensionExamples: v.extensionExample ? [v.extensionExample] : [],
            newsExamples: [occurrence],
            editionIds: [ed.id],
            isCustom: false,
            isBookmarked: Boolean(meta.isBookmarked),
            masteryLevel: meta.masteryLevel || 1,
            note: meta.note || '',
            srs: meta.srs || createInitialSrs(today),
            updatedAt: meta.updatedAt,
          });
        } else {
          const entry = map.get(key);
          // Merge news examples without duplicates
          if (!entry.newsExamples.some((ex) => ex.editionId === ed.id && ex.ja === occurrence.ja)) {
            entry.newsExamples.push(occurrence);
          }
          if (!entry.editionIds.includes(ed.id)) {
            entry.editionIds.push(ed.id);
          }
          // Merge collocations uniquely
          for (const col of v.collocations || []) {
            if (!entry.collocations.includes(col)) entry.collocations.push(col);
          }
          // Merge extension examples uniquely
          if (v.extensionExample?.ja && !entry.extensionExamples.some((e) => e.ja === v.extensionExample.ja)) {
            entry.extensionExamples.push(v.extensionExample);
          }
        }
      }
    }

    // Add user-created custom vocabulary (skip soft-deleted)
    for (const [key, meta] of Object.entries(this.userState.vocabMeta || {})) {
      if (!meta || meta.deletedAt) continue;
      if (meta.isCustom && meta.customData && !map.has(key)) {
        const c = meta.customData;
        map.set(key, {
          key,
          word: c.word,
          reading: c.reading || '',
          pos: c.pos || '名詞',
          jlpt: c.jlpt || '自訂',
          meaningZh: c.meaningZh || '',
          collocations: Array.isArray(c.collocations) ? c.collocations : [],
          context: c.context || '使用者手動新增',
          extensionExamples: c.exampleJa
            ? [{ ja: c.exampleJa, zh: c.exampleZh || '', sourceLabel: '使用者手動新增例句', isAiGenerated: false }]
            : [],
          newsExamples: [],
          editionIds: [],
          isCustom: true,
          isBookmarked: Boolean(meta.isBookmarked),
          masteryLevel: meta.masteryLevel || 1,
          note: meta.note || '',
          srs: meta.srs || createInitialSrs(today),
          updatedAt: meta.updatedAt,
        });
      }
    }

    return [...map.values()];
  }

  /**
   * Deduplicates grammar across all archived editions + custom entries,
   * merging multiple article examples & editions cleanly!
   */
  getMergedGrammar() {
    const map = new Map();
    const today = getTodayTaipeiDate();

    for (const ed of this.editions) {
      const g = ed.grammar;
      if (!g?.pattern) continue;
      const key = normalizeKey(g.pattern);
      const occurrence = {
        editionId: ed.id,
        editionDate: ed.date,
        editionTitleJa: ed.titleJa,
        ja: g.articleExample?.ja || '',
        zh: g.articleExample?.zh || '',
        sourceLabel: g.articleExample?.sourceLabel || `出自 ${ed.date} 晨報`,
      };

      if (!map.has(key)) {
        const meta = this.userState.grammarMeta[key] || {
          isCustom: false,
          customData: null,
          isBookmarked: false,
          masteryLevel: 1,
          note: '',
          srs: createInitialSrs(today),
          deletedAt: null,
          updatedAt: null,
        };
        map.set(key, {
          key,
          pattern: g.pattern,
          reading: g.reading || g.pattern,
          jlpt: g.jlpt || 'N1',
          meaningZh: g.meaningZh,
          nuance: g.nuance || '',
          connection: g.connection || '',
          articleExamples: [occurrence],
          extensionExamples: [...(g.extensionExamples || [])],
          comparisons: [...(g.comparisons || [])],
          commonMistakes: [...(g.commonMistakes || [])],
          editionIds: [ed.id],
          isCustom: false,
          isBookmarked: Boolean(meta.isBookmarked),
          masteryLevel: meta.masteryLevel || 1,
          note: meta.note || '',
          srs: meta.srs || createInitialSrs(today),
          updatedAt: meta.updatedAt,
        });
      } else {
        const entry = map.get(key);
        if (!entry.articleExamples.some((ex) => ex.editionId === ed.id && ex.ja === occurrence.ja)) {
          entry.articleExamples.push(occurrence);
        }
        if (!entry.editionIds.includes(ed.id)) {
          entry.editionIds.push(ed.id);
        }
        for (const ext of g.extensionExamples || []) {
          if (!entry.extensionExamples.some((e) => e.ja === ext.ja)) {
            entry.extensionExamples.push(ext);
          }
        }
      }
    }

    for (const [key, meta] of Object.entries(this.userState.grammarMeta || {})) {
      if (!meta || meta.deletedAt) continue;
      if (meta.isCustom && meta.customData && !map.has(key)) {
        const c = meta.customData;
        map.set(key, {
          key,
          pattern: c.pattern,
          reading: c.reading || c.pattern,
          jlpt: c.jlpt || '自訂',
          meaningZh: c.meaningZh || '',
          nuance: c.nuance || '',
          connection: c.connection || '',
          articleExamples: [],
          extensionExamples: c.exampleJa
            ? [{ ja: c.exampleJa, zh: c.exampleZh || '', sourceLabel: '使用者手動新增例句', isAiGenerated: false }]
            : [],
          comparisons: c.comparison ? [{ pattern: '補充比較', difference: c.comparison }] : [],
          commonMistakes: c.commonMistake ? [{ wrong: c.commonMistake, right: '', explanation: '' }] : [],
          editionIds: [],
          isCustom: true,
          isBookmarked: Boolean(meta.isBookmarked),
          masteryLevel: meta.masteryLevel || 1,
          note: meta.note || '',
          srs: meta.srs || createInitialSrs(today),
          updatedAt: meta.updatedAt,
        });
      }
    }

    return [...map.values()];
  }

  _ensureVocabMeta(word) {
    const key = normalizeKey(word);
    if (!this.userState.vocabMeta[key]) {
      this.userState.vocabMeta[key] = {
        isCustom: false,
        customData: null,
        isBookmarked: false,
        masteryLevel: 1,
        note: '',
        srs: createInitialSrs(),
        deletedAt: null,
        updatedAt: new Date().toISOString(),
      };
    }
    return { key, meta: this.userState.vocabMeta[key] };
  }

  _ensureGrammarMeta(pattern) {
    const key = normalizeKey(pattern);
    if (!this.userState.grammarMeta[key]) {
      this.userState.grammarMeta[key] = {
        isCustom: false,
        customData: null,
        isBookmarked: false,
        masteryLevel: 1,
        note: '',
        srs: createInitialSrs(),
        deletedAt: null,
        updatedAt: new Date().toISOString(),
      };
    }
    return { key, meta: this.userState.grammarMeta[key] };
  }

  toggleVocabBookmark(word) {
    const { meta } = this._ensureVocabMeta(word);
    meta.isBookmarked = !meta.isBookmarked;
    meta.updatedAt = new Date().toISOString();
    this.userState.updatedAt = meta.updatedAt;
    this._notify('vocab');
    return meta.isBookmarked;
  }

  setVocabMastery(word, level) {
    const { meta } = this._ensureVocabMeta(word);
    meta.masteryLevel = Math.max(1, Math.min(5, Number(level) || 1));
    meta.updatedAt = new Date().toISOString();
    this.userState.updatedAt = meta.updatedAt;
    this._notify('vocab');
  }

  saveVocabNote(word, note) {
    const { meta } = this._ensureVocabMeta(word);
    meta.note = String(note || '');
    meta.updatedAt = new Date().toISOString();
    this.userState.updatedAt = meta.updatedAt;
    this._notify('vocab-note');
  }

  addCustomVocab(payload) {
    const key = normalizeKey(payload.word);
    if (!key) throw new Error('請輸入單字');
    const nowIso = new Date().toISOString();
    const prev = this.userState.vocabMeta[key];
    this.userState.vocabMeta[key] = {
      isCustom: true,
      customData: {
        word: payload.word.trim(),
        reading: (payload.reading || '').trim(),
        pos: (payload.pos || '名詞').trim(),
        jlpt: (payload.jlpt || '自訂').trim(),
        meaningZh: (payload.meaningZh || '').trim(),
        collocations: Array.isArray(payload.collocations)
          ? payload.collocations
          : String(payload.collocations || '')
              .split(/[,、\n]/)
              .map((s) => s.trim())
              .filter(Boolean),
        context: (payload.context || '手動新增單字').trim(),
        exampleJa: (payload.exampleJa || '').trim(),
        exampleZh: (payload.exampleZh || '').trim(),
      },
      isBookmarked: payload.isBookmarked !== undefined ? Boolean(payload.isBookmarked) : true,
      masteryLevel: Math.max(1, Math.min(5, Number(payload.masteryLevel) || 1)),
      note: String(payload.note || ''),
      srs: prev?.srs || createInitialSrs(),
      deletedAt: null,
      updatedAt: nowIso,
    };
    this.userState.updatedAt = nowIso;
    this._notify('vocab');
    return key;
  }

  deleteCustomVocab(word) {
    const key = normalizeKey(word);
    if (this.userState.vocabMeta[key]?.isCustom) {
      const nowIso = new Date().toISOString();
      this.userState.vocabMeta[key].deletedAt = nowIso;
      this.userState.vocabMeta[key].updatedAt = nowIso;
      this.userState.updatedAt = nowIso;
      this._notify('vocab');
    }
  }

  toggleGrammarBookmark(pattern) {
    const { meta } = this._ensureGrammarMeta(pattern);
    meta.isBookmarked = !meta.isBookmarked;
    meta.updatedAt = new Date().toISOString();
    this.userState.updatedAt = meta.updatedAt;
    this._notify('grammar');
    return meta.isBookmarked;
  }

  setGrammarMastery(pattern, level) {
    const { meta } = this._ensureGrammarMeta(pattern);
    meta.masteryLevel = Math.max(1, Math.min(5, Number(level) || 1));
    meta.updatedAt = new Date().toISOString();
    this.userState.updatedAt = meta.updatedAt;
    this._notify('grammar');
  }

  saveGrammarNote(pattern, note) {
    const { meta } = this._ensureGrammarMeta(pattern);
    meta.note = String(note || '');
    meta.updatedAt = new Date().toISOString();
    this.userState.updatedAt = meta.updatedAt;
    this._notify('grammar-note');
  }

  addCustomGrammar(payload) {
    const key = normalizeKey(payload.pattern);
    if (!key) throw new Error('請輸入文法名稱');
    const nowIso = new Date().toISOString();
    const prev = this.userState.grammarMeta[key];
    this.userState.grammarMeta[key] = {
      isCustom: true,
      customData: {
        pattern: payload.pattern.trim(),
        reading: (payload.reading || payload.pattern).trim(),
        jlpt: (payload.jlpt || '自訂').trim(),
        meaningZh: (payload.meaningZh || '').trim(),
        nuance: (payload.nuance || '').trim(),
        connection: (payload.connection || '').trim(),
        exampleJa: (payload.exampleJa || '').trim(),
        exampleZh: (payload.exampleZh || '').trim(),
        comparison: (payload.comparison || '').trim(),
        commonMistake: (payload.commonMistake || '').trim(),
      },
      isBookmarked: payload.isBookmarked !== undefined ? Boolean(payload.isBookmarked) : true,
      masteryLevel: Math.max(1, Math.min(5, Number(payload.masteryLevel) || 1)),
      note: String(payload.note || ''),
      srs: prev?.srs || createInitialSrs(),
      deletedAt: null,
      updatedAt: nowIso,
    };
    this.userState.updatedAt = nowIso;
    this._notify('grammar');
    return key;
  }

  deleteCustomGrammar(pattern) {
    const key = normalizeKey(pattern);
    if (this.userState.grammarMeta[key]?.isCustom) {
      const nowIso = new Date().toISOString();
      this.userState.grammarMeta[key].deletedAt = nowIso;
      this.userState.grammarMeta[key].updatedAt = nowIso;
      this.userState.updatedAt = nowIso;
      this._notify('grammar');
    }
  }

  /**
   * Apply SRS rating to a vocab or grammar item and record daily review log.
   */
  recordSrsReview(itemType, itemKey, rating, todayStr = getTodayTaipeiDate()) {
    const { meta } = itemType === 'grammar' ? this._ensureGrammarMeta(itemKey) : this._ensureVocabMeta(itemKey);
    const result = reviewSrsItem(meta.srs, meta.masteryLevel, rating, todayStr);
    meta.srs = result.srs;
    meta.masteryLevel = result.masteryLevel;
    meta.updatedAt = new Date().toISOString();
    this._touchDailyLog(todayStr, {
      reviewDelta: 1,
      correctDelta: rating === 'good' || rating === 'easy' ? 1 : 0,
    });
    this.userState.updatedAt = meta.updatedAt;
    this._notify('srs');
    return result;
  }

  // Standalone & highlight-extracted notes
  saveNote({ id = null, editionId = null, sourceType = 'free', title = '', quoteText = '', content = '', tags = [] }) {
    const nowIso = new Date().toISOString();
    const noteId = id || `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const prev = this.userState.notes[noteId];
    const cleanTags = Array.isArray(tags)
      ? tags.map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean)
      : String(tags || '')
          .split(/[,、#\s]+/)
          .map((t) => t.trim())
          .filter(Boolean);

    this.userState.notes[noteId] = {
      id: noteId,
      editionId: editionId || prev?.editionId || null,
      sourceType: sourceType || prev?.sourceType || 'free',
      title: String(title || '').trim(),
      quoteText: String(quoteText || '').trim(),
      content: String(content || '').trim(),
      tags: [...new Set(cleanTags)],
      createdAt: prev?.createdAt || nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    this.userState.updatedAt = nowIso;
    this._notify('notes');
    return this.userState.notes[noteId];
  }

  deleteNote(noteId) {
    const existing = this.userState.notes[noteId];
    if (!existing) return;
    const nowIso = new Date().toISOString();
    existing.deletedAt = nowIso;
    existing.updatedAt = nowIso;
    this.userState.updatedAt = nowIso;
    this._notify('notes');
  }

  /**
   * Unified notes list combining:
   * - Standalone & highlight-added notes
   * - Article reading notes
   * - Vocabulary notes
   * - Grammar notes
   */
  getAllUnifiedNotes() {
    const list = [];

    for (const note of Object.values(this.userState.notes || {})) {
      if (!note || note.deletedAt) continue;
      const ed = note.editionId ? this.editions.find((e) => e.id === note.editionId) : null;
      list.push({
        ...note,
        editableId: note.id,
        editionTitle: ed?.titleJa || '',
        editionDate: ed?.date || '',
      });
    }

    for (const [editionId, st] of Object.entries(this.userState.articleStates || {})) {
      if (!st?.readingNote?.trim()) continue;
      const ed = this.editions.find((e) => e.id === editionId);
      list.push({
        id: `article-note-${editionId}`,
        editionId,
        sourceType: 'article',
        title: ed ? `《${ed.titleZh || ed.titleJa}》閱讀筆記` : `${editionId} 閱讀筆記`,
        quoteText: '',
        content: st.readingNote,
        tags: st.noteTags || [],
        createdAt: st.updatedAt || `${editionId}T00:00:00Z`,
        updatedAt: st.updatedAt || `${editionId}T00:00:00Z`,
        editionTitle: ed?.titleJa || '',
        editionDate: ed?.date || editionId,
      });
    }

    for (const v of this.getMergedVocabulary()) {
      if (!v.note?.trim()) continue;
      const firstEdId = v.editionIds[0] || null;
      const ed = firstEdId ? this.editions.find((e) => e.id === firstEdId) : null;
      list.push({
        id: `vocab-note-${v.key}`,
        vocabKey: v.key,
        editionId: firstEdId,
        sourceType: 'vocab',
        title: `單字筆記：${v.word}（${v.reading}）`,
        quoteText: v.meaningZh,
        content: v.note,
        tags: ['單字', v.jlpt || 'N1'],
        createdAt: v.updatedAt || new Date().toISOString(),
        updatedAt: v.updatedAt || new Date().toISOString(),
        editionTitle: ed?.titleJa || '',
        editionDate: ed?.date || '',
      });
    }

    for (const g of this.getMergedGrammar()) {
      if (!g.note?.trim()) continue;
      const firstEdId = g.editionIds[0] || null;
      const ed = firstEdId ? this.editions.find((e) => e.id === firstEdId) : null;
      list.push({
        id: `grammar-note-${g.key}`,
        grammarKey: g.key,
        editionId: firstEdId,
        sourceType: 'grammar',
        title: `文法筆記：${g.pattern}`,
        quoteText: g.meaningZh,
        content: g.note,
        tags: ['文法', g.jlpt || 'N1'],
        createdAt: g.updatedAt || new Date().toISOString(),
        updatedAt: g.updatedAt || new Date().toISOString(),
        editionTitle: ed?.titleJa || '',
        editionDate: ed?.date || '',
      });
    }

    list.sort((a, b) => (Date.parse(b.updatedAt || 0) || 0) - (Date.parse(a.updatedAt || 0) || 0));
    return list;
  }

  getDueReviewPool(todayStr = getTodayTaipeiDate()) {
    const vocab = this.getMergedVocabulary().map((v) => ({ ...v, itemType: 'vocab' }));
    const grammar = this.getMergedGrammar().map((g) => ({ ...g, itemType: 'grammar' }));
    const all = [...vocab, ...grammar];
    return all.filter((item) => isItemDue(item.srs, todayStr));
  }

  computeStreaks(todayStr = getTodayTaipeiDate()) {
    const activeDates = new Set();
    for (const [dateStr, log] of Object.entries(this.userState.reviewLogs || {})) {
      if ((log.readCount || 0) > 0 || (log.reviewCount || 0) > 0) {
        activeDates.add(dateStr);
      }
    }
    for (const st of Object.values(this.userState.articleStates || {})) {
      if (st?.isRead && st.readAt) {
        activeDates.add(getTodayTaipeiDate(new Date(st.readAt)));
      }
    }

    const sorted = [...activeDates].sort();
    let longest = 0;
    let run = 0;
    let prev = null;
    for (const d of sorted) {
      if (prev && addDaysToDate(prev, 1) === d) {
        run += 1;
      } else {
        run = 1;
      }
      longest = Math.max(longest, run);
      prev = d;
    }

    let current = 0;
    let cursor = activeDates.has(todayStr) ? todayStr : addDaysToDate(todayStr, -1);
    while (activeDates.has(cursor)) {
      current += 1;
      cursor = addDaysToDate(cursor, -1);
    }

    return { current, longest, activeDates };
  }

  computeDashboardStats(todayStr = getTodayTaipeiDate()) {
    const vocab = this.getMergedVocabulary();
    const grammar = this.getMergedGrammar();
    const duePool = this.getDueReviewPool(todayStr);
    const { current: streakCurrent, longest: streakLongest, activeDates } = this.computeStreaks(todayStr);

    const readEditionIds = Object.entries(this.userState.articleStates || {})
      .filter(([, st]) => st?.isRead)
      .map(([id]) => id);
    const monthPrefix = todayStr.slice(0, 7);
    const monthReadCount = Object.entries(this.userState.articleStates || {}).filter(([, st]) => {
      if (!st?.isRead) return false;
      const readDate = st.readAt ? getTodayTaipeiDate(new Date(st.readAt)) : '';
      return readDate.startsWith(monthPrefix);
    }).length;

    // Weekly progress (last 7 days ending todayStr)
    const weeklyProgress = [];
    const weekdayNames = ['日', '一', '二', '三', '四', '五', '六'];
    for (let i = 6; i >= 0; i--) {
      const d = addDaysToDate(todayStr, -i);
      const [y, m, day] = d.split('-').map(Number);
      const wd = weekdayNames[new Date(Date.UTC(y, m - 1, day)).getUTCDay()];
      const log = this.userState.reviewLogs[d] || { readCount: 0, reviewCount: 0, correctCount: 0 };
      weeklyProgress.push({
        date: d,
        label: `${m}/${day}`,
        weekday: wd,
        readCount: log.readCount || 0,
        reviewCount: log.reviewCount || 0,
        active: activeDates.has(d),
      });
    }

    // Monthly records (all days of current month)
    const [curYear, curMonth] = todayStr.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(curYear, curMonth, 0)).getUTCDate();
    const monthlyRecords = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const d = `${curYear}-${String(curMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const log = this.userState.reviewLogs[d] || { readCount: 0, reviewCount: 0 };
      monthlyRecords.push({
        date: d,
        day,
        readCount: log.readCount || 0,
        reviewCount: log.reviewCount || 0,
        totalActivity: (log.readCount || 0) + (log.reviewCount || 0),
        active: activeDates.has(d),
      });
    }

    // Topic distribution (all archived editions + read highlight)
    const topicCounts = {};
    for (const ed of this.editions) {
      const cat = ed.category || '総合';
      if (!topicCounts[cat]) topicCounts[cat] = { category: cat, total: 0, read: 0 };
      topicCounts[cat].total += 1;
      if (this.userState.articleStates[ed.id]?.isRead) {
        topicCounts[cat].read += 1;
      }
    }

    // Mastery distribution for vocab + grammar
    const masteryDistribution = [1, 2, 3, 4, 5].map((lvl) => ({
      level: lvl,
      count: [...vocab, ...grammar].filter((item) => (item.masteryLevel || 1) === lvl).length,
    }));

    return {
      totalEditions: this.editions.length,
      totalRead: readEditionIds.length,
      monthRead: monthReadCount,
      streakCurrent,
      streakLongest,
      totalVocab: vocab.length,
      bookmarkedVocab: vocab.filter((v) => v.isBookmarked).length,
      totalGrammar: grammar.length,
      bookmarkedGrammar: grammar.filter((g) => g.isBookmarked).length,
      totalNotes: this.getAllUnifiedNotes().length,
      dueReviewCount: duePool.length,
      weakVocabCount: vocab.filter((v) => (v.masteryLevel || 1) <= 2).length,
      weeklyProgress,
      monthlyRecords,
      topicDistribution: Object.values(topicCounts),
      masteryDistribution,
    };
  }

  exportBackupJson() {
    return JSON.stringify(
      {
        app: APP_CONFIG.shortName,
        exportedAt: new Date().toISOString(),
        userState: this.userState,
      },
      null,
      2,
    );
  }

  importBackupJson(rawJson) {
    const parsed = JSON.parse(rawJson);
    const incoming = parsed.userState || parsed;
    if (!incoming || typeof incoming !== 'object' || !incoming.preferences) {
      throw new Error('備份檔案格式不正確');
    }
    this.userState = mergeUserStates(this.userState, incoming);
    this._ensureInitialSrsEntries();
    this._notify('import');
  }

  applyMergedRemoteState(remoteState) {
    this.userState = mergeUserStates(this.userState, remoteState);
    this._ensureInitialSrsEntries();
    this._notify('sync');
  }

  resetLocalState() {
    this.userState = createEmptyUserState();
    this._ensureInitialSrsEntries();
    this._notify('reset');
  }
}
