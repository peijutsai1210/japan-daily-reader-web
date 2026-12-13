import { escapeHtml, MASTERY_LEVELS } from '../config.js';
import { daysUntilDue } from '../srs.js';

export function renderGrammarView({ store, viewState = {} }) {
  const query = (viewState.query || '').trim().toLowerCase();
  const masteryFilter = viewState.masteryFilter || 'all';
  const quickFilter = viewState.quickFilter || (viewState.onlyBookmarked ? 'bookmarked' : 'all');
  const showAddForm = Boolean(viewState.showAddForm);

  const allGrammar = store.getMergedGrammar();
  const counts = {
    all: allGrammar.length,
    due: allGrammar.filter((g) => daysUntilDue(g.srs) <= 0).length,
    weak: allGrammar.filter((g) => (g.masteryLevel || 1) <= 2).length,
    bookmarked: allGrammar.filter((g) => g.isBookmarked).length,
  };

  const filtered = allGrammar.filter((g) => {
    if (quickFilter === 'bookmarked' && !g.isBookmarked) return false;
    if (quickFilter === 'due' && daysUntilDue(g.srs) > 0) return false;
    if (quickFilter === 'weak' && (g.masteryLevel || 1) > 2) return false;
    if (masteryFilter !== 'all' && String(g.masteryLevel) !== String(masteryFilter)) return false;
    if (query) {
      const hay = [
        g.pattern,
        g.meaningZh,
        g.nuance,
        g.connection,
        g.note,
        ...(g.articleExamples || []).map((e) => e.ja),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  return `
    <section class="paper-panel page-view-shell view-enter">
      <header class="view-header">
        <div>
          <span class="view-kicker">MY GRAMMAR ・ 個人文法庫</span>
          <h1 class="view-title">我的文法</h1>
          <p class="view-subtitle">彙整去重所有晨報 JLPT N1／商務文法，保留跨篇本文例句、相似文法比較、常見錯誤與 5 級熟悉度（目前共 ${allGrammar.length} 項）。</p>
        </div>
        <button type="button" class="primary-btn" data-action="toggle-add-grammar" id="btn-toggle-add-grammar">
          ${showAddForm ? '✕ 關閉新增表單' : '+ 手動新增文法'}
        </button>
      </header>

      ${
        showAddForm
          ? `
          <form class="add-item-form srs-enter" id="form-add-grammar">
            <h3>手動新增文法</h3>
            <div class="form-grid">
              <label>文法句型 *<input type="text" name="pattern" required placeholder="例：〜を踏まえて" /></label>
              <label>繁中意思 *<input type="text" name="meaningZh" required placeholder="例：基於……、考量到……" /></label>
              <label>接續方式<input type="text" name="connection" placeholder="例：名詞 ＋ を踏まえて" /></label>
              <label>熟悉度
                <select name="masteryLevel">
                  ${MASTERY_LEVELS.map((m) => `<option value="${m.level}">${escapeHtml(m.label)}</option>`).join('')}
                </select>
              </label>
              <label class="span-2">語感與使用時機<input type="text" name="nuance" placeholder="例：正式書面及商務簡報高頻，以前述前提作為後續決策依據。" /></label>
              <label class="span-2">例句（日文）<input type="text" name="exampleJa" placeholder="例：調査結果を踏まえて、来年度の計画を策定する。" /></label>
              <label class="span-2">例句翻譯（繁中）<input type="text" name="exampleZh" placeholder="例：基於調查結果，制定明年度的計畫。" /></label>
              <label>相似文法比較<input type="text" name="comparison" placeholder="例：與「〜に基づいて」相比更強調綜合考量。" /></label>
              <label>常見錯誤備註<input type="text" name="commonMistake" placeholder="例：不與具體行動無關的單純時間先後連用。" /></label>
              <label class="span-2">個人筆記<input type="text" name="note" placeholder="個人學習備忘..." /></label>
            </div>
            <div class="form-actions">
              <button type="submit" class="primary-btn">儲存文法</button>
              <button type="button" class="secondary-btn" data-action="toggle-add-grammar">取消</button>
            </div>
          </form>
          `
          : ''
      }

      <div class="quick-filter-pills" role="group" aria-label="文法快速篩選">
        <button type="button" class="tag-pill-btn ${quickFilter === 'all' ? 'is-active' : ''}" data-action="grammar-quick-filter" data-filter="all">全部 (${counts.all})</button>
        <button type="button" class="tag-pill-btn ${quickFilter === 'due' ? 'is-active' : ''}" data-action="grammar-quick-filter" data-filter="due">今日待複習 (${counts.due})</button>
        <button type="button" class="tag-pill-btn ${quickFilter === 'weak' ? 'is-active' : ''}" data-action="grammar-quick-filter" data-filter="weak">不熟悉 Lv.1-2 (${counts.weak})</button>
        <button type="button" class="tag-pill-btn ${quickFilter === 'bookmarked' ? 'is-active' : ''}" data-action="grammar-quick-filter" data-filter="bookmarked">★ 已收藏 (${counts.bookmarked})</button>
      </div>

      <div class="filter-bar">
        <input type="search" id="grammar-search" class="search-input" value="${escapeHtml(viewState.query || '')}" placeholder="搜尋文法句型、意思、語感、接續或筆記..." />
        <select id="grammar-mastery-filter" class="filter-select" aria-label="熟悉度篩選">
          <option value="all" ${masteryFilter === 'all' ? 'selected' : ''}>全部熟悉度</option>
          ${MASTERY_LEVELS.map(
            (m) => `<option value="${m.level}" ${String(masteryFilter) === String(m.level) ? 'selected' : ''}>${escapeHtml(m.label)}</option>`,
          ).join('')}
        </select>
      </div>

      <div class="bank-list">
        ${
          filtered.length === 0
            ? `<div class="empty-inline">目前沒有符合條件的文法。</div>`
            : filtered
                .map((g) => {
                  const dueDays = daysUntilDue(g.srs);
                  const dueBadge =
                    dueDays <= 0
                      ? `<span class="due-pill is-due">今日待複習</span>`
                      : `<span class="due-pill">${dueDays} 天後複習（間隔 ${g.srs?.intervalDays || 1} 天）</span>`;
                  return `
                    <article class="grammar-card bank-card reveal-item">
                      <div class="grammar-card-header">
                        <div>
                          <div class="grammar-title-row">
                            <h3 class="grammar-pattern">${escapeHtml(g.pattern)}</h3>
                            <span class="vocab-jlpt-tag is-coral">${escapeHtml(g.jlpt)}</span>
                            ${g.isCustom ? `<span class="custom-badge">手動新增</span>` : ''}
                            ${g.articleExamples.length > 1 ? `<span class="merge-badge">合併 ${g.articleExamples.length} 篇例句</span>` : ''}
                          </div>
                        </div>
                        <div class="vocab-card-actions">
                          ${dueBadge}
                          <button type="button" class="icon-btn" data-action="speak-text" data-text="${escapeHtml(g.articleExamples?.[0]?.ja || g.extensionExamples?.[0]?.ja || g.pattern)}">🔊 朗讀</button>
                          <button type="button" class="icon-btn ${g.isBookmarked ? 'is-active' : ''}" data-action="toggle-grammar-bm" data-pattern="${escapeHtml(g.pattern)}">
                            ${g.isBookmarked ? '★ 已收藏' : '☆ 收藏'}
                          </button>
                          ${g.isCustom ? `<button type="button" class="icon-btn is-danger" data-action="delete-custom-grammar" data-pattern="${escapeHtml(g.pattern)}">刪除</button>` : ''}
                        </div>
                      </div>

                      <div class="grammar-core-grid">
                        <div class="grammar-info-block">
                          <span class="meta-micro-label">繁中意思</span>
                          <p class="grammar-meaning">${escapeHtml(g.meaningZh)}</p>
                        </div>
                        <div class="grammar-info-block">
                          <span class="meta-micro-label">接續方式</span>
                          <pre class="grammar-connection">${escapeHtml(g.connection || '—')}</pre>
                        </div>
                      </div>

                      ${g.nuance ? `<div class="grammar-nuance-box"><span class="meta-micro-label">語感</span><p>${escapeHtml(g.nuance)}</p></div>` : ''}

                      ${
                        g.articleExamples.length > 0
                          ? `<div class="merged-examples">
                              <span class="meta-micro-label">跨篇本文例句（${g.articleExamples.length}）</span>
                              ${g.articleExamples
                                .map(
                                  (ex) => `
                                <div class="vocab-example-box">
                                  <div class="example-label-row">
                                    <span class="source-badge badge-news">${escapeHtml(ex.editionDate)}</span>
                                    <span class="source-caption">${escapeHtml(ex.sourceLabel)}</span>
                                    <button type="button" class="mini-text-btn" data-action="open-edition" data-edition-id="${escapeHtml(ex.editionId)}">返回原始新聞 →</button>
                                  </div>
                                  <p class="example-ja">${escapeHtml(ex.ja)}</p>
                                  <p class="example-zh">${escapeHtml(ex.zh)}</p>
                                </div>
                              `,
                                )
                                .join('')}
                            </div>`
                          : ''
                      }

                      ${
                        g.extensionExamples?.length
                          ? `<div class="grammar-extensions">
                              <span class="meta-micro-label">延伸例句（${g.extensionExamples.length}）</span>
                              ${g.extensionExamples
                                .map(
                                  (ex) => `
                                <div class="vocab-example-box is-extension">
                                  <div class="example-label-row">
                                    <span class="source-badge badge-ai">✦ ${escapeHtml(ex.sourceLabel || 'AI 編寫延伸例句')}</span>
                                  </div>
                                  <p class="example-ja">${escapeHtml(ex.ja)}</p>
                                  <p class="example-zh">${escapeHtml(ex.zh)}</p>
                                </div>
                              `,
                                )
                                .join('')}
                            </div>`
                          : ''
                      }

                      ${
                        g.comparisons?.length
                          ? `<div class="grammar-sub-block">
                              <span class="meta-micro-label">相似文法比較</span>
                              <div class="comparison-list">
                                ${g.comparisons.map((c) => `<div class="comparison-item"><strong class="comparison-pattern">${escapeHtml(c.pattern)}</strong><p>${escapeHtml(c.difference)}</p></div>`).join('')}
                              </div>
                            </div>`
                          : ''
                      }

                      ${
                        g.commonMistakes?.length
                          ? `<div class="grammar-sub-block">
                              <span class="meta-micro-label">常見錯誤與修正</span>
                              <div class="mistakes-list">
                                ${g.commonMistakes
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
                            </div>`
                          : ''
                      }

                      <div class="card-footer-tools">
                        <div class="mastery-inline">
                          <span class="meta-micro-label">熟悉度：</span>
                          ${MASTERY_LEVELS.map(
                            (m) => `
                            <button type="button" class="mastery-dot ${g.masteryLevel === m.level ? 'is-selected' : ''}"
                              data-action="set-grammar-mastery" data-pattern="${escapeHtml(g.pattern)}" data-level="${m.level}" title="${escapeHtml(m.label)}">${m.level}</button>
                          `,
                          ).join('')}
                        </div>
                        <div class="inline-note-wrap">
                          <input type="text" class="inline-note-input" data-action="edit-grammar-note" data-pattern="${escapeHtml(g.pattern)}"
                            value="${escapeHtml(g.note || '')}" placeholder="新增或編輯文法個人筆記（自動儲存）..." />
                        </div>
                      </div>
                    </article>
                  `;
                })
                .join('')
        }
      </div>
    </section>
  `;
}

export function bindGrammarViewEvents({ container, store, tts, viewState, navigate, toast, rerender }) {
  container.querySelector('#grammar-search')?.addEventListener('input', (e) => {
    viewState.query = e.target.value;
    rerender();
  });
  container.querySelector('#grammar-mastery-filter')?.addEventListener('change', (e) => {
    viewState.masteryFilter = e.target.value;
    rerender();
  });

  container.querySelector('#form-add-grammar')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      store.addCustomGrammar({
        pattern: fd.get('pattern'),
        meaningZh: fd.get('meaningZh'),
        connection: fd.get('connection'),
        nuance: fd.get('nuance'),
        masteryLevel: Number(fd.get('masteryLevel')),
        exampleJa: fd.get('exampleJa'),
        exampleZh: fd.get('exampleZh'),
        comparison: fd.get('comparison'),
        commonMistake: fd.get('commonMistake'),
        note: fd.get('note'),
      });
      viewState.showAddForm = false;
      toast(`已新增文法「${fd.get('pattern')}」並加入複習排程！`);
      rerender();
    } catch (err) {
      toast(err.message, 'warn');
    }
  });

  container.addEventListener('input', (e) => {
    if (e.target.matches('[data-action="edit-grammar-note"]')) {
      store.saveGrammarNote(e.target.dataset.pattern, e.target.value);
    }
  });

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'toggle-add-grammar') {
      viewState.showAddForm = !viewState.showAddForm;
      rerender();
    } else if (action === 'grammar-quick-filter') {
      viewState.quickFilter = btn.dataset.filter;
      viewState.onlyBookmarked = btn.dataset.filter === 'bookmarked';
      rerender();
    } else if (action === 'toggle-grammar-bm-filter') {
      viewState.onlyBookmarked = !viewState.onlyBookmarked;
      rerender();
    } else if (action === 'toggle-grammar-bm') {
      store.toggleGrammarBookmark(btn.dataset.pattern);
      rerender();
    } else if (action === 'set-grammar-mastery') {
      store.setGrammarMastery(btn.dataset.pattern, Number(btn.dataset.level));
      toast(`已更新「${btn.dataset.pattern}」熟悉度為 Lv.${btn.dataset.level}`);
      rerender();
    } else if (action === 'delete-custom-grammar') {
      store.deleteCustomGrammar(btn.dataset.pattern);
      toast(`已刪除自訂文法「${btn.dataset.pattern}」`);
      rerender();
    } else if (action === 'speak-text') {
      try {
        tts.speak(btn.dataset.text || '');
      } catch (err) {
        toast(err.message, 'warn');
      }
    } else if (action === 'open-edition') {
      navigate('today', { editionId: btn.dataset.editionId });
    }
  });
}
