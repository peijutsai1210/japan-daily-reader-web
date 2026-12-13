import { escapeHtml } from '../config.js';

const TYPE_LABELS = {
  all: '全部類型',
  article: '文章閱讀筆記',
  highlight: '反白摘錄筆記',
  vocab: '單字筆記',
  grammar: '文法筆記',
  free: '自由學習筆記',
};

function formatTimestamp(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function renderNotesView({ store, viewState = {} }) {
  const query = (viewState.query || '').trim().toLowerCase();
  const typeFilter = viewState.typeFilter || 'all';
  const tagFilter = viewState.tagFilter || 'all';
  const showAddForm = Boolean(viewState.showAddForm);
  const editingId = viewState.editingId || null;

  const allNotes = store.getAllUnifiedNotes();
  const allTags = [...new Set(allNotes.flatMap((n) => n.tags || []).filter(Boolean))];

  const filtered = allNotes.filter((n) => {
    if (typeFilter !== 'all' && n.sourceType !== typeFilter) return false;
    if (tagFilter !== 'all' && !(n.tags || []).includes(tagFilter)) return false;
    if (query) {
      const hay = [n.title, n.quoteText, n.content, n.editionTitle, ...(n.tags || [])]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const editingNote = editingId ? store.userState.notes?.[editingId] : null;

  return `
    <section class="paper-panel page-view-shell view-enter">
      <header class="view-header">
        <div>
          <span class="view-kicker">MY NOTES ・ 學習筆記本</span>
          <h1 class="view-title">我的筆記</h1>
          <p class="view-subtitle">集中管理文章閱讀筆記、反白畫線摘錄、單字與文法筆記，附時間戳記與一鍵返回原始新聞（共 ${allNotes.length} 則）。</p>
        </div>
        <button type="button" class="primary-btn" data-action="toggle-add-note" id="btn-toggle-add-note">
          ${showAddForm ? '✕ 關閉筆記表單' : '+ 新增筆記'}
        </button>
      </header>

      ${
        showAddForm || editingNote
          ? `
          <form class="add-item-form srs-enter" id="form-save-note">
            <h3>${editingNote ? '編輯筆記' : '新增學習筆記'}</h3>
            <input type="hidden" name="id" value="${escapeHtml(editingNote?.id || '')}" />
            <div class="form-grid">
              <label>標題 *<input type="text" name="title" required value="${escapeHtml(editingNote?.title || '')}" placeholder="例：日本 AI 省人化政策商務詞彙整理" /></label>
              <label>關聯晨報（選填）
                <select name="editionId">
                  <option value="">不關聯特定晨報</option>
                  ${store.editions
                    .map(
                      (ed) =>
                        `<option value="${escapeHtml(ed.id)}" ${editingNote?.editionId === ed.id ? 'selected' : ''}>${escapeHtml(ed.date)}｜${escapeHtml(ed.titleZh || ed.titleJa)}</option>`,
                    )
                    .join('')}
                </select>
              </label>
              <label class="span-2">引用原文（選填）<input type="text" name="quoteText" value="${escapeHtml(editingNote?.quoteText || '')}" placeholder="可貼上原文關鍵句..." /></label>
              <label class="span-2">筆記內容 *<textarea name="content" rows="4" required placeholder="記錄學習重點、商務應用或比較整理...">${escapeHtml(editingNote?.content || '')}</textarea></label>
              <label class="span-2">標籤（以空白或逗號分隔）<input type="text" name="tags" value="${escapeHtml((editingNote?.tags || []).join(' '))}" placeholder="例：N1文法 商務日文 政策分析" /></label>
            </div>
            <div class="form-actions">
              <button type="submit" class="primary-btn">儲存筆記</button>
              <button type="button" class="secondary-btn" data-action="cancel-note-form">取消</button>
            </div>
          </form>
          `
          : ''
      }

      <div class="filter-bar">
        <input type="search" id="notes-search" class="search-input" value="${escapeHtml(viewState.query || '')}" placeholder="搜尋筆記標題、引文、內容或標籤..." />
        <select id="notes-type-filter" class="filter-select" aria-label="筆記類型篩選">
          ${Object.entries(TYPE_LABELS)
            .map(([k, lbl]) => `<option value="${k}" ${typeFilter === k ? 'selected' : ''}>${lbl}</option>`)
            .join('')}
        </select>
      </div>

      ${
        allTags.length > 0
          ? `<div class="tag-filter-strip">
              <button type="button" class="tag-pill-btn ${tagFilter === 'all' ? 'is-active' : ''}" data-action="filter-tag" data-tag="all">全部標籤</button>
              ${allTags
                .map(
                  (t) =>
                    `<button type="button" class="tag-pill-btn ${tagFilter === t ? 'is-active' : ''}" data-action="filter-tag" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`,
                )
                .join('')}
            </div>`
          : ''
      }

      <div class="notes-grid">
        ${
          filtered.length === 0
            ? `<div class="empty-inline">尚無筆記紀錄。您可以在今日晨報反白文章加入筆記、編輯本篇閱讀筆記，或點擊右上角「+ 新增筆記」。</div>`
            : filtered
                .map(
                  (n) => `
                <article class="note-card reveal-item type-${escapeHtml(n.sourceType)}">
                  <div class="note-card-head">
                    <span class="note-type-badge">${escapeHtml(TYPE_LABELS[n.sourceType] || '筆記')}</span>
                    <time class="note-timestamp">${escapeHtml(formatTimestamp(n.updatedAt))}</time>
                  </div>
                  <h3 class="note-card-title">${escapeHtml(n.title || '未命名筆記')}</h3>
                  ${n.quoteText ? `<blockquote class="note-quote">「${escapeHtml(n.quoteText)}」</blockquote>` : ''}
                  <p class="note-card-body">${escapeHtml(n.content)}</p>
                  ${
                    (n.tags || []).length > 0
                      ? `<div class="note-tags-list">${n.tags.map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join('')}</div>`
                      : ''
                  }
                  <div class="note-card-foot">
                    ${
                      n.editionId
                        ? `<button type="button" class="mini-pill-btn" data-action="open-edition" data-edition-id="${escapeHtml(n.editionId)}">← 返回原始新聞（${escapeHtml(n.editionDate || n.editionId)}）</button>`
                        : `<span class="muted-small">獨立學習筆記</span>`
                    }
                    <div class="note-card-actions">
                      <button type="button" class="mini-text-btn" data-action="copy-note-text" data-copy="${escapeHtml(n.quoteText ? `${n.quoteText}\n${n.content}` : n.content)}">📋 複製</button>
                      ${
                        n.editableId
                          ? `<button type="button" class="mini-text-btn" data-action="edit-note" data-note-id="${escapeHtml(n.editableId)}">編輯</button>
                             <button type="button" class="mini-text-btn is-danger" data-action="delete-note" data-note-id="${escapeHtml(n.editableId)}">刪除</button>`
                          : ''
                      }
                    </div>
                  </div>
                </article>
              `,
                )
                .join('')
        }
      </div>
    </section>
  `;
}

export function bindNotesViewEvents({ container, store, viewState, navigate, toast, rerender }) {
  container.querySelector('#notes-search')?.addEventListener('input', (e) => {
    viewState.query = e.target.value;
    rerender();
  });
  container.querySelector('#notes-type-filter')?.addEventListener('change', (e) => {
    viewState.typeFilter = e.target.value;
    rerender();
  });

  container.querySelector('#form-save-note')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    store.saveNote({
      id: fd.get('id') || null,
      editionId: fd.get('editionId') || null,
      sourceType: fd.get('id') ? undefined : 'free',
      title: fd.get('title'),
      quoteText: fd.get('quoteText'),
      content: fd.get('content'),
      tags: fd.get('tags'),
    });
    viewState.showAddForm = false;
    viewState.editingId = null;
    toast('筆記已儲存！');
    rerender();
  });

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'toggle-add-note') {
      viewState.editingId = null;
      viewState.showAddForm = !viewState.showAddForm;
      rerender();
    } else if (action === 'cancel-note-form') {
      viewState.showAddForm = false;
      viewState.editingId = null;
      rerender();
    } else if (action === 'filter-tag') {
      viewState.tagFilter = btn.dataset.tag;
      rerender();
    } else if (action === 'copy-note-text') {
      const txt = btn.dataset.copy || '';
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).then(() => toast('✓ 已複製筆記內容至剪貼簿！')).catch(() => {});
      }
    } else if (action === 'edit-note') {
      viewState.editingId = btn.dataset.noteId;
      viewState.showAddForm = false;
      rerender();
    } else if (action === 'delete-note') {
      store.deleteNote(btn.dataset.noteId);
      toast('已刪除該則筆記');
      rerender();
    } else if (action === 'open-edition') {
      navigate('today', { editionId: btn.dataset.editionId });
    }
  });
}
