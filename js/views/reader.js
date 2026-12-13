import {
  escapeHtml,
  HIGHLIGHT_COLORS,
  MASTERY_LEVELS,
  VOCAB_BADGE_COLORS,
} from '../config.js';
import { normalizeKey } from '../store.js';
import { triggerCelebrationBurst } from '../motion.js';

/**
 * Wraps the 5 featured vocabulary words inside ruby-annotated HTML safely
 * without breaking <ruby>...</ruby> tag structure, so clicking any colored word opens instant lookup.
 */
export function annotateVocabInRubyHtml(jaRubyHtml = '', vocabulary = []) {
  if (!jaRubyHtml || !Array.isArray(vocabulary) || vocabulary.length === 0) return jaRubyHtml;

  const tokenRegex = /(<ruby>[\s\S]*?<\/ruby>)|([\s\S])/g;
  const tokens = [];
  let m;
  while ((m = tokenRegex.exec(jaRubyHtml)) !== null) {
    if (m[1]) {
      const baseText = m[1].replace(/<rt>[\s\S]*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
      tokens.push({ raw: m[1], base: baseText });
    } else {
      tokens.push({ raw: m[2], base: m[2] });
    }
  }

  let plain = '';
  const charToToken = [];
  tokens.forEach((tok, idx) => {
    for (let i = 0; i < tok.base.length; i++) {
      plain += tok.base[i];
      charToToken.push(idx);
    }
  });

  const usedTokenRanges = [];
  const tokenWraps = new Map();

  const isRangeFree = (s, e) =>
    !usedTokenRanges.some(([us, ue]) => Math.max(s, us) <= Math.min(e, ue));

  for (const v of vocabulary) {
    const candidates = [v.word];
    if (v.word && v.word.length >= 2 && /[うくぐすつぬぶむる]$/.test(v.word)) {
      candidates.push(v.word.slice(0, -1));
    }

    for (const needle of candidates) {
      if (!needle) continue;
      const pos = plain.indexOf(needle);
      if (pos === -1) continue;
      let endChar = pos + needle.length - 1;
      if (needle !== v.word) {
        while (
          endChar + 1 < plain.length &&
          /[ぁ-ん]/.test(plain[endChar + 1]) &&
          endChar - pos < needle.length + 3
        ) {
          endChar += 1;
          if (/る|た|て|ず|せ|れ/.test(plain[endChar])) break;
        }
      }
      const startTok = charToToken[pos];
      const endTok = charToToken[endChar];
      if (startTok !== undefined && endTok !== undefined && isRangeFree(startTok, endTok)) {
        usedTokenRanges.push([startTok, endTok]);
        tokenWraps.set(startTok, { endTok, vocab: v });
        break;
      }
    }
  }

  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const wrap = tokenWraps.get(i);
    if (wrap) {
      const inner = tokens
        .slice(i, wrap.endTok + 1)
        .map((t) => t.raw)
        .join('');
      const colorKey = wrap.vocab.colorKey || 'teal';
      out += `<button type="button" class="vocab-inline-chip vocab-chip-${escapeHtml(colorKey)}" data-action="lookup-vocab" data-word="${escapeHtml(wrap.vocab.word)}" title="點擊查詞：${escapeHtml(wrap.vocab.word)}（${escapeHtml(wrap.vocab.reading)}）">${inner}</button>`;
      i = wrap.endTok;
    } else {
      out += tokens[i].raw;
    }
  }
  return out;
}

function applyUserHighlightsToParagraph(html, highlights = []) {
  if (!highlights.length) return html;
  let result = html;
  for (const hl of highlights) {
    if (!hl.text || hl.text.length < 2) continue;
    const escaped = hl.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?![^<]*>)(${escaped})`);
    result = result.replace(
      regex,
      `<mark class="user-highlight hl-${escapeHtml(hl.color || 'coral')}" data-hl-id="${escapeHtml(hl.id)}">$1</mark>`,
    );
  }
  return result;
}

function stripCollocationChinese(colloc = '') {
  return String(colloc).replace(/[（(][^）)]*[）)]/g, '').trim();
}

function renderVocabCardHtml(vocab, idx, store) {
  const key = normalizeKey(vocab.word);
  const merged = store.getMergedVocabulary().find((v) => v.key === key);
  const isBookmarked = merged ? merged.isBookmarked : false;
  const mastery = merged ? merged.masteryLevel : 1;
  const note = merged ? merged.note : '';
  const colorMeta = VOCAB_BADGE_COLORS[vocab.colorKey] || VOCAB_BADGE_COLORS.teal;
  const masteryInfo = MASTERY_LEVELS.find((m) => m.level === mastery) || MASTERY_LEVELS[0];

  return `
    <article class="vocab-card reveal-item" id="vocab-card-${idx + 1}" data-vocab-word="${escapeHtml(vocab.word)}">
      <div class="vocab-card-header">
        <div class="vocab-word-group">
          <span class="vocab-index-pill" style="background:${colorMeta.bg};color:${colorMeta.text};border-color:${colorMeta.border}">
            語彙 0${idx + 1}
          </span>
          <h3 class="vocab-word">${escapeHtml(vocab.word)}</h3>
          <span class="vocab-reading">${escapeHtml(vocab.reading)}</span>
          <span class="vocab-pos-tag">${escapeHtml(vocab.pos)}</span>
          <span class="vocab-jlpt-tag">${escapeHtml(vocab.jlpt || 'N1')}</span>
        </div>
        <div class="vocab-card-actions no-print">
          <button type="button" class="icon-btn" data-action="speak-text" data-text="${escapeHtml(vocab.word)}" title="朗讀單字">
            🔊 發音
          </button>
          <button type="button" class="icon-btn btn-bookmark-pop ${isBookmarked ? 'is-active' : ''}" data-action="toggle-vocab-bookmark" data-word="${escapeHtml(vocab.word)}" aria-pressed="${isBookmarked}">
            ${isBookmarked ? '★ 已收藏' : '☆ 收藏'}
          </button>
        </div>
      </div>

      <p class="vocab-meaning"><strong>繁中意思：</strong>${escapeHtml(vocab.meaningZh)}</p>

      <div class="vocab-example-box">
        <div class="example-label-row">
          <span class="source-badge badge-news">新聞例句</span>
          <span class="source-caption">${escapeHtml(vocab.newsExample?.sourceLabel || '出自本篇精讀文章')}</span>
          <button type="button" class="mini-speak-btn no-print" data-action="speak-text" data-text="${escapeHtml(vocab.newsExample?.ja || '')}" title="朗讀例句">🔊</button>
        </div>
        <p class="example-ja">${escapeHtml(vocab.newsExample?.ja || '')}</p>
        <p class="example-zh">${escapeHtml(vocab.newsExample?.zh || '')}</p>
      </div>

      <div class="vocab-meta-grid">
        <div>
          <span class="meta-micro-label">常見搭配 <small class="micro-tip no-print">（點擊朗讀）</small></span>
          <div class="collocation-list">
            ${(vocab.collocations || [])
              .map(
                (c) =>
                  `<button type="button" class="collocation-chip is-interactive" data-action="speak-text" data-text="${escapeHtml(stripCollocationChinese(c))}" title="點擊聆聽日文搭配發音">${escapeHtml(c)}</button>`,
              )
              .join('')}
          </div>
        </div>
        <div>
          <span class="meta-micro-label">使用情境</span>
          <p class="context-text">${escapeHtml(vocab.context || '')}</p>
        </div>
      </div>

      <div class="vocab-example-box is-extension">
        <div class="example-label-row">
          <span class="source-badge badge-ai">✦ AI 編寫延伸例句</span>
          <span class="source-caption">${escapeHtml(vocab.extensionExample?.sourceLabel || 'AI 編寫延伸例句')}</span>
          <button type="button" class="mini-speak-btn no-print" data-action="speak-text" data-text="${escapeHtml(vocab.extensionExample?.ja || '')}" title="朗讀延伸例句">🔊</button>
        </div>
        <p class="example-ja">${escapeHtml(vocab.extensionExample?.ja || '')}</p>
        <p class="example-zh">${escapeHtml(vocab.extensionExample?.zh || '')}</p>
      </div>

      <div class="card-footer-tools no-print">
        <div class="mastery-inline" role="group" aria-label="單字熟悉度">
          <span class="meta-micro-label">熟悉度：</span>
          ${MASTERY_LEVELS.map(
            (m) => `
            <button type="button" class="mastery-dot ${mastery >= m.level ? 'is-filled' : ''} ${mastery === m.level ? 'is-selected' : ''}"
              data-action="set-vocab-mastery" data-word="${escapeHtml(vocab.word)}" data-level="${m.level}"
              title="${escapeHtml(m.label)}">${m.level}</button>
          `,
          ).join('')}
          <span class="mastery-level-pill" style="color:${masteryInfo.color}">${escapeHtml(masteryInfo.short)}</span>
        </div>
        <div class="inline-note-wrap">
          <label class="sr-only" for="vocab-note-${idx + 1}">${escapeHtml(vocab.word)} 個人筆記</label>
          <input type="text" id="vocab-note-${idx + 1}" class="inline-note-input"
            data-action="autosave-vocab-note" data-word="${escapeHtml(vocab.word)}"
            value="${escapeHtml(note)}" placeholder="輸入本單字筆記（自動儲存並同步至我的單字）..." />
          <span class="autosave-hint" data-save-hint="vocab-${escapeHtml(vocab.word)}"></span>
        </div>
      </div>
    </article>
  `;
}

function renderGrammarCardHtml(grammar, store) {
  if (!grammar) return '';
  const key = normalizeKey(grammar.pattern);
  const merged = store.getMergedGrammar().find((g) => g.key === key);
  const isBookmarked = merged ? merged.isBookmarked : false;
  const mastery = merged ? merged.masteryLevel : 1;
  const note = merged ? merged.note : '';
  const masteryInfo = MASTERY_LEVELS.find((m) => m.level === mastery) || MASTERY_LEVELS[0];

  return `
    <section class="grammar-card reveal-item" id="today-grammar-card" data-grammar-pattern="${escapeHtml(grammar.pattern)}">
      <div class="grammar-card-header">
        <div>
          <span class="grammar-kicker">TODAY'S KEY GRAMMAR ・ 今日重點文法</span>
          <div class="grammar-title-row">
            <h3 class="grammar-pattern">${escapeHtml(grammar.pattern)}</h3>
            <span class="vocab-jlpt-tag is-coral">${escapeHtml(grammar.jlpt || 'N1')}</span>
          </div>
        </div>
        <div class="vocab-card-actions no-print">
          <button type="button" class="icon-btn" data-action="speak-text" data-text="${escapeHtml(grammar.articleExample?.ja || grammar.pattern)}" title="朗讀本文文法例句">
            🔊 朗讀
          </button>
          <button type="button" class="icon-btn btn-bookmark-pop ${isBookmarked ? 'is-active' : ''}" data-action="toggle-grammar-bookmark" data-pattern="${escapeHtml(grammar.pattern)}" aria-pressed="${isBookmarked}">
            ${isBookmarked ? '★ 已收藏' : '☆ 收藏'}
          </button>
        </div>
      </div>

      <div class="grammar-core-grid">
        <div class="grammar-info-block">
          <span class="meta-micro-label">繁中意思</span>
          <p class="grammar-meaning">${escapeHtml(grammar.meaningZh)}</p>
        </div>
        <div class="grammar-info-block">
          <span class="meta-micro-label">接續方式</span>
          <pre class="grammar-connection">${escapeHtml(grammar.connection)}</pre>
        </div>
      </div>

      <div class="grammar-nuance-box">
        <span class="meta-micro-label">語感與使用時機</span>
        <p>${escapeHtml(grammar.nuance)}</p>
      </div>

      <div class="vocab-example-box">
        <div class="example-label-row">
          <span class="source-badge badge-news">本文例句</span>
          <span class="source-caption">${escapeHtml(grammar.articleExample?.sourceLabel || '出自本篇精讀文章')}</span>
          <button type="button" class="mini-speak-btn no-print" data-action="speak-text" data-text="${escapeHtml(grammar.articleExample?.ja || '')}">🔊</button>
        </div>
        <p class="example-ja">${escapeHtml(grammar.articleExample?.ja || '')}</p>
        <p class="example-zh">${escapeHtml(grammar.articleExample?.zh || '')}</p>
      </div>

      <div class="grammar-extensions">
        <span class="meta-micro-label">延伸例句（✦ AI 編寫）</span>
        ${(grammar.extensionExamples || [])
          .map(
            (ex) => `
          <div class="vocab-example-box is-extension">
            <div class="example-label-row">
              <span class="source-badge badge-ai">✦ ${escapeHtml(ex.sourceLabel || 'AI 編寫延伸例句')}</span>
              <button type="button" class="mini-speak-btn no-print" data-action="speak-text" data-text="${escapeHtml(ex.ja || '')}">🔊</button>
            </div>
            <p class="example-ja">${escapeHtml(ex.ja)}</p>
            <p class="example-zh">${escapeHtml(ex.zh)}</p>
          </div>
        `,
          )
          .join('')}
      </div>

      <div class="grammar-sub-block">
        <span class="meta-micro-label">相似文法比較</span>
        <div class="comparison-list">
          ${(grammar.comparisons || [])
            .map(
              (c) => `
            <div class="comparison-item">
              <strong class="comparison-pattern">${escapeHtml(c.pattern)}</strong>
              <p>${escapeHtml(c.difference)}</p>
            </div>
          `,
            )
            .join('')}
        </div>
      </div>

      <div class="grammar-sub-block">
        <span class="meta-micro-label">常見錯誤與修正</span>
        <div class="mistakes-list">
          ${(grammar.commonMistakes || [])
            .map(
              (m) => `
            <div class="mistake-item">
              <p class="mistake-wrong">${escapeHtml(m.wrong)}</p>
              ${m.right ? `<p class="mistake-right">${escapeHtml(m.right)}</p>` : ''}
              ${m.explanation ? `<p class="mistake-explain">${escapeHtml(m.explanation)}</p>` : ''}
            </div>
          `,
            )
            .join('')}
        </div>
      </div>

      <div class="card-footer-tools no-print">
        <div class="mastery-inline" role="group" aria-label="文法熟悉度">
          <span class="meta-micro-label">熟悉度：</span>
          ${MASTERY_LEVELS.map(
            (m) => `
            <button type="button" class="mastery-dot ${mastery >= m.level ? 'is-filled' : ''} ${mastery === m.level ? 'is-selected' : ''}"
              data-action="set-grammar-mastery" data-pattern="${escapeHtml(grammar.pattern)}" data-level="${m.level}"
              title="${escapeHtml(m.label)}">${m.level}</button>
          `,
          ).join('')}
          <span class="mastery-level-pill" style="color:${masteryInfo.color}">${escapeHtml(masteryInfo.short)}</span>
        </div>
        <div class="inline-note-wrap">
          <label class="sr-only" for="grammar-note-input">文法個人筆記</label>
          <input type="text" id="grammar-note-input" class="inline-note-input"
            data-action="autosave-grammar-note" data-pattern="${escapeHtml(grammar.pattern)}"
            value="${escapeHtml(note)}" placeholder="輸入本文法筆記（自動儲存並同步至我的文法）..." />
          <span class="autosave-hint" data-save-hint="grammar-${escapeHtml(grammar.pattern)}"></span>
        </div>
      </div>
    </section>
  `;
}

export function renderReaderView({ store, editionId = null, tts }) {
  const edition = store.getEdition(editionId);
  if (!edition) {
    return `
      <section class="paper-panel empty-state">
        <h2>尚無可閱讀的晨報資料</h2>
        <p>請確認 <code>data/editions.json</code> 已載入，或於 GitHub Actions 手動觸發生成。</p>
      </section>
    `;
  }

  const prefs = store.getPreferences();
  const artState = store.getArticleState(edition.id);
  const stats = store.computeDashboardStats();
  const status = store.status;

  const recentEditions = store.editions.slice(0, 7);
  const plainArticleText = (edition.article?.paragraphs || []).map((p) => p.ja).join(' ');
  const charCount = [...plainArticleText.replace(/\s+/g, '')].length;

  const firstVocab = edition.vocabulary?.[0] || null;
  const remainingVocab = (edition.vocabulary || []).slice(1);

  const paragraphsHtml = (edition.article?.paragraphs || [])
    .map((p, idx) => {
      const pHighlights = (artState.highlights || []).filter((h) => h.paragraphId === p.id);
      const annotated = annotateVocabInRubyHtml(p.jaRuby || escapeHtml(p.ja), edition.vocabulary || []);
      const withHighlights = applyUserHighlightsToParagraph(annotated, pHighlights);
      return `
        <div class="article-paragraph" data-paragraph-id="${escapeHtml(p.id)}">
          <div class="para-row">
            <p class="ja-paragraph">${withHighlights}</p>
            <div class="para-micro-actions no-print" aria-label="第 ${idx + 1} 段互動工具">
              <button type="button" class="para-action-btn" data-action="speak-paragraph" data-paragraph-id="${escapeHtml(p.id)}" data-text="${escapeHtml(p.ja)}" title="朗讀本段日文">🔊</button>
              <button type="button" class="para-action-btn ${prefs.showTranslation ? 'is-on' : ''}" data-action="peek-paragraph-zh" data-paragraph-id="${escapeHtml(p.id)}" title="單獨切換本段繁中翻譯">譯</button>
            </div>
          </div>
          <div class="zh-trans-collapse ${prefs.showTranslation ? 'is-open' : ''}" data-trans-wrap="${escapeHtml(p.id)}">
            <div class="zh-trans-inner">
              <p class="zh-translation ${prefs.showTranslation ? '' : 'is-hidden'}">
                <span class="zh-trans-tag">繁中</span>${escapeHtml(p.zh)}
              </p>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const statusPill = status
    ? status.status === 'ok'
      ? `<span class="status-pill is-ok" title="最後成功更新：${escapeHtml(status.lastSuccessAt || '')}"><span class="live-pulse-dot"></span> 晨報系統正常・最新 ${escapeHtml(status.latestEditionDate || edition.date)}</span>`
      : `<span class="status-pill is-warn" title="${escapeHtml(status.lastError || '')}">▲ 排程異常（已保留既有晨報）</span>`
    : '';

  const eqWaveHtml =
    tts.state === 'playing'
      ? `<span class="tts-eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>`
      : '';

  return `
    <!-- 首頁學習進度摘要 -->
    <section class="home-progress-strip no-print" id="home-progress-strip" aria-label="首頁學習進度摘要">
      <div class="progress-summary-items">
        <div class="summary-metric">
          <span class="summary-label">今日精讀</span>
          <strong class="summary-value ${artState.isRead ? 'text-teal' : 'text-coral'}">
            ${artState.isRead ? '✓ 已完成' : '未讀'}
          </strong>
        </div>
        <div class="summary-metric">
          <span class="summary-label">連續學習</span>
          <strong class="summary-value"><span data-count-to="${stats.streakCurrent}">${stats.streakCurrent}</span> <small>天</small></strong>
        </div>
        <div class="summary-metric">
          <span class="summary-label">累積閱讀</span>
          <strong class="summary-value"><span data-count-to="${stats.totalRead}">${stats.totalRead}</span> <small>/ ${stats.totalEditions} 篇</small></strong>
        </div>
        <div class="summary-metric">
          <span class="summary-label">單字／文法</span>
          <strong class="summary-value">${stats.totalVocab} <small>詞</small>・${stats.totalGrammar} <small>文法</small></strong>
        </div>
        <a href="#review" class="summary-metric is-actionable">
          <span class="summary-label">今日待複習</span>
          <strong class="summary-value text-coral">${stats.dueReviewCount} <small>項 →</small></strong>
        </a>
      </div>
      <div class="progress-summary-meta">
        ${statusPill}
      </div>
    </section>

    <!-- 期數快速切換膠囊列 -->
    ${
      recentEditions.length > 1
        ? `<nav class="edition-ribbon no-print" id="edition-ribbon" aria-label="近期晨報快速切換">
            <span class="ribbon-label">近期晨報</span>
            <div class="ribbon-scroll">
              ${recentEditions
                .map((ed) => {
                  const isCurrent = ed.id === edition.id;
                  const edState = store.getArticleState(ed.id);
                  const shortDate = String(ed.date || '').slice(5).replace('-', '/');
                  return `
                    <button type="button" class="edition-pill ${isCurrent ? 'is-current' : ''} ${edState.isRead ? 'is-read' : ''}"
                      data-action="open-edition" data-edition-id="${escapeHtml(ed.id)}"
                      title="${escapeHtml(ed.date)}｜${escapeHtml(ed.titleZh || ed.titleJa)}">
                      <span class="ed-pill-no">NO.${String(ed.issueNumber || 1).padStart(2, '0')}</span>
                      <span class="ed-pill-date">${escapeHtml(shortDate)}</span>
                      ${edState.isRead ? `<span class="ed-pill-check" aria-label="已讀">✓</span>` : ''}
                    </button>
                  `;
                })
                .join('')}
              <a href="#archive" class="edition-pill is-more">全部 ${store.editions.length} 期 →</a>
            </div>
           </nav>`
        : ''
    }

    <!-- 閱讀控制工具列 -->
    <section class="reader-toolbar no-print" aria-label="閱讀模式與工具控制">
      <div class="toolbar-group">
        <span class="toolbar-label">版面</span>
        <div class="segmented-control" role="group" aria-label="閱讀版面模式">
          <button type="button" class="seg-btn ${prefs.layoutMode === 'spread' ? 'is-active' : ''}" data-action="set-layout" data-mode="spread" id="btn-layout-spread">雙頁</button>
          <button type="button" class="seg-btn ${prefs.layoutMode === 'single' ? 'is-active' : ''}" data-action="set-layout" data-mode="single" id="btn-layout-single">單頁</button>
          <button type="button" class="seg-btn ${prefs.layoutMode === 'focus' ? 'is-active' : ''}" data-action="set-layout" data-mode="focus" id="btn-layout-focus">專注模式</button>
        </div>
      </div>

      <div class="toolbar-group">
        <button type="button" class="tool-toggle-btn ${prefs.showFurigana ? 'is-on' : ''}" data-action="toggle-furigana" id="btn-toggle-furigana" aria-pressed="${prefs.showFurigana}">
          あ 假名標註
        </button>
        <button type="button" class="tool-toggle-btn ${prefs.showTranslation ? 'is-on' : ''}" data-action="toggle-translation" id="btn-toggle-translation" aria-pressed="${prefs.showTranslation}">
          譯 ${prefs.showTranslation ? '隱藏繁中翻譯' : '顯示繁中翻譯'}
        </button>
        <button type="button" class="tool-toggle-btn ${prefs.showTitleZh ? 'is-on' : ''}" data-action="toggle-title-zh" id="btn-toggle-title-zh" aria-pressed="${prefs.showTitleZh}">
          標 ${prefs.showTitleZh ? '隱藏中文標題' : '顯示中文標題'}
        </button>
      </div>

      <div class="toolbar-group">
        <span class="toolbar-label">字級</span>
        <div class="segmented-control" role="group" aria-label="字體大小">
          ${[
            ['sm', '小'],
            ['md', '中'],
            ['lg', '大'],
            ['xl', '特'],
          ]
            .map(
              ([sz, lbl]) =>
                `<button type="button" class="seg-btn ${prefs.fontSize === sz ? 'is-active' : ''}" data-action="set-font-size" data-size="${sz}">${lbl}</button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="toolbar-group">
        <button type="button" class="tool-toggle-btn is-tts ${tts.state === 'playing' ? 'is-playing' : ''}" data-action="tts-play-article" id="btn-tts-play">
          ${eqWaveHtml}${tts.state === 'playing' ? '⏸ 暫停朗讀' : tts.state === 'paused' ? '▶ 繼續朗讀' : '🔊 朗讀全文'}
        </button>
        ${tts.state !== 'idle' ? `<button type="button" class="tool-toggle-btn" data-action="tts-stop" id="btn-tts-stop">⏹ 停止</button>` : ''}
        <label class="sr-only" for="tts-rate-select">朗讀語速</label>
        <select id="tts-rate-select" class="tool-select" data-action="set-tts-rate" title="調整日文朗讀語速">
          ${[0.7, 0.85, 1.0, 1.15, 1.3]
            .map((r) => `<option value="${r}" ${Number(prefs.ttsRate) === r ? 'selected' : ''}>${r}x 語速</option>`)
            .join('')}
        </select>
        <button type="button" class="tool-toggle-btn is-print" data-action="print-pdf" id="btn-print-pdf" title="列印或匯出 A4 雙頁精美 PDF">
          🖨 A4 雙頁 PDF
        </button>
      </div>
    </section>

    ${
      prefs.layoutMode === 'focus'
        ? `<div class="focus-exit-bar no-print">
            <span>專注閱讀模式進行中</span>
            <button type="button" class="mini-pill-btn" data-action="set-layout" data-mode="spread">✕ 結束專注模式</button>
           </div>`
        : ''
    }

    <!-- 雙頁雜誌展開容器（桌面雙頁 / 單頁 / 手機上下連續 / A4 雙頁列印） -->
    <div class="magazine-spread view-enter layout-${escapeHtml(prefs.layoutMode)} font-${escapeHtml(prefs.fontSize)} ${prefs.showFurigana ? '' : 'hide-furigana'}"
      id="magazine-spread" data-edition-id="${escapeHtml(edition.id)}">

      <!-- ==================== 第 1 頁：新聞精讀 ==================== -->
      <section class="magazine-page page-one" aria-label="第 1 頁：新聞精讀">
        <header class="page-folio">
          <span class="folio-brand">JAPAN DAILY READER ・ 朝刊精読</span>
          <span class="folio-issue">ISSUE NO.${String(edition.issueNumber || 1).padStart(3, '0')} ・ P.01 / 02</span>
        </header>

        <div class="article-meta-bar">
          <div class="meta-pills">
            <time class="meta-date" datetime="${escapeHtml(edition.date)}">${escapeHtml(edition.displayDate || edition.date)}</time>
            <span class="meta-category">${escapeHtml(edition.category)}</span>
            <span class="meta-source">出典：${escapeHtml(edition.source?.name || '')}</span>
            <a class="meta-origin-link" href="${escapeHtml(edition.source?.url || '#')}" target="_blank" rel="noopener noreferrer">
              原文連結 ↗
            </a>
          </div>
          <div class="meta-status-actions no-print">
            <button type="button" class="status-btn ${artState.isRead ? 'is-read' : ''}" data-action="toggle-article-read" id="btn-mark-read" aria-pressed="${artState.isRead}">
              ${artState.isRead ? '✓ 已讀' : '○ 標記已讀'}
            </button>
            <button type="button" class="status-btn btn-bookmark-pop ${artState.isBookmarked ? 'is-bookmarked' : ''}" data-action="toggle-article-bookmark" id="btn-bookmark-article" aria-pressed="${artState.isBookmarked}">
              ${artState.isBookmarked ? '★ 已收藏' : '☆ 收藏本篇'}
            </button>
          </div>
        </div>

        <div class="headline-block">
          <h1 class="headline-ja">${edition.titleJaRuby || escapeHtml(edition.titleJa)}</h1>
          <p class="headline-zh ${prefs.showTitleZh ? '' : 'is-hidden'}" id="headline-zh">${escapeHtml(edition.titleZh)}</p>
        </div>

        <!-- 依法合理引用原文導言摘錄 -->
        <blockquote class="original-excerpt-box">
          <div class="excerpt-header">
            <span class="excerpt-tag">原文導言摘錄</span>
            <span class="excerpt-legal">${escapeHtml(edition.originalExcerpt?.attribution || '')}</span>
          </div>
          <p class="excerpt-text">${escapeHtml(edition.originalExcerpt?.text || '')}</p>
        </blockquote>

        <!-- 編寫精讀文章 -->
        <div class="adapted-article-section">
          <div class="adaptation-banner">
            <span class="adaptation-badge">✦ 編寫教材</span>
            <span class="adaptation-text">${escapeHtml(edition.article?.adaptationNotice || '')}</span>
            <span class="char-count-pill">約 ${charCount} 字</span>
          </div>

          <div class="article-interact-hint no-print">
            <span>💡 點擊彩色單字即時查詞・點擊各段右側「🔊 / 譯」可單段朗讀或偷看翻譯・反白拖曳可畫重點加入筆記</span>
          </div>

          <div class="article-body" id="article-body" data-plain-text="${escapeHtml(plainArticleText)}">
            ${paragraphsHtml}
          </div>

          ${
            (artState.highlights || []).length > 0
              ? `<div class="saved-highlights-panel no-print">
                  <div class="saved-highlights-head">
                    <strong>🖊 本篇反白重點（${artState.highlights.length}）</strong>
                  </div>
                  <ul class="saved-highlights-list">
                    ${artState.highlights
                      .map(
                        (hl) => `
                      <li class="hl-item hl-border-${escapeHtml(hl.color || 'coral')}">
                        <span class="hl-quote">「${escapeHtml(hl.text)}」</span>
                        <div class="hl-item-actions">
                          <button type="button" class="mini-text-btn" data-action="highlight-to-note" data-text="${escapeHtml(hl.text)}">加入筆記</button>
                          <button type="button" class="mini-text-btn is-danger" data-action="remove-highlight" data-hl-id="${escapeHtml(hl.id)}">移除</button>
                        </div>
                      </li>
                    `,
                      )
                      .join('')}
                  </ul>
                 </div>`
              : ''
          }
        </div>

        <!-- 這則新聞的三個重點 -->
        <section class="editorial-box key-points-box reveal-item" aria-label="這則新聞的三個重點">
          <h2 class="section-heading">這則新聞的三個重點</h2>
          <ol class="key-points-list">
            ${(edition.keyPoints || [])
              .map(
                (kp, i) => `
              <li>
                <span class="kp-num">0${i + 1}</span>
                <div>
                  <strong class="kp-title">${escapeHtml(kp.title)}</strong>
                  <p class="kp-detail">${escapeHtml(kp.detail)}</p>
                </div>
              </li>
            `,
              )
              .join('')}
          </ol>
        </section>

        <!-- 這則新聞對你的影響 -->
        <section class="editorial-box impact-box reveal-item" aria-label="這則新聞對你的影響">
          <h2 class="section-heading">這則新聞對你的影響</h2>
          <div class="impact-disclaimer" role="note">
            <strong>※ ${escapeHtml(edition.impactAnalysis?.disclaimer || '以下是整理者的分析，不是新聞內容。')}</strong>
          </div>
          <div class="impact-columns">
            <div class="impact-col is-fact">
              <h3 class="impact-subhead"><span class="fact-tag">事實 Fact</span> 新聞已確認資訊</h3>
              <ul>
                ${(edition.impactAnalysis?.facts || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
              </ul>
            </div>
            <div class="impact-col is-inference">
              <h3 class="impact-subhead"><span class="inference-tag">推測 Inference</span> 整理者視角延伸解讀</h3>
              <ul>
                ${(edition.impactAnalysis?.inferences || []).map((inf) => `<li>${escapeHtml(inf)}</li>`).join('')}
              </ul>
            </div>
          </div>
        </section>

        <!-- 今日單字第 1 個（位於第 1 頁） -->
        ${
          firstVocab
            ? `<section class="page-vocab-section" aria-label="今日單字第 1 個">
                <h2 class="section-heading">今日單字（01 / 05）</h2>
                ${renderVocabCardHtml(firstVocab, 0, store)}
               </section>`
            : ''
        }

        <!-- 本篇閱讀筆記 -->
        <section class="reading-note-section reveal-item" aria-label="本篇閱讀筆記">
          <div class="note-section-head">
            <h2 class="section-heading">本篇閱讀筆記</h2>
            <span class="autosave-hint" id="article-note-save-status"></span>
          </div>
          <div class="note-tags-row no-print">
            <label for="article-note-tags" class="meta-micro-label">標籤（以空白或逗號分隔）：</label>
            <input type="text" id="article-note-tags" class="tag-input"
              value="${escapeHtml((artState.noteTags || edition.tags || []).join(' '))}"
              placeholder="例如：AI政策 商務日文 重點摘要" />
          </div>
          <label class="sr-only" for="article-reading-note">本篇閱讀筆記輸入框</label>
          <textarea id="article-reading-note" class="reading-note-textarea" rows="4"
            placeholder="記錄本篇閱讀心得、商業洞察、疑問或自己改寫的日文短句（輸入即自動儲存並同步至「我的筆記」）...">${escapeHtml(artState.readingNote || '')}</textarea>
          <div class="note-section-foot no-print">
            <a href="#notes" class="text-link">前往「我的筆記」集中管理 →</a>
          </div>
        </section>
      </section>

      <!-- ==================== 第 2 頁：單字與文法 ==================== -->
      <section class="magazine-page page-two" aria-label="第 2 頁：單字與文法">
        <header class="page-folio">
          <span class="folio-brand">VOCABULARY &amp; GRAMMAR ・ 語彙と文法</span>
          <span class="folio-issue">${escapeHtml(edition.date)} ・ P.02 / 02</span>
        </header>

        <section class="page-vocab-section" aria-label="今日單字第 2 至 5 個">
          <h2 class="section-heading">今日單字（02 ～ 05 / 05）</h2>
          <div class="vocab-stack">
            ${remainingVocab.map((v, i) => renderVocabCardHtml(v, i + 1, store)).join('')}
          </div>
        </section>

        ${renderGrammarCardHtml(edition.grammar, store)}
      </section>
    </div>

    <!-- 反白選取浮動工具條 -->
    <div class="selection-popover no-print is-hidden" id="selection-popover" role="toolbar" aria-label="選取文字操作">
      ${HIGHLIGHT_COLORS.map(
        (c) => `
        <button type="button" class="sel-pop-btn" data-action="apply-highlight" data-color="${c.id}" title="以${c.label}畫重點">
          <span class="hl-swatch" style="background:${c.bg};border-color:${c.border}"></span>${c.label}
        </button>
      `,
      ).join('')}
      <button type="button" class="sel-pop-btn is-accent" data-action="selection-add-note">📝 加入筆記</button>
      <button type="button" class="sel-pop-btn" data-action="selection-speak">🔊 朗讀</button>
    </div>

    <!-- 點擊彩色單字即時查詞彈窗 -->
    <div class="lookup-popover no-print is-hidden" id="vocab-lookup-popover" role="dialog" aria-label="即時查詞"></div>

    <!-- 捲動浮動閱讀捷徑列 + 圓形進度回頂端按鈕 -->
    <div class="floating-dock no-print" id="floating-dock" aria-label="快速閱讀控制列">
      <button type="button" class="dock-btn ${prefs.showFurigana ? 'is-on' : ''}" data-action="toggle-furigana" title="快速切換假名標註">あ</button>
      <button type="button" class="dock-btn ${prefs.showTranslation ? 'is-on' : ''}" data-action="toggle-translation" title="快速切換繁中翻譯">譯</button>
      <button type="button" class="dock-btn ${tts.state === 'playing' ? 'is-on' : ''}" data-action="tts-play-article" title="朗讀或暫停全文">🔊</button>
      <button type="button" class="dock-top-btn" data-action="scroll-top" title="回到頂端" aria-label="回到頂端">
        <svg viewBox="0 0 38 38" class="dock-ring-svg" aria-hidden="true">
          <circle cx="19" cy="19" r="16" fill="none" stroke="rgba(250,250,246,0.22)" stroke-width="2.5"/>
          <circle id="back-top-ring-circle" cx="19" cy="19" r="16" fill="none" stroke="#E77959" stroke-width="2.5" stroke-linecap="round" transform="rotate(-90 19 19)"/>
        </svg>
        <span class="dock-top-arrow">↑</span>
      </button>
    </div>
  `;
}

export function bindReaderViewEvents({ container, store, tts, navigate, toast, rerender }) {
  const spread = container.querySelector('#magazine-spread');
  if (!spread) return;
  const editionId = spread.dataset.editionId;
  const edition = store.getEdition(editionId);
  if (!edition) return;

  const selPopover = container.querySelector('#selection-popover');
  const lookupPopover = container.querySelector('#vocab-lookup-popover');
  let pendingSelection = null;

  const hidePopovers = () => {
    selPopover?.classList.add('is-hidden');
    lookupPopover?.classList.remove('is-pop-open');
    lookupPopover?.classList.add('is-hidden');
  };

  // Interactive hover spotlight linking inline vocab chips <-> vocab cards
  container.querySelectorAll('[data-action="lookup-vocab"]').forEach((chip) => {
    chip.addEventListener('mouseenter', () => {
      const card = container.querySelector(`.vocab-card[data-vocab-word="${CSS.escape(chip.dataset.word)}"]`);
      card?.classList.add('is-spotlight');
    });
    chip.addEventListener('mouseleave', () => {
      const card = container.querySelector(`.vocab-card[data-vocab-word="${CSS.escape(chip.dataset.word)}"]`);
      card?.classList.remove('is-spotlight');
    });
  });

  // Text selection inside #article-body
  const articleBody = container.querySelector('#article-body');
  if (articleBody && selPopover) {
    const handleSelection = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        selPopover.classList.add('is-hidden');
        return;
      }
      const text = sel.toString().trim();
      if (text.length < 2) {
        selPopover.classList.add('is-hidden');
        return;
      }
      const anchorNode = sel.anchorNode;
      const paraEl =
        anchorNode?.nodeType === 1
          ? anchorNode.closest('.article-paragraph')
          : anchorNode?.parentElement?.closest('.article-paragraph');
      if (!paraEl || !articleBody.contains(paraEl)) {
        selPopover.classList.add('is-hidden');
        return;
      }
      pendingSelection = { text, paragraphId: paraEl.dataset.paragraphId };
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      selPopover.classList.remove('is-hidden');
      const top = Math.max(12, rect.top + window.scrollY - selPopover.offsetHeight - 10);
      const left = Math.max(
        12,
        Math.min(window.innerWidth - selPopover.offsetWidth - 12, rect.left + rect.width / 2 - selPopover.offsetWidth / 2),
      );
      selPopover.style.top = `${top}px`;
      selPopover.style.left = `${left}px`;
    };
    articleBody.addEventListener('mouseup', () => setTimeout(handleSelection, 10));
    articleBody.addEventListener('touchend', () => setTimeout(handleSelection, 50));
  }

  // Auto-save Article reading note + tags
  const noteArea = container.querySelector('#article-reading-note');
  const tagsInput = container.querySelector('#article-note-tags');
  const saveStatusEl = container.querySelector('#article-note-save-status');
  let noteTimer = null;
  const triggerArticleNoteSave = () => {
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      const tags = (tagsInput?.value || '')
        .split(/[,、#\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      store.saveArticleReadingNote(edition.id, noteArea?.value || '', tags);
      if (saveStatusEl) {
        saveStatusEl.textContent = `✓ 已自動儲存 ${new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
        saveStatusEl.classList.remove('save-pulse');
        void saveStatusEl.offsetWidth;
        saveStatusEl.classList.add('save-pulse');
      }
    }, 350);
  };
  noteArea?.addEventListener('input', triggerArticleNoteSave);
  tagsInput?.addEventListener('input', triggerArticleNoteSave);

  container.addEventListener('input', (e) => {
    const target = e.target;
    if (target.matches('[data-action="autosave-vocab-note"]')) {
      const word = target.dataset.word;
      store.saveVocabNote(word, target.value);
      const hint = container.querySelector(`[data-save-hint="vocab-${CSS.escape(word)}"]`);
      if (hint) {
        hint.textContent = '✓ 已自動儲存';
        hint.classList.add('save-pulse');
      }
    } else if (target.matches('[data-action="autosave-grammar-note"]')) {
      const pattern = target.dataset.pattern;
      store.saveGrammarNote(pattern, target.value);
      const hint = container.querySelector(`[data-save-hint="grammar-${CSS.escape(pattern)}"]`);
      if (hint) {
        hint.textContent = '✓ 已自動儲存';
        hint.classList.add('save-pulse');
      }
    }
  });

  container.querySelector('#tts-rate-select')?.addEventListener('change', (e) => {
    const rate = Number(e.target.value) || 1.0;
    tts.setRate(rate);
    store.updatePreferences({ ttsRate: rate });
    toast(`朗讀語速已調整為 ${rate}x`);
  });

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) {
      if (!e.target.closest('#vocab-lookup-popover') && !e.target.closest('#selection-popover')) {
        lookupPopover?.classList.remove('is-pop-open');
        lookupPopover?.classList.add('is-hidden');
      }
      return;
    }

    const action = btn.dataset.action;

    if (action === 'set-layout') {
      store.updatePreferences({ layoutMode: btn.dataset.mode });
      rerender();
    } else if (action === 'toggle-furigana') {
      const next = !store.getPreferences().showFurigana;
      store.updatePreferences({ showFurigana: next });
      spread.classList.toggle('hide-furigana', !next);
      container.querySelectorAll('[data-action="toggle-furigana"]').forEach((el) => {
        el.classList.toggle('is-on', next);
        if (el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', String(next));
      });
    } else if (action === 'toggle-translation') {
      const next = !store.getPreferences().showTranslation;
      store.updatePreferences({ showTranslation: next });
      container.querySelectorAll('[data-trans-wrap]').forEach((wrap) => {
        wrap.classList.toggle('is-open', next);
        wrap.querySelector('.zh-translation')?.classList.toggle('is-hidden', !next);
      });
      container.querySelectorAll('[data-action="peek-paragraph-zh"]').forEach((el) => {
        el.classList.toggle('is-on', next);
      });
      container.querySelectorAll('[data-action="toggle-translation"]').forEach((el) => {
        el.classList.toggle('is-on', next);
        if (el.id === 'btn-toggle-translation') {
          el.setAttribute('aria-pressed', String(next));
          el.textContent = `譯 ${next ? '隱藏繁中翻譯' : '顯示繁中翻譯'}`;
        }
      });
    } else if (action === 'peek-paragraph-zh') {
      const pid = btn.dataset.paragraphId;
      const wrap = container.querySelector(`[data-trans-wrap="${CSS.escape(pid)}"]`);
      const pEl = wrap?.querySelector('.zh-translation');
      if (wrap && pEl) {
        const willOpen = !wrap.classList.contains('is-open');
        wrap.classList.toggle('is-open', willOpen);
        pEl.classList.toggle('is-hidden', !willOpen);
        btn.classList.toggle('is-on', willOpen);
      }
    } else if (action === 'speak-paragraph') {
      const pid = btn.dataset.paragraphId;
      container.querySelectorAll('.article-paragraph.is-speaking').forEach((el) => el.classList.remove('is-speaking'));
      const paraEl = container.querySelector(`.article-paragraph[data-paragraph-id="${CSS.escape(pid)}"]`);
      try {
        paraEl?.classList.add('is-speaking');
        tts.speak(btn.dataset.text || '', {
          onEnd: () => paraEl?.classList.remove('is-speaking'),
        });
      } catch (err) {
        paraEl?.classList.remove('is-speaking');
        toast(err.message, 'warn');
      }
    } else if (action === 'scroll-top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'toggle-title-zh') {
      const next = !store.getPreferences().showTitleZh;
      store.updatePreferences({ showTitleZh: next });
      container.querySelector('#headline-zh')?.classList.toggle('is-hidden', !next);
      const titleBtn = container.querySelector('#btn-toggle-title-zh');
      if (titleBtn) {
        titleBtn.classList.toggle('is-on', next);
        titleBtn.setAttribute('aria-pressed', String(next));
        titleBtn.textContent = `標 ${next ? '隱藏中文標題' : '顯示中文標題'}`;
      }
    } else if (action === 'set-font-size') {
      store.updatePreferences({ fontSize: btn.dataset.size });
      rerender();
    } else if (action === 'print-pdf') {
      window.print();
    } else if (action === 'open-edition') {
      navigate('today', { editionId: btn.dataset.editionId });
    } else if (action === 'toggle-article-read') {
      const isRead = store.toggleArticleRead(edition.id);
      if (isRead) {
        triggerCelebrationBurst(btn);
        toast('🎉 太棒了！已標記為「已讀」，連續學習紀錄已更新！');
      } else {
        toast('已取消已讀標記');
      }
      rerender();
    } else if (action === 'toggle-article-bookmark') {
      const bm = store.toggleArticleBookmark(edition.id);
      toast(bm ? '★ 已收藏本篇晨報' : '已取消收藏');
      rerender();
    } else if (action === 'speak-text') {
      try {
        btn.classList.add('is-speaking-chip');
        tts.speak(btn.dataset.text || '', {
          onEnd: () => btn.classList.remove('is-speaking-chip'),
        });
      } catch (err) {
        btn.classList.remove('is-speaking-chip');
        toast(err.message, 'warn');
      }
    } else if (action === 'tts-play-article') {
      try {
        if (tts.state === 'playing') {
          tts.pause();
        } else if (tts.state === 'paused') {
          tts.resume();
        } else {
          const text = articleBody?.dataset.plainText || '';
          tts.speak(text);
        }
        rerender();
      } catch (err) {
        toast(err.message, 'warn');
      }
    } else if (action === 'tts-stop') {
      container.querySelectorAll('.article-paragraph.is-speaking').forEach((el) => el.classList.remove('is-speaking'));
      tts.stop();
      rerender();
    } else if (action === 'toggle-vocab-bookmark') {
      const bm = store.toggleVocabBookmark(btn.dataset.word);
      toast(bm ? `★ 已收藏「${btn.dataset.word}」至我的單字` : `已取消收藏「${btn.dataset.word}」`);
      rerender();
    } else if (action === 'set-vocab-mastery') {
      store.setVocabMastery(btn.dataset.word, Number(btn.dataset.level));
      toast(`「${btn.dataset.word}」熟悉度更新為 Lv.${btn.dataset.level}`);
      rerender();
    } else if (action === 'toggle-grammar-bookmark') {
      const bm = store.toggleGrammarBookmark(btn.dataset.pattern);
      toast(bm ? `★ 已收藏「${btn.dataset.pattern}」至我的文法` : `已取消收藏「${btn.dataset.pattern}」`);
      rerender();
    } else if (action === 'set-grammar-mastery') {
      store.setGrammarMastery(btn.dataset.pattern, Number(btn.dataset.level));
      toast(`「${btn.dataset.pattern}」熟悉度更新為 Lv.${btn.dataset.level}`);
      rerender();
    } else if (action === 'lookup-vocab') {
      const word = btn.dataset.word;
      const idx = (edition.vocabulary || []).findIndex((v) => v.word === word);
      const vocab = edition.vocabulary?.[idx];
      if (!vocab || !lookupPopover) return;
      const merged = store.getMergedVocabulary().find((v) => v.key === normalizeKey(word));
      const isBm = merged?.isBookmarked;
      const curMastery = merged?.masteryLevel || 1;
      lookupPopover.innerHTML = `
        <div class="lookup-head">
          <div>
            <strong>${escapeHtml(vocab.word)}</strong>
            <span class="lookup-reading">${escapeHtml(vocab.reading)}</span>
            <span class="vocab-pos-tag">${escapeHtml(vocab.pos)}</span>
          </div>
          <button type="button" class="lookup-close" data-action="close-lookup" aria-label="關閉查詞視窗">✕</button>
        </div>
        <p class="lookup-meaning">${escapeHtml(vocab.meaningZh)}</p>
        <p class="lookup-colloc">搭配：${escapeHtml((vocab.collocations || []).slice(0, 2).join(' ／ '))}</p>
        <div class="lookup-mastery-row">
          <span class="meta-micro-label">熟悉度：</span>
          ${MASTERY_LEVELS.map(
            (m) => `<button type="button" class="mastery-dot ${curMastery >= m.level ? 'is-filled' : ''} ${curMastery === m.level ? 'is-selected' : ''}" data-action="set-vocab-mastery" data-word="${escapeHtml(vocab.word)}" data-level="${m.level}" title="${escapeHtml(m.label)}">${m.level}</button>`,
          ).join('')}
        </div>
        <div class="lookup-actions">
          <button type="button" class="mini-pill-btn" data-action="speak-text" data-text="${escapeHtml(vocab.word)}">🔊 發音</button>
          <button type="button" class="mini-pill-btn ${isBm ? 'is-active' : ''}" data-action="toggle-vocab-bookmark" data-word="${escapeHtml(vocab.word)}">${isBm ? '★ 已收藏' : '☆ 收藏'}</button>
          <button type="button" class="mini-pill-btn" data-action="jump-vocab-card" data-idx="${idx + 1}">跳至單字卡 ↓</button>
        </div>
      `;
      lookupPopover.classList.remove('is-hidden');
      const rect = btn.getBoundingClientRect();
      const top = rect.bottom + window.scrollY + 8;
      const left = Math.max(
        12,
        Math.min(window.innerWidth - lookupPopover.offsetWidth - 12, rect.left),
      );
      lookupPopover.style.top = `${top}px`;
      lookupPopover.style.left = `${left}px`;
      requestAnimationFrame(() => lookupPopover.classList.add('is-pop-open'));
    } else if (action === 'close-lookup') {
      lookupPopover?.classList.remove('is-pop-open');
      lookupPopover?.classList.add('is-hidden');
    } else if (action === 'jump-vocab-card') {
      lookupPopover?.classList.remove('is-pop-open');
      lookupPopover?.classList.add('is-hidden');
      const card = container.querySelector(`#vocab-card-${btn.dataset.idx}`);
      card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card?.classList.add('flash-focus');
      setTimeout(() => card?.classList.remove('flash-focus'), 1500);
    } else if (action === 'apply-highlight' && pendingSelection) {
      store.addHighlight(edition.id, {
        paragraphId: pendingSelection.paragraphId,
        text: pendingSelection.text,
        color: btn.dataset.color || 'coral',
      });
      window.getSelection()?.removeAllRanges();
      hidePopovers();
      toast('🖊 已儲存重點標記！');
      rerender();
    } else if (action === 'selection-add-note' && pendingSelection) {
      store.saveNote({
        editionId: edition.id,
        sourceType: 'highlight',
        title: `文章摘錄：${pendingSelection.text.slice(0, 18)}${pendingSelection.text.length > 18 ? '…' : ''}`,
        quoteText: pendingSelection.text,
        content: `摘錄自 ${edition.displayDate}《${edition.titleZh}》`,
        tags: [...(edition.tags || []).slice(0, 2), '文章摘錄'],
      });
      window.getSelection()?.removeAllRanges();
      hidePopovers();
      toast('📝 已加入「我的筆記」，可隨時整理與搜尋！');
      rerender();
    } else if (action === 'selection-speak' && pendingSelection) {
      try {
        tts.speak(pendingSelection.text);
      } catch (err) {
        toast(err.message, 'warn');
      }
      hidePopovers();
    } else if (action === 'highlight-to-note') {
      const text = btn.dataset.text || '';
      store.saveNote({
        editionId: edition.id,
        sourceType: 'highlight',
        title: `重點摘錄：${text.slice(0, 18)}${text.length > 18 ? '…' : ''}`,
        quoteText: text,
        content: `整理自 ${edition.displayDate}《${edition.titleZh}》`,
        tags: [...(edition.tags || []).slice(0, 2), '重點摘錄'],
      });
      toast('已將此段重點加入「我的筆記」！');
    } else if (action === 'remove-highlight') {
      store.removeHighlight(edition.id, btn.dataset.hlId);
      toast('已移除反白重點');
      rerender();
    }
  });
}
