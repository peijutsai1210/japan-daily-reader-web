import { escapeHtml } from '../config.js';

export function renderArchiveView({ store, viewState = {} }) {
  const mode = viewState.mode || 'timeline'; // 'timeline' | 'calendar'
  const query = (viewState.query || '').trim().toLowerCase();
  const category = viewState.category || 'all';
  const statusFilter = viewState.statusFilter || 'all'; // 'all' | 'unread' | 'read' | 'bookmarked'

  const latestDate = store.editions[0]?.date || '2026-12-06';
  const [defaultYear, defaultMonth] = latestDate.split('-').map(Number);
  const calYear = viewState.calYear || defaultYear;
  const calMonth = viewState.calMonth || defaultMonth;

  const categories = ['all', ...new Set(store.editions.map((e) => e.category).filter(Boolean))];

  const filtered = store.editions.filter((ed) => {
    const st = store.getArticleState(ed.id);
    if (category !== 'all' && ed.category !== category) return false;
    if (statusFilter === 'read' && !st.isRead) return false;
    if (statusFilter === 'unread' && st.isRead) return false;
    if (statusFilter === 'bookmarked' && !st.isBookmarked) return false;
    if (query) {
      const hay = [
        ed.date,
        ed.titleJa,
        ed.titleZh,
        ed.source?.name,
        ed.category,
        ...(ed.tags || []),
        ...(ed.vocabulary || []).map((v) => `${v.word} ${v.reading} ${v.meaningZh}`),
        ed.grammar?.pattern,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  // Build calendar grid for calYear / calMonth
  const editionByDate = new Map(store.editions.map((e) => [e.date, e]));
  const firstDayWeekday = new Date(Date.UTC(calYear, calMonth - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();

  let calendarCells = '';
  for (let i = 0; i < firstDayWeekday; i++) {
    calendarCells += `<div class="cal-cell is-empty"></div>`;
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const ed = editionByDate.get(dateKey);
    const st = ed ? store.getArticleState(ed.id) : null;
    if (ed) {
      calendarCells += `
        <button type="button" class="cal-cell has-edition ${st.isRead ? 'is-read' : ''}" data-action="open-edition" data-edition-id="${escapeHtml(ed.id)}">
          <div class="cal-day-head">
            <span class="cal-day-num">${day}</span>
            <span class="cal-status-dot">${st.isRead ? '✓' : '●'}</span>
          </div>
          <span class="cal-ed-cat">${escapeHtml(ed.category)}</span>
          <span class="cal-ed-title">${escapeHtml(ed.titleZh || ed.titleJa)}</span>
        </button>
      `;
    } else {
      calendarCells += `
        <div class="cal-cell">
          <span class="cal-day-num">${day}</span>
        </div>
      `;
    }
  }

  return `
    <section class="paper-panel page-view-shell view-enter">
      <header class="view-header">
        <div>
          <span class="view-kicker">ARCHIVE ・ 歷史晨報典藏庫</span>
          <h1 class="view-title">歷史晨報</h1>
          <p class="view-subtitle">永久累積保存每一期真實日本新聞精讀晨報，不覆蓋過往紀錄（目前共收錄 ${store.editions.length} 期）。</p>
        </div>
        <div class="segmented-control">
          <button type="button" class="seg-btn ${mode === 'timeline' ? 'is-active' : ''}" data-action="archive-mode" data-mode="timeline">時間軸檢視</button>
          <button type="button" class="seg-btn ${mode === 'calendar' ? 'is-active' : ''}" data-action="archive-mode" data-mode="calendar">月曆檢視</button>
        </div>
      </header>

      <div class="filter-bar">
        <input type="search" id="archive-search" class="search-input" value="${escapeHtml(viewState.query || '')}" placeholder="搜尋標題、日期、來源媒體、單字或文法..." />
        <select id="archive-category" class="filter-select" aria-label="分類篩選">
          ${categories
            .map(
              (c) => `<option value="${escapeHtml(c)}" ${category === c ? 'selected' : ''}>${c === 'all' ? '全部分類' : escapeHtml(c)}</option>`,
            )
            .join('')}
        </select>
        <select id="archive-status" class="filter-select" aria-label="閱讀狀態篩選">
          <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>全部狀態</option>
          <option value="unread" ${statusFilter === 'unread' ? 'selected' : ''}>未讀</option>
          <option value="read" ${statusFilter === 'read' ? 'selected' : ''}>已讀</option>
          <option value="bookmarked" ${statusFilter === 'bookmarked' ? 'selected' : ''}>已收藏</option>
        </select>
      </div>

      ${
        mode === 'calendar'
          ? `
          <div class="calendar-panel srs-enter">
            <div class="calendar-header">
              <button type="button" class="mini-pill-btn" data-action="cal-prev">← 上個月</button>
              <h2>${calYear} 年 ${calMonth} 月</h2>
              <button type="button" class="mini-pill-btn" data-action="cal-next">下個月 →</button>
            </div>
            <div class="cal-weekdays">
              <span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span>
            </div>
            <div class="cal-grid">${calendarCells}</div>
          </div>
          `
          : `
          <div class="timeline-list">
            ${
              filtered.length === 0
                ? `<div class="empty-inline">找不到符合篩選條件的歷史晨報。</div>`
                : filtered
                    .map((ed) => {
                      const st = store.getArticleState(ed.id);
                      return `
                        <article class="timeline-card reveal-item">
                          <div class="timeline-date-col">
                            <span class="tl-issue">NO.${String(ed.issueNumber || 1).padStart(3, '0')}</span>
                            <time class="tl-date">${escapeHtml(ed.date)}</time>
                            <span class="tl-source">${escapeHtml(ed.source?.name || '')}</span>
                          </div>
                          <div class="timeline-body-col">
                            <div class="tl-badges">
                              <span class="meta-category">${escapeHtml(ed.category)}</span>
                              ${st.isRead ? `<span class="badge-read">✓ 已讀</span>` : `<span class="badge-unread">未讀</span>`}
                              ${st.isBookmarked ? `<span class="badge-star">★ 已收藏</span>` : ''}
                            </div>
                            <h3 class="tl-title-ja">${escapeHtml(ed.titleJa)}</h3>
                            <p class="tl-title-zh">${escapeHtml(ed.titleZh)}</p>
                            <div class="tl-vocab-preview">
                              ${(ed.vocabulary || []).map((v) => `<span class="collocation-chip">${escapeHtml(v.word)}</span>`).join('')}
                              ${ed.grammar ? `<span class="grammar-mini-chip">${escapeHtml(ed.grammar.pattern)}</span>` : ''}
                            </div>
                          </div>
                          <div class="timeline-action-col">
                            <button type="button" class="primary-btn" data-action="open-edition" data-edition-id="${escapeHtml(ed.id)}">開啟精讀 →</button>
                          </div>
                        </article>
                      `;
                    })
                    .join('')
            }
          </div>
          `
      }
    </section>
  `;
}

export function bindArchiveViewEvents({ container, viewState, navigate, rerender }) {
  container.querySelector('#archive-search')?.addEventListener('input', (e) => {
    viewState.query = e.target.value;
    rerender();
  });
  container.querySelector('#archive-category')?.addEventListener('change', (e) => {
    viewState.category = e.target.value;
    rerender();
  });
  container.querySelector('#archive-status')?.addEventListener('change', (e) => {
    viewState.statusFilter = e.target.value;
    rerender();
  });

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'archive-mode') {
      viewState.mode = btn.dataset.mode;
      rerender();
    } else if (action === 'open-edition') {
      navigate('today', { editionId: btn.dataset.editionId });
    } else if (action === 'cal-prev') {
      const y = viewState.calYear || 2026;
      const m = viewState.calMonth || 12;
      viewState.calYear = m === 1 ? y - 1 : y;
      viewState.calMonth = m === 1 ? 12 : m - 1;
      rerender();
    } else if (action === 'cal-next') {
      const y = viewState.calYear || 2026;
      const m = viewState.calMonth || 12;
      viewState.calYear = m === 12 ? y + 1 : y;
      viewState.calMonth = m === 12 ? 1 : m + 1;
      rerender();
    }
  });
}
