import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_JP_MEDIA_DOMAINS,
  REQUIRED_IMPACT_DISCLAIMER,
  appendEditionSafely,
  isAllowedJapaneseMediaUrl,
  recordRunStatus,
  validateEdition,
} from './validator.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDITIONS_PATH = path.join(ROOT_DIR, 'data', 'editions.json');
const STATUS_PATH = path.join(ROOT_DIR, 'data', 'status.json');

const RSS_FEEDS = [
  { name: '日本経済新聞', url: 'https://assets.wor.jp/rss/rdf/nikkei/news.rdf', categoryHint: '経済・商業', priority: 13 },
  { name: '読売新聞', url: 'https://assets.wor.jp/rss/rdf/yomiuri/latestnews.rdf', categoryHint: '社会・総合', priority: 12 },
  { name: '朝日新聞', url: 'https://www.asahi.com/rss/asahi/business.rdf', categoryHint: '経済・商業', priority: 12 },
  { name: '産経新聞', url: 'https://assets.wor.jp/rss/rdf/sankei/economy.rdf', categoryHint: '経済・商業', priority: 11 },
  { name: '毎日新聞', url: 'https://mainichi.jp/rss/etc/mainichi-flash.rss', categoryHint: '社会・総合', priority: 10 },
  { name: '朝日新聞', url: 'https://www.asahi.com/rss/asahi/newsheadlines.rdf', categoryHint: '社会・総合', priority: 10 },
  { name: 'NHK', url: 'https://www3.nhk.or.jp/rss/news/cat5.xml', categoryHint: '経済・商業', priority: 12 },
  { name: 'NHK', url: 'https://www3.nhk.or.jp/rss/news/cat0.xml', categoryHint: '社会・総合', priority: 10 },
];

const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];

function getTaipeiDateInfo(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  });
  const parts = Object.fromEntries(formatter.formatToParts(now).map((p) => [p.type, p.value]));
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const w = WEEKDAYS_ZH[weekdayMap[parts.weekday] ?? now.getDay()];
  const displayDate = `${Number(parts.year)}年${Number(parts.month)}月${Number(parts.day)}日（${w}）`;
  const isoTaipei = new Date(now.getTime() + 8 * 3600 * 1000).toISOString().replace('Z', '+08:00');
  return { dateStr, displayDate, isoTaipei };
}

function decodeXmlEntities(str = '') {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function normalizeArticleUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.pathname || parsed.pathname === '/') return '';
    parsed.searchParams.delete('ref');
    parsed.searchParams.delete('iref');
    return parsed.toString();
  } catch {
    return '';
  }
}

function parseRssItems(xml, feedMeta) {
  const items = [];
  const itemRegex = /<item[\s>]([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = decodeXmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '')
      .replace(/\s*[-｜|：]\s*(読売新聞|朝日新聞|毎日新聞|産経新聞|日本経済新聞|NHK).*$/i, '')
      .trim();
    const rawLink = decodeXmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '');
    const desc = decodeXmlEntities((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '');
    const pubRaw = decodeXmlEntities(
      (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) ||
        block.match(/<dc:date>([\s\S]*?)<\/dc:date>/i) ||
        [])[1] || '',
    );

    const publishedMs = Date.parse(pubRaw);
    if (!title || !rawLink || Number.isNaN(publishedMs)) continue;
    if (!isAllowedJapaneseMediaUrl(rawLink)) continue;

    // Reject bare domain homepages; require an actual article URL path
    const effectiveUrl = normalizeArticleUrl(rawLink);
    if (!effectiveUrl) continue;

    items.push({
      title,
      url: effectiveUrl,
      description: desc,
      publishedAt: new Date(publishedMs).toISOString(),
      publishedMs,
      sourceName: inferMediaName(effectiveUrl, feedMeta.name),
      categoryHint: feedMeta.categoryHint,
      priority: feedMeta.priority,
    });
  }
  return items;
}

function inferMediaName(url, fallback) {
  const host = new URL(url).hostname.toLowerCase();
  if (host.includes('nhk.or.jp') || host.includes('news.web.nhk')) return 'NHK';
  if (host.includes('nikkei.com')) return '日本経済新聞';
  if (host.includes('yomiuri.co.jp')) return '読売新聞';
  if (host.includes('asahi.com')) return '朝日新聞';
  if (host.includes('mainichi.jp')) return '毎日新聞';
  if (host.includes('sankei.com')) return '産経新聞';
  if (host.includes('47news.jp') || host.includes('kyodo.co.jp')) return '共同通信';
  if (host.includes('jiji.com')) return '時事通信';
  return fallback;
}

async function fetchRecentJapaneseNews(existingArchive, preferredCategory = '') {
  const nowMs = Date.now();
  const cutoffMs = nowMs - 24 * 60 * 60 * 1000;
  const usedUrls = new Set((existingArchive.editions || []).map((e) => e.source?.url));
  const usedTitles = new Set((existingArchive.editions || []).map((e) => e.titleJa));

  const candidates = [];
  for (const feed of RSS_FEEDS) {
    try {
      const res = await fetch(feed.url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JapanDailyReaderBot/1.0)' },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) continue;
      const xml = await res.text();
      const parsed = parseRssItems(xml, feed);
      for (const item of parsed) {
        if (item.publishedMs < cutoffMs) continue;
        if (usedUrls.has(item.url) || usedTitles.has(item.title)) continue;
        // Prefer substantial business/society/policy news over minor weather/obituary/sports
        if (/気象警報|震度|おくやみ|天気予報|宝くじ|プロ野球|大相撲|高校野球|競馬|PR/.test(item.title)) continue;
        const catBonus = preferredCategory && item.categoryHint.includes(preferredCategory) ? 5 : 0;
        const descBonus = item.description.length >= 60 ? 3 : 0;
        candidates.push({ ...item, score: item.priority + catBonus + descBonus });
      }
    } catch {
      // Continue trying remaining feeds
    }
  }

  candidates.sort((a, b) => b.score - a.score || b.publishedMs - a.publishedMs);
  return candidates;
}

async function fetchLeadParagraph(candidate) {
  const snippets = [];
  if (candidate.description && candidate.description.length >= 20) {
    snippets.push(candidate.description);
  }
  try {
    const res = await fetch(candidate.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'ja,en;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const html = await res.text();
      const metaDesc =
        (html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
          html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
          html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property=["']og:description["']|name=["']description["'])/i) ||
          [])[1] || '';
      const cleanMeta = decodeXmlEntities(metaDesc);
      if (cleanMeta.length >= 30 && !snippets.includes(cleanMeta)) {
        snippets.push(cleanMeta);
      }

      const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
        .map((m) => decodeXmlEntities(m[1]))
        .filter(
          (p) =>
            p.length >= 35 &&
            !/Cookie|JavaScript|著作権|会員登録|ログイン|購読|無料登録|有料記事|おすすめ記事|プライバシー/.test(p),
        );
      for (const p of paragraphs.slice(0, 6)) {
        if (!snippets.some((s) => s.includes(p.slice(0, 25)))) {
          snippets.push(p);
        }
      }
    }
  } catch {
    // Fall back to RSS description if page blocks direct fetch
  }
  return snippets.join('\n').slice(0, 2200);
}

function buildGeminiPrompt({ candidate, articleContext, dateInfo }) {
  return `你是專業的「日本視角・JLPT N1／商務日文教材總編輯」。請嚴格依據以下過去 24 小時內真實日本主流媒體新聞素材，生成一份結構完整且 100% 忠於事實的每日晨報 JSON。

【嚴格事實規範】
1. 絕對不得捏造任何數據、機構名稱、引言或新聞未提及的事實。
2. 所有數字與事實必須完全來自下列原始素材。
3. originalExcerpt.text 必須為依法合理引用的簡短原文導言摘錄（50～200 字），不得全文照抄。
4. article.paragraphs 為清楚標示為編寫教材的 JLPT N1／商務日文精讀文章，全文純日文字數（不含 ruby 標記與空白）必須嚴格介於 580～880 字之間，分成 3～4 段；每段必須提供 ja、jaRuby（使用標準 HTML <ruby>漢字<rt>ふりがな</rt></ruby>）與 zh（自然流暢的繁體中文翻譯）。
5. impactAnalysis.disclaimer 必須一字不差地填寫：「${REQUIRED_IMPACT_DISCLAIMER}」，並清楚拆分 facts（新聞確認事實）與 inferences（整理者基於事實的解讀與推測）。
6. vocabulary 必須剛好 5 個 JLPT N1／商務核心單字，且這 5 個單字必須實際出現在 article.paragraphs 的 ja 本文中！每個單字需包含 newsExample（附來源標示）與 extensionExample（明確標示 isAiGenerated: true 與 sourceLabel: "AI 編寫延伸例句"）。
7. grammar 必須剛好 1 個實際出現在 article.paragraphs 的 ja 本文中的 JLPT N1／商務文法，含意思、語感、接續、本文例句、2 個延伸例句（標示 AI 編寫）、相似文法比較（至少 2 組）、常見錯誤（至少 2 組）。

【真實新聞素材】
- 晨報日期：${dateInfo.dateStr}（${dateInfo.displayDate}）
- 媒體來源：${candidate.sourceName}
- 原始標題：${candidate.title}
- 原始網址：${candidate.url}
- 發布時間：${candidate.publishedAt}
- 分類參考：${candidate.categoryHint}
- 素材內容：
${articleContext}

【輸出格式】
只輸出純 JSON 物件，不要加 markdown code fence，必須完全符合以下 schema：
{
  "id": "${dateInfo.dateStr}",
  "date": "${dateInfo.dateStr}",
  "displayDate": "${dateInfo.displayDate}",
  "category": "政策・科技 | 経済・商業 | 社会・生活 | 国際・外交 | 科技・文化 擇一",
  "tags": ["標籤1", "標籤2", "標籤3"],
  "source": {
    "name": "${candidate.sourceName}",
    "url": "${candidate.url}",
    "publishedAt": "${candidate.publishedAt}",
    "publishedLabel": "YYYY年M月D日 HH:MM JST",
    "country": "JP"
  },
  "titleJa": "${candidate.title}",
  "titleJaRuby": "帶<ruby>標註的原始日文標題",
  "titleZh": "精準繁體中文標題",
  "originalExcerpt": {
    "text": "50～200字原文導言摘錄",
    "attribution": "出典：${candidate.sourceName}｜依法合理引用原文導言摘錄"
  },
  "article": {
    "isAdapted": true,
    "adaptationNotice": "編寫精讀文章｜JLPT N1・商務日文教材（依據${candidate.sourceName}原報導事實改寫，非原文全文轉載）",
    "level": "JLPT N1・商務日文",
    "paragraphs": [
      { "id": "p1", "ja": "...", "jaRuby": "...", "zh": "..." }
    ]
  },
  "keyPoints": [
    { "title": "重點一標題", "detail": "重點一說明" },
    { "title": "重點二標題", "detail": "重點二說明" },
    { "title": "重點三標題", "detail": "重點三說明" }
  ],
  "impactAnalysis": {
    "disclaimer": "${REQUIRED_IMPACT_DISCLAIMER}",
    "facts": ["已確認的新聞事實1", "已確認的新聞事實2"],
    "inferences": ["整理者的推測與觀察1", "整理者的推測與觀察2"]
  },
  "vocabulary": [
    {
      "id": "v-${dateInfo.dateStr.replace(/-/g, '')}-1",
      "word": "單字",
      "reading": "よみかた",
      "pos": "詞性",
      "jlpt": "N1",
      "colorKey": "teal | coral | indigo | amber | sage 依序不重複",
      "meaningZh": "繁中意思",
      "newsExample": { "ja": "...", "zh": "...", "sourceLabel": "出自本篇精讀文章（依據${candidate.sourceName}報導改寫）" },
      "collocations": ["搭配1（中譯）", "搭配2（中譯）", "搭配3（中譯）"],
      "context": "使用情境與語域說明",
      "extensionExample": { "ja": "...", "zh": "...", "sourceLabel": "AI 編寫延伸例句", "isAiGenerated": true }
    }
  ],
  "grammar": {
    "id": "g-${dateInfo.dateStr.replace(/-/g, '')}-1",
    "pattern": "〜文法句型",
    "reading": "〜よみ",
    "jlpt": "N1",
    "meaningZh": "繁中意思",
    "nuance": "語感與使用時機",
    "connection": "接續規則",
    "articleExample": { "ja": "...", "zh": "...", "sourceLabel": "出自本篇精讀文章" },
    "extensionExamples": [
      { "ja": "...", "zh": "...", "sourceLabel": "AI 編寫延伸例句", "isAiGenerated": true },
      { "ja": "...", "zh": "...", "sourceLabel": "AI 編寫延伸例句", "isAiGenerated": true }
    ],
    "comparisons": [
      { "pattern": "〜本文文法", "difference": "..." },
      { "pattern": "〜相似文法", "difference": "..." }
    ],
    "commonMistakes": [
      { "wrong": "× 錯誤例句", "right": "○ 正確例句", "explanation": "錯誤原因說明" }
    ]
  }
}`;
}

const FALLBACK_GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
];

function parseModelVersionScore(name) {
  const m = name.match(/gemini-(\d+)(?:\.(\d+))?-flash(-lite)?$/i);
  if (!m) return -1;
  const major = Number(m[1]) || 0;
  const minor = Number(m[2]) || 0;
  const isLite = Boolean(m[3]);
  // Prefer newer major.minor, and standard flash slightly over flash-lite
  return major * 1000 + minor * 10 + (isLite ? 0 : 5);
}

async function discoverActiveFlashModels(apiKey) {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return FALLBACK_GEMINI_MODELS;
    const data = await res.json();
    const discovered = (data.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((name) => /^gemini-/i.test(name) && /flash/i.test(name))
      .filter((name) => !/(tts|image|omni|audio|video|exp|preview|2\.0|2\.5)/i.test(name));

    discovered.sort((a, b) => parseModelVersionScore(b) - parseModelVersionScore(a));
    return [...new Set([...discovered, ...FALLBACK_GEMINI_MODELS])];
  } catch {
    return FALLBACK_GEMINI_MODELS;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGemini(apiKey, prompt) {
  const models = await discoverActiveFlashModels(apiKey);
  const errors = [];

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.35,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(90000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          errors.push(`${model}(#${attempt}) HTTP ${res.status}: ${errText.slice(0, 160)}`);
          // Retry once on transient overload/rate-limit; move on immediately for 404/400
          if ((res.status === 503 || res.status === 429) && attempt === 1) {
            await sleep(2500);
            continue;
          }
          break;
        }

        const payload = await res.json();
        const parts = payload?.candidates?.[0]?.content?.parts || [];
        const rawText = parts
          .filter((p) => !p.thought && typeof p.text === 'string')
          .map((p) => p.text)
          .join('')
          .trim();

        if (!rawText) {
          errors.push(`${model}(#${attempt}) returned empty content`);
          break;
        }

        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        console.log(`[INFO] Gemini succeeded with model: ${model}`);
        return JSON.parse(cleaned);
      } catch (err) {
        errors.push(`${model}(#${attempt}) ${err.message}`);
        if (attempt === 1) {
          await sleep(1500);
          continue;
        }
        break;
      }
    }
  }

  throw new Error(`Gemini API 所有可用模型皆呼叫失敗：${errors.slice(0, 4).join(' | ')}`);
}

function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function main() {
  const dateInfo = getTaipeiDateInfo();
  const force = String(process.env.FORCE_REGENERATE || '').toLowerCase() === 'true';
  const preferredCategory = (process.env.PREFERRED_CATEGORY || '').trim();
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();

  const existingArchive = readJsonSafe(EDITIONS_PATH, { schemaVersion: '1.0.0', updatedAt: null, editions: [] });
  const prevStatus = readJsonSafe(STATUS_PATH, {});

  try {
    if (!force && existingArchive.editions.some((e) => e.date === dateInfo.dateStr)) {
      console.log(`[SKIP] Edition for ${dateInfo.dateStr} already exists. Preserving existing archive.`);
      const updatedStatus = recordRunStatus(prevStatus, {
        ok: true,
        runAt: dateInfo.isoTaipei,
        editionDate: dateInfo.dateStr,
        source: existingArchive.editions[0]?.source?.name,
        sourceUrl: existingArchive.editions[0]?.source?.url,
        totalEditions: existingArchive.editions.length,
        message: `今日（${dateInfo.dateStr}）晨報已存在，保留既有內容不覆蓋`,
      });
      fs.writeFileSync(STATUS_PATH, `${JSON.stringify(updatedStatus, null, 2)}\n`, 'utf8');
      return;
    }

    if (!apiKey) {
      throw new Error('缺少 GEMINI_API_KEY Secret（請至 GitHub Repository Settings -> Secrets 設定）。已保留既有晨報資料，不捏造假新聞。');
    }

    const candidates = await fetchRecentJapaneseNews(existingArchive, preferredCategory);
    if (candidates.length === 0) {
      throw new Error(`過去 24 小時內未能自白名單日本主流媒體（${ALLOWED_JP_MEDIA_DOMAINS.slice(0, 6).join(', ')}）取得未重複的新聞。已保留既有資料。`);
    }

    let generatedEdition = null;
    let chosenCandidate = null;
    let lastValidationErrors = [];

    for (const candidate of candidates.slice(0, 3)) {
      const articleContext = await fetchLeadParagraph(candidate);
      if (articleContext.length < 40) continue;

      const prompt = buildGeminiPrompt({ candidate, articleContext, dateInfo });
      const rawEdition = await callGemini(apiKey, prompt);

      // Enforce verified source metadata so AI can never alter URL/source
      rawEdition.id = dateInfo.dateStr;
      rawEdition.date = dateInfo.dateStr;
      rawEdition.displayDate = dateInfo.displayDate;
      rawEdition.source = {
        ...rawEdition.source,
        name: candidate.sourceName,
        url: candidate.url,
        publishedAt: candidate.publishedAt,
        country: 'JP',
      };

      const check = validateEdition(rawEdition);
      if (check.valid) {
        generatedEdition = rawEdition;
        chosenCandidate = candidate;
        break;
      }
      lastValidationErrors = check.errors;
    }

    if (!generatedEdition) {
      throw new Error(`晨報內容驗證未通過（${lastValidationErrors.join('; ') || '無合適素材'}）。已保留既有晨報資料，不寫入異常內容。`);
    }

    const { archive: nextArchive } = appendEditionSafely(existingArchive, generatedEdition, { force });
    fs.writeFileSync(EDITIONS_PATH, `${JSON.stringify(nextArchive, null, 2)}\n`, 'utf8');

    const updatedStatus = recordRunStatus(prevStatus, {
      ok: true,
      runAt: dateInfo.isoTaipei,
      editionDate: generatedEdition.date,
      source: chosenCandidate.sourceName,
      sourceUrl: chosenCandidate.url,
      totalEditions: nextArchive.editions.length,
      message: `成功生成 ${generatedEdition.date} 晨報（來源：${chosenCandidate.sourceName}）`,
    });
    fs.writeFileSync(STATUS_PATH, `${JSON.stringify(updatedStatus, null, 2)}\n`, 'utf8');
    console.log(`[SUCCESS] Generated edition ${generatedEdition.date} from ${chosenCandidate.sourceName}`);
  } catch (err) {
    console.error('[ERROR]', err.message);
    // Strictly preserve data/editions.json untouched and record error in status.json
    const errorStatus = recordRunStatus(prevStatus, {
      ok: false,
      runAt: dateInfo.isoTaipei,
      error: err.message,
    });
    fs.writeFileSync(STATUS_PATH, `${JSON.stringify(errorStatus, null, 2)}\n`, 'utf8');
    process.exitCode = 1;
  }
}

main();
