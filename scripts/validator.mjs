import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWED_JP_MEDIA_DOMAINS = [
  'nhk.or.jp',
  'news.web.nhk',
  'nikkei.com',
  'yomiuri.co.jp',
  'asahi.com',
  'mainichi.jp',
  'sankei.com',
  '47news.jp',
  'kyodo.co.jp',
  'jiji.com',
];

export const REQUIRED_IMPACT_DISCLAIMER = '以下是整理者的分析，不是新聞內容。';

export function isAllowedJapaneseMediaUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_JP_MEDIA_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

export function getArticlePlainText(article) {
  if (!article || !Array.isArray(article.paragraphs)) return '';
  return article.paragraphs.map((p) => (p.ja || '').trim()).join('');
}

export function countArticleChars(article) {
  return [...getArticlePlainText(article).replace(/\s+/g, '')].length;
}

export function validateEdition(edition) {
  const errors = [];
  if (!edition || typeof edition !== 'object') {
    return { valid: false, errors: ['Edition must be an object'] };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(edition.date || '')) {
    errors.push('edition.date must follow YYYY-MM-DD format');
  }
  if (!edition.id || edition.id !== edition.date) {
    errors.push('edition.id must match edition.date');
  }
  if (!edition.titleJa || edition.titleJa.trim().length < 6) {
    errors.push('edition.titleJa is required');
  }
  if (!edition.titleZh || edition.titleZh.trim().length < 4) {
    errors.push('edition.titleZh is required');
  }
  if (!edition.source || !edition.source.name) {
    errors.push('edition.source.name is required');
  }
  if (!isAllowedJapaneseMediaUrl(edition.source?.url)) {
    errors.push(`edition.source.url must point to a verified Japanese mainstream media domain (${edition.source?.url || 'empty'})`);
  }
  if (!edition.source?.publishedAt || Number.isNaN(Date.parse(edition.source.publishedAt))) {
    errors.push('edition.source.publishedAt must be a valid ISO timestamp');
  }

  // Lawful excerpt check
  const excerptLen = [...(edition.originalExcerpt?.text || '').trim()].length;
  if (excerptLen < 20 || excerptLen > 320) {
    errors.push(`originalExcerpt.text should be a concise lawful excerpt (20-320 chars, got ${excerptLen})`);
  }
  if (!edition.originalExcerpt?.attribution) {
    errors.push('originalExcerpt.attribution is required');
  }

  // Adapted N1 article check (500-1000 chars)
  if (edition.article?.isAdapted !== true) {
    errors.push('edition.article.isAdapted must be true');
  }
  if (!edition.article?.adaptationNotice) {
    errors.push('edition.article.adaptationNotice is required');
  }
  const paragraphs = edition.article?.paragraphs || [];
  if (!Array.isArray(paragraphs) || paragraphs.length < 2) {
    errors.push('edition.article.paragraphs must contain at least 2 paragraphs');
  } else {
    paragraphs.forEach((p, idx) => {
      if (!p.ja || !p.jaRuby || !p.zh) {
        errors.push(`Paragraph ${idx + 1} must include ja, jaRuby, and zh`);
      }
    });
  }
  const charCount = countArticleChars(edition.article);
  if (charCount < 500 || charCount > 1000) {
    errors.push(`Adapted article must be 500-1000 Japanese characters (got ${charCount})`);
  }

  // Three key points
  if (!Array.isArray(edition.keyPoints) || edition.keyPoints.length !== 3) {
    errors.push('edition.keyPoints must contain exactly 3 items');
  }

  // Impact analysis with mandatory disclaimer + facts/inferences separation
  if (!edition.impactAnalysis?.disclaimer?.includes(REQUIRED_IMPACT_DISCLAIMER)) {
    errors.push(`impactAnalysis.disclaimer must include "${REQUIRED_IMPACT_DISCLAIMER}"`);
  }
  if (!Array.isArray(edition.impactAnalysis?.facts) || edition.impactAnalysis.facts.length < 1) {
    errors.push('impactAnalysis.facts must contain at least 1 verified fact');
  }
  if (!Array.isArray(edition.impactAnalysis?.inferences) || edition.impactAnalysis.inferences.length < 1) {
    errors.push('impactAnalysis.inferences must contain at least 1 clearly labeled inference');
  }

  // 5 vocabulary items
  if (!Array.isArray(edition.vocabulary) || edition.vocabulary.length !== 5) {
    errors.push('edition.vocabulary must contain exactly 5 items');
  } else {
    edition.vocabulary.forEach((v, idx) => {
      if (!v.word || !v.reading || !v.pos || !v.meaningZh) {
        errors.push(`Vocabulary #${idx + 1} missing word/reading/pos/meaningZh`);
      }
      if (!v.newsExample?.ja || !v.newsExample?.zh || !v.newsExample?.sourceLabel) {
        errors.push(`Vocabulary #${idx + 1} missing complete newsExample with sourceLabel`);
      }
      if (!Array.isArray(v.collocations) || v.collocations.length < 1) {
        errors.push(`Vocabulary #${idx + 1} missing collocations`);
      }
      if (!v.context) {
        errors.push(`Vocabulary #${idx + 1} missing context`);
      }
      if (!v.extensionExample?.ja || !v.extensionExample?.zh || !v.extensionExample?.sourceLabel) {
        errors.push(`Vocabulary #${idx + 1} missing extensionExample with sourceLabel`);
      }
    });
  }

  // 1 featured grammar
  const g = edition.grammar;
  if (!g || !g.pattern || !g.meaningZh || !g.nuance || !g.connection) {
    errors.push('edition.grammar missing core fields (pattern, meaningZh, nuance, connection)');
  }
  if (!g?.articleExample?.ja || !g?.articleExample?.zh) {
    errors.push('edition.grammar.articleExample missing ja/zh');
  }
  if (!Array.isArray(g?.extensionExamples) || g.extensionExamples.length < 1) {
    errors.push('edition.grammar.extensionExamples must have at least 1 example');
  }
  if (!Array.isArray(g?.comparisons) || g.comparisons.length < 1) {
    errors.push('edition.grammar.comparisons must have at least 1 comparison');
  }
  if (!Array.isArray(g?.commonMistakes) || g.commonMistakes.length < 1) {
    errors.push('edition.grammar.commonMistakes must have at least 1 common mistake');
  }

  return { valid: errors.length === 0, errors, charCount };
}

/**
 * Safely appends a new edition without ever deleting or overwriting historical editions.
 * If an edition for the same date already exists:
 * - when force=false (default): returns unchanged archive with skipped=true
 * - when force=true: replaces only that specific date entry while keeping all other dates intact
 */
export function appendEditionSafely(archive, newEdition, { force = false } = {}) {
  const existing = Array.isArray(archive?.editions) ? [...archive.editions] : [];
  const validation = validateEdition(newEdition);
  if (!validation.valid) {
    throw new Error(`Edition validation failed: ${validation.errors.join('; ')}`);
  }

  const idx = existing.findIndex((e) => e.date === newEdition.date);
  if (idx !== -1 && !force) {
    return {
      archive: {
        schemaVersion: archive?.schemaVersion || '1.0.0',
        updatedAt: archive?.updatedAt || new Date().toISOString(),
        editions: existing,
      },
      added: false,
      skipped: true,
    };
  }

  const maxIssue = existing.reduce((acc, item) => Math.max(acc, Number(item.issueNumber) || 0), 0);
  const prepared = {
    ...newEdition,
    issueNumber: idx !== -1 ? existing[idx].issueNumber : maxIssue + 1,
  };

  if (idx !== -1) {
    existing[idx] = prepared;
  } else {
    existing.unshift(prepared);
  }

  // Sort newest first permanently
  existing.sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return {
    archive: {
      schemaVersion: archive?.schemaVersion || '1.0.0',
      updatedAt: new Date().toISOString(),
      editions: existing,
    },
    added: true,
    skipped: false,
  };
}

/**
 * Records run telemetry to status.json.
 * On error: preserves lastSuccessAt, latestEditionDate, latestSource, totalEditions strictly!
 */
export function recordRunStatus(prevStatus, result) {
  const base = prevStatus && typeof prevStatus === 'object' ? prevStatus : {};
  const nowIso = result.runAt || new Date().toISOString();
  const prevHistory = Array.isArray(base.history) ? base.history : [];

  if (result.ok) {
    const entry = {
      runAt: nowIso,
      status: 'ok',
      editionDate: result.editionDate || base.latestEditionDate || null,
      source: result.source || base.latestSource || null,
      message: result.message || '每日晨報生成成功',
    };
    return {
      status: 'ok',
      lastRunAt: nowIso,
      lastSuccessAt: nowIso,
      latestEditionDate: result.editionDate || base.latestEditionDate || null,
      latestSource: result.source || base.latestSource || null,
      latestSourceUrl: result.sourceUrl || base.latestSourceUrl || null,
      totalEditions: typeof result.totalEditions === 'number' ? result.totalEditions : (base.totalEditions || 0),
      lastError: null,
      schedule: base.schedule || '每日台灣時間 07:30（UTC 23:30，含週末假日）',
      history: [entry, ...prevHistory].slice(0, 30),
    };
  }

  const errorMessage = String(result.error || '未知錯誤');
  const entry = {
    runAt: nowIso,
    status: 'error',
    editionDate: base.latestEditionDate || null,
    source: null,
    message: errorMessage,
  };
  return {
    status: 'error',
    lastRunAt: nowIso,
    lastSuccessAt: base.lastSuccessAt || null,
    latestEditionDate: base.latestEditionDate || null,
    latestSource: base.latestSource || null,
    latestSourceUrl: base.latestSourceUrl || null,
    totalEditions: base.totalEditions || 0,
    lastError: errorMessage,
    schedule: base.schedule || '每日台灣時間 07:30（UTC 23:30，含週末假日）',
    history: [entry, ...prevHistory].slice(0, 30),
  };
}

// CLI execution: validate data/editions.json & data/status.json
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const editionsPath = path.join(root, 'data', 'editions.json');
  const archive = JSON.parse(fs.readFileSync(editionsPath, 'utf8'));
  let hasError = false;
  for (const ed of archive.editions || []) {
    const res = validateEdition(ed);
    if (!res.valid) {
      hasError = true;
      console.error(`[INVALID] ${ed.date}:`, res.errors);
    } else {
      console.log(`[OK] ${ed.date} (${ed.source.name}) — ${res.charCount} 日本語文字`);
    }
  }
  if (hasError) process.exit(1);
}
