import { escapeHtml } from '../config.js';
import { previewIntervals, SRS_INTERVALS, SRS_RATINGS } from '../srs.js';
import { buildReviewQueue, REVIEW_MODES } from '../review.js';
import { renderAccuracyRingSvg } from '../charts.js';
import { triggerCelebrationBurst } from '../motion.js';

export function renderReviewView({ store, viewState = {} }) {
  const stats = store.computeDashboardStats();
  const session = viewState.session || null;

  // Lobby: choose from the 8 SRS review modes
  if (!session) {
    return `
      <section class="paper-panel page-view-shell view-enter">
        <header class="view-header">
          <div>
            <span class="view-kicker">SRS REVIEW ・ 間隔重複智能複習</span>
            <h1 class="view-title">今日複習</h1>
            <p class="view-subtitle">
              採用 <strong>${SRS_INTERVALS.join(' / ')} 天</strong>動態間隔重複演算法與 4 級記憶評分，支援 8 種實戰複習模式。
            </p>
          </div>
          <div class="review-lobby-badges">
            <div class="due-counter-box">
              <span class="summary-label">今日到期項目</span>
              <strong class="text-coral" data-count-to="${stats.dueReviewCount}">${stats.dueReviewCount}</strong>
            </div>
            <div class="due-counter-box">
              <span class="summary-label">不熟悉單字 (Lv.1-2)</span>
              <strong class="text-teal" data-count-to="${stats.weakVocabCount}">${stats.weakVocabCount}</strong>
            </div>
          </div>
        </header>

        <div class="review-options-bar">
          <label class="checkbox-label">
            <input type="checkbox" id="review-only-due" ${viewState.onlyDue ? 'checked' : ''} />
            <span>優先僅抽取今日已到期項目（若皆完成則自動改為全庫練習）</span>
          </label>
        </div>

        <div class="review-mode-grid" id="review-mode-grid">
          ${REVIEW_MODES.map(
            (m) => `
            <button type="button" class="review-mode-card reveal-item" data-action="start-review-mode" data-mode="${escapeHtml(m.id)}" id="mode-${escapeHtml(m.id)}">
              <div class="mode-card-top">
                <span class="mode-icon-badge">${escapeHtml(m.icon)}</span>
                <span class="mode-tag">${escapeHtml(m.badge)}</span>
              </div>
              <h3 class="mode-title">${escapeHtml(m.title)}</h3>
              <p class="mode-desc">${escapeHtml(m.subtitle)}</p>
              <span class="mode-cta">開始測驗 <span class="cta-arrow">→</span></span>
            </button>
          `,
          ).join('')}
        </div>
      </section>
    `;
  }

  // Session Finished Summary with animated accuracy ring
  if (session.index >= session.queue.length) {
    const modeInfo = REVIEW_MODES.find((m) => m.id === session.modeId);
    const total = session.results.length;
    const goodCount = session.results.filter((r) => r.rating === 'good' || r.rating === 'easy').length;
    const accuracy = total > 0 ? Math.round((goodCount / total) * 100) : 0;

    return `
      <section class="paper-panel page-view-shell review-session-shell view-enter">
        <div class="session-complete-card">
          <span class="view-kicker">SESSION COMPLETE ・ 複習完成</span>
          <h2>🎉 完成「${escapeHtml(modeInfo?.title || '今日複習')}」！</h2>
          <div class="complete-hero-row">
            ${renderAccuracyRingSvg(accuracy)}
            <div class="complete-stats-row">
              <div class="complete-stat"><span>複習題數</span><strong>${total} 題</strong></div>
              <div class="complete-stat"><span>最高連勝</span><strong class="text-teal">🔥 ${session.bestCombo || 0} 連擊</strong></div>
              <div class="complete-stat"><span>今日剩餘待複習</span><strong class="text-coral">${stats.dueReviewCount} 項</strong></div>
            </div>
          </div>
          <div class="session-result-list">
            ${session.results
              .map(
                (r) => `
              <div class="session-result-row">
                <strong>${escapeHtml(r.label)}</strong>
                <span>評分：${escapeHtml(r.ratingLabel)} → 下次複習間隔 <strong>${r.nextInterval} 天</strong>（Lv.${r.nextMastery}）</span>
              </div>
            `,
              )
              .join('')}
          </div>
          <div class="form-actions is-centered">
            <button type="button" class="primary-btn" data-action="exit-review">返回 8 種複習模式</button>
            <button type="button" class="secondary-btn" data-action="start-review-mode" data-mode="${escapeHtml(session.modeId)}">再練一次</button>
            <a href="#dashboard" class="secondary-btn">查看學習 Dashboard →</a>
          </div>
        </div>
      </section>
    `;
  }

  // Active Question Card
  const q = session.queue[session.index];
  const modeInfo = REVIEW_MODES.find((m) => m.id === session.modeId);
  const pct = Math.round(((session.index + (session.revealed ? 1 : 0)) / session.queue.length) * 100);
  const intervals = previewIntervals(q.item?.srs);

  const ratingButtonsHtml = `
    <div class="srs-rating-panel srs-enter" id="srs-rating-panel">
      <p class="rating-prompt">請誠實評估記憶程度（支援鍵盤 <kbd>1</kbd>～<kbd>4</kbd> 快速評分）：</p>
      <div class="srs-rating-grid">
        ${SRS_RATINGS.map(
          (r) => `
          <button type="button" class="srs-rate-btn tone-${r.tone}" data-action="rate-srs" data-rating="${r.key}">
            <span class="rate-hotkey">${r.hotkey}</span>
            <strong>${escapeHtml(r.label)}</strong>
            <small>${intervals[r.key]} 天後複習</small>
          </button>
        `,
        ).join('')}
      </div>
    </div>
  `;

  let bodyHtml = '';

  if (q.subType === 'flashcard') {
    bodyHtml = `
      <div class="flashcard-stage">
        <div class="flashcard-3d ${session.revealed ? 'is-flipped' : ''}" data-action="flip-flashcard" role="button" tabindex="0" aria-label="點擊翻開記憶卡">
          <div class="flashcard-face flashcard-front">
            <span class="mode-tag">${escapeHtml(q.frontSub)}</span>
            <h2 class="flashcard-word">${escapeHtml(q.frontMain)}</h2>
            <p class="flashcard-hint">點擊卡片或按 <kbd>Space</kbd> 翻看解答</p>
            <button type="button" class="mini-pill-btn" data-action="speak-text" data-text="${escapeHtml(q.frontMain)}">🔊 發音</button>
          </div>
          <div class="flashcard-face flashcard-back">
            <div class="flashcard-back-head">
              <strong>${escapeHtml(q.frontMain)}</strong>
              <span class="vocab-reading">${escapeHtml(q.backReading)}</span>
              <button type="button" class="mini-pill-btn" data-action="speak-text" data-text="${escapeHtml(q.frontMain)}">🔊</button>
            </div>
            <p class="flashcard-meaning">${escapeHtml(q.backMeaning)}</p>
            ${
              q.backExampleJa
                ? `<div class="flashcard-example">
                    <p class="example-ja">${escapeHtml(q.backExampleJa)}</p>
                    <p class="example-zh">${escapeHtml(q.backExampleZh)}</p>
                   </div>`
                : ''
            }
          </div>
        </div>
      </div>
      ${
        !session.revealed
          ? `<div class="reveal-action-bar"><button type="button" class="primary-btn" data-action="flip-flashcard" id="btn-reveal-answer">顯示解答（Space）</button></div>`
          : ratingButtonsHtml
      }
    `;
  } else {
    const isAnswered = session.revealed;
    const isCorrect =
      session.selectedOption === q.answer ||
      (q.acceptedAnswers && q.acceptedAnswers.includes((session.typedAnswer || '').trim()));

    bodyHtml = `
      <div class="quiz-question-card quiz-card-enter">
        <div class="quiz-question-head">
          <span class="mode-tag">${escapeHtml(modeInfo?.title || '')}</span>
          ${q.speakText && q.subType !== 'kanji-reading' ? `<button type="button" class="mini-pill-btn" data-action="speak-text" data-text="${escapeHtml(q.speakText)}">🔊 聽發音</button>` : ''}
        </div>

        <h2 class="quiz-prompt ${q.subType === 'cloze' || q.subType === 'grammar-mcq' ? 'is-sentence' : ''}">${escapeHtml(q.prompt)}</h2>
        ${q.promptSub ? `<p class="quiz-prompt-sub">${escapeHtml(q.promptSub)}</p>` : ''}
        ${q.hintZh ? `<p class="quiz-hint-zh">中文提示：${escapeHtml(q.hintZh)}</p>` : ''}

        ${
          q.subType === 'zh-to-jp' && !isAnswered
            ? `<form class="zh-to-jp-input-row" id="form-typed-answer">
                <input type="text" name="typed" class="search-input" placeholder="可輸入日文單字或平假名讀音直接作答，或直接點選下方選項..." autocomplete="off" />
                <button type="submit" class="secondary-btn">送出檢查</button>
               </form>`
            : ''
        }

        <div class="quiz-options-grid">
          ${(q.options || [])
            .map((opt, idx) => {
              let stateClass = '';
              if (isAnswered) {
                if (opt === q.answer) stateClass = 'is-correct';
                else if (opt === session.selectedOption) stateClass = 'is-wrong animate-shake';
              }
              return `
                <button type="button" class="quiz-option-btn ${stateClass}" data-action="pick-option" data-option="${escapeHtml(opt)}" ${isAnswered ? 'disabled' : ''}>
                  <span class="opt-letter">${String.fromCharCode(65 + idx)}</span>
                  <span>${escapeHtml(opt)}</span>
                </button>
              `;
            })
            .join('')}
        </div>

        ${
          isAnswered
            ? `
            <div class="quiz-feedback-box srs-enter ${isCorrect ? 'is-correct' : 'is-wrong'}">
              <div class="feedback-head">
                <strong>${isCorrect ? '⭕ 答對了！' : `❌ 正確答案是：${escapeHtml(q.answer)}`}</strong>
                ${q.speakText ? `<button type="button" class="mini-pill-btn" data-action="speak-text" data-text="${escapeHtml(q.speakText)}">🔊 朗讀</button>` : ''}
              </div>
              ${q.fullSentence ? `<p class="example-ja">${escapeHtml(q.fullSentence)}</p>` : ''}
              <p class="feedback-explain">${escapeHtml(q.explanation || '')}</p>
            </div>
            ${ratingButtonsHtml}
          `
            : `<div class="reveal-action-bar"><button type="button" class="secondary-btn" data-action="reveal-quiz-answer" id="btn-reveal-answer">不確定，直接看解答</button></div>`
        }
      </div>
    `;
  }

  return `
    <section class="paper-panel page-view-shell review-session-shell view-enter">
      <div class="session-top-bar">
        <button type="button" class="mini-pill-btn" data-action="exit-review">← 返回模式清單</button>
        <div class="session-progress-wrap">
          <div class="session-counter-row">
            <span class="session-counter">${escapeHtml(modeInfo?.title || '')}｜第 ${session.index + 1} / ${session.queue.length} 題</span>
            ${(session.combo || 0) >= 2 ? `<span class="combo-pill">🔥 連續記住 x${session.combo}</span>` : ''}
          </div>
          <div class="session-progress-track"><div class="session-progress-fill" style="width:${pct}%"></div></div>
        </div>
      </div>
      ${bodyHtml}
    </section>
  `;
}

export function bindReviewViewEvents({ container, store, tts, viewState, toast, rerender }) {
  container.querySelector('#review-only-due')?.addEventListener('change', (e) => {
    viewState.onlyDue = e.target.checked;
  });

  container.querySelector('#form-typed-answer')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const session = viewState.session;
    if (!session) return;
    const val = (new FormData(e.target).get('typed') || '').trim();
    session.typedAnswer = val;
    session.revealed = true;
    rerender();
  });

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'start-review-mode') {
      const modeId = btn.dataset.mode;
      const queue = buildReviewQueue(store, modeId, { onlyDue: Boolean(viewState.onlyDue) });
      if (queue.length === 0) {
        toast('目前沒有可供複習的項目，請先閱讀晨報或新增單字／文法。', 'warn');
        return;
      }
      viewState.session = {
        modeId,
        queue,
        index: 0,
        revealed: false,
        selectedOption: null,
        typedAnswer: '',
        combo: 0,
        bestCombo: 0,
        results: [],
      };
      rerender();
    } else if (action === 'exit-review') {
      viewState.session = null;
      rerender();
    } else if (action === 'flip-flashcard') {
      if (e.target.closest('[data-action="speak-text"]')) return;
      if (viewState.session) {
        viewState.session.revealed = !viewState.session.revealed;
        rerender();
      }
    } else if (action === 'pick-option') {
      if (viewState.session && !viewState.session.revealed) {
        viewState.session.selectedOption = btn.dataset.option;
        viewState.session.revealed = true;
        rerender();
      }
    } else if (action === 'reveal-quiz-answer') {
      if (viewState.session) {
        viewState.session.revealed = true;
        rerender();
      }
    } else if (action === 'rate-srs') {
      const session = viewState.session;
      if (!session) return;
      const q = session.queue[session.index];
      const rating = btn.dataset.rating;
      const ratingObj = SRS_RATINGS.find((r) => r.key === rating);
      const outcome = store.recordSrsReview(q.itemType, q.itemKey, rating);

      if (rating === 'good' || rating === 'easy') {
        session.combo = (session.combo || 0) + 1;
        session.bestCombo = Math.max(session.bestCombo || 0, session.combo);
      } else {
        session.combo = 0;
      }

      session.results.push({
        label: q.itemType === 'grammar' ? q.item.pattern : q.item.word,
        rating,
        ratingLabel: ratingObj?.label || rating,
        nextInterval: outcome.srs.intervalDays,
        nextMastery: outcome.masteryLevel,
      });
      session.index += 1;
      session.revealed = false;
      session.selectedOption = null;
      session.typedAnswer = '';
      if (session.index >= session.queue.length) {
        triggerCelebrationBurst(btn);
      }
      rerender();
    } else if (action === 'speak-text') {
      e.stopPropagation();
      try {
        tts.speak(btn.dataset.text || '');
      } catch (err) {
        toast(err.message, 'warn');
      }
    }
  });
}
