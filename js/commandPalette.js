import { escapeHtml } from './config.js';

/**
 * Interactive Command Palette & Global Quick Search (Ctrl/Cmd + K or header button).
 * Lets learners jump instantaneously to any edition, word, grammar, note, or reader action.
 */
export class CommandPalette {
  constructor({ store, navigate, toast, rerender }) {
    this.store = store;
    this.navigate = navigate;
    this.toast = toast;
    this.rerender = rerender;
    this.isOpen = false;
    this.query = '';
    this.activeIdx = 0;
    this.results = [];
    this.backdropEl = null;
  }

  mount() {
    if (this.backdropEl) return;
    const el = document.createElement('div');
    el.id = 'cmd-palette-backdrop';
    el.className = 'cmd-palette-backdrop no-print is-hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '全域快速搜尋與指令面板');
    el.innerHTML = `
      <div class="cmd-palette-modal">
        <div class="cmd-palette-input-row">
          <span class="cmd-search-icon" aria-hidden="true">🔍</span>
          <input type="search" id="cmd-palette-input" class="cmd-palette-input"
            placeholder="快速搜尋期數、單字、文法、筆記或指令（如：專注、翻牌、PDF）…" autocomplete="off" />
          <kbd class="cmd-kbd">ESC</kbd>
        </div>
        <div class="cmd-palette-list" id="cmd-palette-list" role="listbox"></div>
        <div class="cmd-palette-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> 選擇</span>
          <span><kbd>Enter</kbd> 前往</span>
          <span><kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd> 隨時開啟</span>
        </div>
      </div>
    `;
    document.body.appendChild(el);
    this.backdropEl = el;

    el.addEventListener('click', (e) => {
      if (e.target === el) {
        this.close();
        return;
      }
      const item = e.target.closest('[data-cmd-index]');
      if (item) {
        this.execute(Number(item.dataset.cmdIndex));
      }
    });

    const input = el.querySelector('#cmd-palette-input');
    input.addEventListener('input', (e) => {
      this.query = e.target.value;
      this.activeIdx = 0;
      this._renderList();
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.results.length) {
          this.activeIdx = (this.activeIdx + 1) % this.results.length;
          this._renderList();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.results.length) {
          this.activeIdx = (this.activeIdx - 1 + this.results.length) % this.results.length;
          this._renderList();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.execute(this.activeIdx);
      }
    });
  }

  open() {
    this.mount();
    this.isOpen = true;
    this.query = '';
    this.activeIdx = 0;
    this.backdropEl.classList.remove('is-hidden');
    requestAnimationFrame(() => this.backdropEl.classList.add('is-open'));
    const input = this.backdropEl.querySelector('#cmd-palette-input');
    input.value = '';
    this._renderList();
    setTimeout(() => input.focus(), 30);
  }

  close() {
    if (!this.backdropEl || !this.isOpen) return;
    this.isOpen = false;
    this.backdropEl.classList.remove('is-open');
    setTimeout(() => {
      if (!this.isOpen) this.backdropEl.classList.add('is-hidden');
    }, 180);
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  _buildItems() {
    const q = this.query.trim().toLowerCase();
    const items = [];

    // 1. Quick interactive actions
    const actions = [
      {
        group: '快速動作',
        badge: '動作',
        title: '切換繁體中文全文翻譯',
        sub: '一鍵顯示或隱藏今日晨報的逐段繁中翻譯',
        keywords: '翻譯 translation zh 繁中',
        run: () => {
          const cur = this.store.getPreferences().showTranslation;
          this.store.updatePreferences({ showTranslation: !cur });
          this.navigate('today');
          this.toast(cur ? '已隱藏繁中翻譯' : '已展開繁中翻譯');
        },
      },
      {
        group: '快速動作',
        badge: '動作',
        title: '切換漢字假名標註（ふりがな）',
        sub: '即時顯示或隱藏閱讀文章的平假名標音',
        keywords: '假名 furigana 標註 漢字',
        run: () => {
          const cur = this.store.getPreferences().showFurigana;
          this.store.updatePreferences({ showFurigana: !cur });
          this.navigate('today');
          this.toast(cur ? '已隱藏假名標註' : '已顯示假名標註');
        },
      },
      {
        group: '快速動作',
        badge: '動作',
        title: '切換專注閱讀模式',
        sub: '隱藏頂部導覽，專心沉浸於日文精讀紙頁',
        keywords: '專注 focus 閱讀 版面',
        run: () => {
          const cur = this.store.getPreferences().layoutMode;
          this.store.updatePreferences({ layoutMode: cur === 'focus' ? 'spread' : 'focus' });
          this.navigate('today');
        },
      },
      {
        group: '快速動作',
        badge: '複習',
        title: '前往今日複習（8 種 SRS 模式）',
        sub: '開始 3D 翻牌記憶卡、讀音測驗、例句填空或文法選擇題',
        keywords: '複習 review srs 翻牌 測驗',
        run: () => this.navigate('review'),
      },
      {
        group: '快速動作',
        badge: '列印',
        title: '列印 / 匯出 A4 雙頁 PDF',
        sub: '切換至今日晨報並開啟 A4 雙頁排版列印',
        keywords: '列印 print pdf a4 匯出',
        run: () => {
          this.navigate('today');
          setTimeout(() => window.print(), 200);
        },
      },
    ];

    for (const act of actions) {
      if (!q || `${act.title} ${act.sub} ${act.keywords}`.toLowerCase().includes(q)) {
        items.push(act);
      }
    }

    // 2. Archived Editions
    for (const ed of this.store.editions) {
      const hay = `${ed.date} ${ed.issueNumber} ${ed.source?.name || ''} ${ed.category} ${ed.titleJa} ${ed.titleZh}`.toLowerCase();
      if (!q || hay.includes(q)) {
        items.push({
          group: '每日晨報期數',
          badge: `NO.${String(ed.issueNumber || 1).padStart(3, '0')}`,
          title: ed.titleZh || ed.titleJa,
          sub: `${ed.date}・${ed.source?.name || ''}・${ed.titleJa}`,
          run: () => this.navigate('today', { editionId: ed.id }),
        });
      }
    }

    // 3. Vocabulary
    for (const v of this.store.getMergedVocabulary()) {
      const hay = `${v.word} ${v.reading} ${v.meaningZh} ${(v.collocations || []).join(' ')}`.toLowerCase();
      if (q && hay.includes(q)) {
        items.push({
          group: '我的單字',
          badge: v.jlpt || 'N1',
          title: `${v.word}（${v.reading}）`,
          sub: `${v.pos}｜${v.meaningZh}`,
          run: () => this.navigate('vocabulary'),
        });
      }
    }

    // 4. Grammar
    for (const g of this.store.getMergedGrammar()) {
      const hay = `${g.pattern} ${g.meaningZh} ${g.nuance}`.toLowerCase();
      if (q && hay.includes(q)) {
        items.push({
          group: '我的文法',
          badge: '文法',
          title: g.pattern,
          sub: g.meaningZh,
          run: () => this.navigate('grammar'),
        });
      }
    }

    return items.slice(0, 14);
  }

  _renderList() {
    const listEl = this.backdropEl?.querySelector('#cmd-palette-list');
    if (!listEl) return;
    this.results = this._buildItems();

    if (this.results.length === 0) {
      listEl.innerHTML = `<div class="cmd-empty">找不到符合「${escapeHtml(this.query)}」的晨報、單字或動作。</div>`;
      return;
    }

    if (this.activeIdx >= this.results.length) this.activeIdx = 0;

    let lastGroup = '';
    let html = '';
    this.results.forEach((item, idx) => {
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        html += `<div class="cmd-group-label">${escapeHtml(lastGroup)}</div>`;
      }
      html += `
        <button type="button" class="cmd-item ${idx === this.activeIdx ? 'is-selected' : ''}" data-cmd-index="${idx}" role="option" aria-selected="${idx === this.activeIdx}">
          <span class="cmd-item-badge">${escapeHtml(item.badge)}</span>
          <span class="cmd-item-body">
            <strong>${escapeHtml(item.title)}</strong>
            <small>${escapeHtml(item.sub)}</small>
          </span>
          <span class="cmd-item-arrow" aria-hidden="true">↵</span>
        </button>
      `;
    });
    listEl.innerHTML = html;
  }

  execute(index) {
    const target = this.results[index];
    if (!target) return;
    this.close();
    target.run();
  }
}
