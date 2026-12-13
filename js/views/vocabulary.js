import { escapeHtml, MASTERY_LEVELS } from '../config.js';
import { daysUntilDue } from '../srs.js';

export function renderVocabularyView({ store, viewState = {} }) {
  const query = (viewState.query || '').trim().toLowerCase();
  const masteryFilter = viewState.masteryFilter || 'all';
  const quickFilter = viewState.quickFilter || (viewState.onlyBookmarked ? 'bookmarked' : 'all');
  const showAddForm = Boolean(viewState.showAddForm);

  const allVocab = store.getMergedVocabulary();
  const counts = {
    all: allVocab.length,
    due: allVocab.filter((v) => daysUntilDue(v.srs) <= 0).length,
    weak: allVocab.filter((v) => (v.masteryLevel || 1) <= 2).length,
    bookmarked: allVocab.filter((v) => v.isBookmarked).length,
  };

  const filtered = allVocab.filter((v) => {
    if (quickFilter === 'bookmarked' && !v.isBookmarked) return false;
    if (quickFilter === 'due' && daysUntilDue(v.srs) > 0) return false;
    if (quickFilter === 'weak' && (v.masteryLevel || 1) > 2) return false;
    if (masteryFilter !== 'all' && String(v.masteryLevel) !== String(masteryFilter)) return false;
    if (query) {
      const hay = [
        v.word,
        v.reading,
        v.meaningZh,
        v.pos,
        v.note,
        ...(v.collocations || []),
        ...(v.newsExamples || []).map((e) => e.ja),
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
          <span class="view-kicker">MY VOCABULARY ・ 個人單字庫</span>
          <h1 class="view-title">我的單字</h1>
          <p class="view-subtitle">自動去重並合併跨多篇晨報的真實新聞例句，支援 5 級熟悉度管理、SRS 追蹤與手動新增（目前共 ${allVocab.length} 詞）。</p>
        </div>
        <button type="button" class="primary-btn" data-action="toggle-add-vocab" id="btn-toggle-add-vocab">
          ${showAddForm ? '✕ 關閉新增表單' : '+ 手動新增單字'}
        </button>
      </header>

      ${
        showAddForm
          ? `
          <form class="add-item-form srs-enter" id="form-add-vocab">
            <h3>手動新增單字</h3>
            <div class="form-grid">
              <label>日文單字 *<input type="text" name="word" required placeholder="例：抜本的" /></label>
              <label>平假名讀音 *<input type="text" name="reading" required placeholder="例：ばっぽんてき" /></label>
              <label>詞性<input type="text" name="pos" placeholder="例：ナ形容詞" value="名詞" /></label>
              <label>繁中意思 *<input type="text" name="meaningZh" required placeholder="例：徹底的、根本性的" /></label>
              <label>常見搭配（以逗號分隔）<input type="text" name="collocations" placeholder="例：抜本的な改革、抜本的見直し" /></label>
              <label>熟悉度
                <select name="masteryLevel">
                  ${MASTERY_LEVELS.map((m) => `<option value="${m.level}">${escapeHtml(m.label)}</option>`).join('')}
                </select>
              </label>
              <label class="span-2">例句（日文）<input type="text" name="exampleJa" placeholder="例：人手不足の解消には抜本的な制度改革が不可欠だ。" /></label>
              <label class="span-2">例句翻譯（繁中）<input type="text" name="exampleZh" placeholder="例：要解決缺工問題，根本性的制度改革不可或缺。" /></label>
              <label class="span-2">個人筆記<input type="text" name="note" placeholder="輸入記憶口訣或使用備註..." /></label>
            </div>
            <div class="form-actions">
              <button type="submit" class="primary-btn">儲存單字</button>
              <button type="button" class="secondary-btn" data-action="toggle-add-vocab">取消</button>
            </div>
          </form>
          `
          : ''
      }

      <div class="quick-filter-pills" role="group" aria-label="單字快速篩選">
        <button type="button" class="tag-pill-btn ${quickFilter === 'all' ? 'is-active' : ''}" data-action="vocab-quick-filter" data-filter="all">全部 (${counts.all})</button>
        <button type="button" class="tag-pill-btn ${quickFilter === 'due' ? 'is-active' : ''}" data-action="vocab-quick-filter" data-filter="due">今日待複習 (${counts.due})</button>
        <button type="button" class="tag-pill-btn ${quickFilter === 'weak' ? 'is-active' : ''}" data-action="vocab-quick-filter" data-filter="weak">不熟悉 Lv.1-2 (${counts.weak})</button>
        <button type="button" class="tag-pill-btn ${quickFilter === 'bookmarked' ? 'is-active' : ''}" data-action="vocab-quick-filter" data-filter="bookmarked">★ 已收藏 (${counts.bookmarked})</button>
      </div>

      <div class="filter-bar">
        <input type="search" id="vocab-search" class="search-input" value="${escapeHtml(viewState.query || '')}" placeholder="搜尋單字、讀音、繁中意思、搭配詞或筆記..." />
        <select id="vocab-mastery-filter" class="filter-select" aria-label="熟悉度篩選">
          <option value="all" ${masteryFilter === 'all' ? 'selected' : ''}>全部熟悉度</option>
          ${MASTERY_LEVELS.map(
            (m) => `<option value="${m.level}" ${String(masteryFilter) === String(m.level) ? 'selected' : ''}>${escapeHtml(m.label)}</option>`,
          ).join('')}
        </select>
      </div>

      <div class="bank-list">
        ${
          filtered.length === 0
            ? `<div class="empty-inline">目前沒有符合條件的單字。</div>`
            : filtered
                .map((v) => {
                  const dueDays = daysUntilDue(v.srs);
                  const dueBadge =
                    dueDays <= 0
                      ? `<span class="due-pill is-due">今日待複習</span>`
                      : `<span class="due-pill">${dueDays} 天後複習（間隔 ${v.srs?.intervalDays || 1} 天）</span>`;
                  return `
                    <article class="vocab-card bank-card reveal-item">
                      <div class="vocab-card-header">
                        <div class="vocab-word-group">
                          <h3 class="vocab-word">${escapeHtml(v.word)}</h3>
                          <span class="vocab-reading">${escapeHtml(v.reading)}</span>
                          <span class="vocab-pos-tag">${escapeHtml(v.pos)}</span>
                          <span class="vocab-jlpt-tag">${escapeHtml(v.jlpt)}</span>
                          ${v.isCustom ? `<span class="custom-badge">手動新增</span>` : ''}
                          ${v.newsExamples.length > 1 ? `<span class="merge-badge">合併 ${v.newsExamples.length} 篇新聞例句</span>` : ''}
                        </div>
                        <div class="vocab-card-actions">
                          ${dueBadge}
                          <button type="button" class="icon-btn" data-action="speak-text" data-text="${escapeHtml(v.word)}">🔊 發音</button>
                          <button type="button" class="icon-btn btn-bookmark-pop ${v.isBookmarked ? 'is-active' : ''}" data-action="toggle-vocab-bm" data-word="${escapeHtml(v.word)}">
                            ${v.isBookmarked ? '★ 已收藏' : '☆ 收藏'}
                          </button>
                          ${v.isCustom ? `<button type="button" class="icon-btn is-danger" data-action="delete-custom-vocab" data-word="${escapeHtml(v.word)}">刪除</button>` : ''}
                        </div>
                      </div>

                      <p class="vocab-meaning"><strong>繁中意思：</strong>${escapeHtml(v.meaningZh)}</p>

                      ${
                        v.collocations?.length
                          ? `<div class="collocation-list">${v.collocations.map((c) => `<button type="button" class="collocation-chip is-interactive" data-action="speak-text" data-text="${escapeHtml(String(c).replace(/[（(][^）)]*[）)]/g, '').trim())}" title="點擊朗讀日文搭配">${escapeHtml(c)}</button>`).join('')}</div>`
                          : ''
                      }

                      ${
                        v.newsExamples.length > 0
                          ? `<div class="merged-examples">
                              <span class="meta-micro-label">跨篇新聞例句（${v.newsExamples.length}）</span>
                              ${v.newsExamples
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
                        v.extensionExamples?.length
                          ? `<div class="vocab-example-box is-extension">
                              <div class="example-label-row">
                                <span class="source-badge badge-ai">${escapeHtml(v.extensionExamples[0].sourceLabel || 'AI 編寫延伸例句')}</span>
                              </div>
                              <p class="example-ja">${escapeHtml(v.extensionExamples[0].ja)}</p>
                              <p class="example-zh">${escapeHtml(v.extensionExamples[0].zh)}</p>
                            </div>`
                          : ''
                      }

                      <div class="card-footer-tools">
                        <div class="mastery-inline">
                          <span class="meta-micro-label">熟悉度：</span>
                          ${MASTERY_LEVELS.map(
                            (m) => `
                            <button type="button" class="mastery-dot ${v.masteryLevel === m.level ? 'is-selected' : ''}"
                              data-action="set-vocab-mastery" data-word="${escapeHtml(v.word)}" data-level="${m.level}" title="${escapeHtml(m.label)}">${m.level}</button>
                          `,
                          ).join('')}
                        </div>
                        <div class="inline-note-wrap">
                          <input type="text" class="inline-note-input" data-action="edit-vocab-note" data-word="${escapeHtml(v.word)}"
                            value="${escapeHtml(v.note || '')}" placeholder="新增或編輯個人單字筆記（自動儲存）..." />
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

export function bindVocabularyViewEvents({ container, store, tts, viewState, navigate, toast, rerender }) {
  container.querySelector('#vocab-search')?.addEventListener('input', (e) => {
    viewState.query = e.target.value;
    rerender();
  });
  container.querySelector('#vocab-mastery-filter')?.addEventListener('change', (e) => {
    viewState.masteryFilter = e.target.value;
    rerender();
  });

  container.querySelector('#form-add-vocab')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      store.addCustomVocab({
        word: fd.get('word'),
        reading: fd.get('reading'),
        pos: fd.get('pos'),
        meaningZh: fd.get('meaningZh'),
        collocations: fd.get('collocations'),
        masteryLevel: Number(fd.get('masteryLevel')),
        exampleJa: fd.get('exampleJa'),
        exampleZh: fd.get('exampleZh'),
        note: fd.get('note'),
      });
      viewState.showAddForm = false;
      toast(`已新增單字「${fd.get('word')}」並加入複習排程！`);
      rerender();
    } catch (err) {
      toast(err.message, 'warn');
    }
  });

  container.addEventListener('input', (e) => {
    if (e.target.matches('[data-action="edit-vocab-note"]')) {
      store.saveVocabNote(e.target.dataset.word, e.target.value);
    }
  });

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'toggle-add-vocab') {
      viewState.showAddForm = !viewState.showAddForm;
      rerender();
    } else if (action === 'vocab-quick-filter') {
      viewState.quickFilter = btn.dataset.filter;
      viewState.onlyBookmarked = btn.dataset.filter === 'bookmarked';
      rerender();
    } else if (action === 'toggle-vocab-bm-filter') {
      viewState.onlyBookmarked = !viewState.onlyBookmarked;
      rerender();
    } else if (action === 'toggle-vocab-bm') {
      store.toggleVocabBookmark(btn.dataset.word);
      rerender();
    } else if (action === 'set-vocab-mastery') {
      store.setVocabMastery(btn.dataset.word, Number(btn.dataset.level));
      toast(`已更新「${btn.dataset.word}」熟悉度為 Lv.${btn.dataset.level}`);
      rerender();
    } else if (action === 'delete-custom-vocab') {
      store.deleteCustomVocab(btn.dataset.word);
      toast(`已刪除自訂單字「${btn.dataset.word}」`);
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
