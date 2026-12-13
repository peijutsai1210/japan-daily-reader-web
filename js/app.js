import { APP_CONFIG, escapeHtml } from './config.js';
import { ReaderStore } from './store.js';
import { JapaneseTTS } from './tts.js';
import { SupabaseSyncClient } from './sync.js';
import { CommandPalette } from './commandPalette.js';
import {
  animateCountUps,
  bindScrollProgressUI,
  initScrollReveals,
  updateNavIndicator,
} from './motion.js';
import { renderReaderView, bindReaderViewEvents } from './views/reader.js';
import { renderArchiveView, bindArchiveViewEvents } from './views/archive.js';
import { renderVocabularyView, bindVocabularyViewEvents } from './views/vocabulary.js';
import { renderGrammarView, bindGrammarViewEvents } from './views/grammar.js';
import { renderNotesView, bindNotesViewEvents } from './views/notes.js';
import { renderReviewView, bindReviewViewEvents } from './views/reviewView.js';
import { renderDashboardView, bindDashboardViewEvents } from './views/dashboard.js';
import { renderSettingsView, bindSettingsViewEvents } from './views/settings.js';

const NAV_ITEMS = [
  { route: 'today', label: '今日晨報', short: '晨報' },
  { route: 'archive', label: '歷史晨報', short: '歷史' },
  { route: 'vocabulary', label: '我的單字', short: '單字' },
  { route: 'grammar', label: '我的文法', short: '文法' },
  { route: 'notes', label: '我的筆記', short: '筆記' },
  { route: 'review', label: '今日複習', short: '複習' },
  { route: 'dashboard', label: '學習紀錄', short: '紀錄' },
  { route: 'settings', label: '系統設定', short: '設定' },
];

class JapanDailyReaderApp {
  constructor() {
    this.store = new ReaderStore();
    this.tts = new JapaneseTTS();
    this.syncClient = new SupabaseSyncClient();
    this.commandPalette = null;
    this.currentRoute = 'today';
    this.currentEditionId = null;
    this.mobileMenuOpen = false;
    this.viewStates = {
      archive: { mode: 'timeline', query: '', category: 'all', statusFilter: 'all' },
      vocabulary: { query: '', masteryFilter: 'all', quickFilter: 'all', onlyBookmarked: false, showAddForm: false },
      grammar: { query: '', masteryFilter: 'all', quickFilter: 'all', onlyBookmarked: false, showAddForm: false },
      notes: { query: '', typeFilter: 'all', tagFilter: 'all', showAddForm: false, editingId: null },
      review: { onlyDue: false, session: null },
    };
    this._syncDebounce = null;
    this._toastTimer = null;
  }

  async init() {
    this.commandPalette = new CommandPalette({
      store: this.store,
      navigate: (r, opts) => this.navigate(r, opts),
      toast: (msg, tone) => this.toast(msg, tone),
      rerender: () => this.render(),
    });

    this._bindGlobalListeners();
    this._parseHash();
    this._renderChrome();
    bindScrollProgressUI();

    // Load live editions.json & status.json (with cache-busting query so daily updates show immediately)
    try {
      const bust = `?v=${Date.now()}`;
      const [edRes, stRes] = await Promise.all([
        fetch(`${APP_CONFIG.editionsUrl}${bust}`),
        fetch(`${APP_CONFIG.statusUrl}${bust}`).catch(() => null),
      ]);
      if (!edRes.ok) throw new Error(`無法載入晨報資料 (HTTP ${edRes.status})`);
      const edJson = await edRes.json();
      const stJson = stRes && stRes.ok ? await stRes.json() : null;
      this.store.setEditionsAndStatus(edJson.editions || [], stJson);
    } catch (err) {
      console.error(err);
      this.toast(`載入晨報資料失敗：${err.message}`, 'warn');
    }

    // Apply stored TTS preferences
    const prefs = this.store.getPreferences();
    this.tts.setRate(prefs.ttsRate);
    this.tts.setVoiceName(prefs.ttsVoice);

    // Subscribe to store updates for debounced auto-sync when signed in
    this.store.subscribe((changeType) => {
      if (changeType === 'sync' || changeType === 'editions') return;
      this._updateNavBadges();
      const summary = this.syncClient.getStatusSummary();
      if (summary.authenticated && this.store.getPreferences().autoSync) {
        clearTimeout(this._syncDebounce);
        this._syncDebounce = setTimeout(() => {
          this.syncClient.syncNow(this.store).catch(() => {});
        }, 2500);
      }
    });

    this.syncClient.subscribe(() => this._updateSyncIndicator());
    this.tts.subscribe(() => {
      if (this.currentRoute === 'today') {
        const isPlaying = this.tts.state === 'playing';
        const playBtn = document.querySelector('#btn-tts-play');
        if (playBtn) {
          playBtn.classList.toggle('is-playing', isPlaying);
          const eq = isPlaying ? '<span class="tts-eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>' : '';
          playBtn.innerHTML =
            isPlaying
              ? `${eq}⏸ 暫停朗讀`
              : this.tts.state === 'paused'
                ? '▶ 繼續朗讀'
                : '🔊 朗讀全文';
        }
        const dockTts = document.querySelector('#floating-dock [data-action="tts-play-article"]');
        dockTts?.classList.toggle('is-on', isPlaying);
        if (this.tts.state === 'idle') {
          document.querySelectorAll('.article-paragraph.is-speaking').forEach((el) => el.classList.remove('is-speaking'));
        }
      }
    });

    // Trigger initial silent sync if already signed in
    if (this.syncClient.getStatusSummary().authenticated && prefs.autoSync) {
      this.syncClient
        .syncNow(this.store)
        .then(() => this.render())
        .catch(() => {});
    }

    this.render();
  }

  _bindGlobalListeners() {
    window.addEventListener('hashchange', () => {
      this._parseHash();
      this.mobileMenuOpen = false;
      this.render();
    });

    window.addEventListener('resize', () => {
      updateNavIndicator(document.querySelector('#primary-nav'));
    });

    // Global shortcuts: Ctrl/Cmd+K Command Palette & Review Flashcard / SRS hotkeys
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.commandPalette?.toggle();
        return;
      }
      if (e.key === 'Escape' && this.commandPalette?.isOpen) {
        e.preventDefault();
        this.commandPalette.close();
        return;
      }

      if (this.currentRoute !== 'review' || this.commandPalette?.isOpen) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const session = this.viewStates.review.session;
      if (!session || session.index >= session.queue.length) return;

      if (e.code === 'Space') {
        e.preventDefault();
        session.revealed = !session.revealed;
        this.render();
      } else if (session.revealed && ['1', '2', '3', '4'].includes(e.key)) {
        const ratingMap = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' };
        const btn = document.querySelector(`[data-action="rate-srs"][data-rating="${ratingMap[e.key]}"]`);
        btn?.click();
      }
    });
  }

  _parseHash() {
    const raw = (window.location.hash || '#today').replace(/^#/, '');
    const [routePart, queryPart] = raw.split('?');
    const validRoutes = new Set(NAV_ITEMS.map((i) => i.route));
    this.currentRoute = validRoutes.has(routePart) ? routePart : 'today';
    const params = new URLSearchParams(queryPart || '');
    this.currentEditionId = params.get('edition') || null;
  }

  navigate(route, { editionId = null } = {}) {
    const nextHash = editionId ? `#${route}?edition=${encodeURIComponent(editionId)}` : `#${route}`;
    if (window.location.hash === nextHash) {
      this.currentRoute = route;
      this.currentEditionId = editionId;
      this.render();
    } else {
      window.location.hash = nextHash;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  toast(message, tone = 'info') {
    const el = document.querySelector('#app-toast');
    if (!el) return;
    el.textContent = message;
    el.className = `app-toast is-visible tone-${tone}`;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      el.classList.remove('is-visible');
    }, 3200);
  }

  _renderChrome() {
    const header = document.querySelector('#app-header');
    if (!header) return;
    header.innerHTML = `
      <div class="header-inner">
        <a href="#today" class="brand-lockup" aria-label="日本視角每日新聞日文精讀系統 首頁">
          <span class="brand-seal" aria-hidden="true">日</span>
          <span class="brand-titles">
            <strong class="brand-main">日本視角・每日新聞精讀</strong>
            <small class="brand-sub">JAPAN DAILY READER ・ N1 &amp; BUSINESS</small>
          </span>
        </a>

        <nav class="primary-nav" id="primary-nav" aria-label="主導覽列">
          <span class="nav-sliding-pill" aria-hidden="true"></span>
          ${NAV_ITEMS.map(
            (item) => `
            <a href="#${item.route}" class="nav-link" data-route="${item.route}" id="nav-${item.route}">
              <span>${item.label}</span>
              ${item.route === 'review' ? `<span class="nav-due-badge is-hidden" id="nav-due-badge">0</span>` : ''}
            </a>
          `,
          ).join('')}
        </nav>

        <div class="header-right">
          <button type="button" class="cmd-trigger-btn" id="btn-open-cmd" title="全域快速搜尋與指令面板 (Ctrl/Cmd+K)" aria-label="開啟全域快速搜尋">
            <span aria-hidden="true">🔍</span>
            <span class="cmd-trigger-text">快速搜尋</span>
            <kbd>⌘K</kbd>
          </button>
          <a href="#settings" class="sync-header-pill" id="header-sync-pill" title="查看跨裝置同步狀態">
            <span class="sync-dot"></span>
            <span class="sync-label">本機模式</span>
          </a>
          <button type="button" class="mobile-menu-btn" id="btn-mobile-menu" aria-label="展開選單" aria-expanded="false">
            ☰
          </button>
        </div>
      </div>
      <div class="reading-progress-bar no-print" id="reading-progress-bar" aria-hidden="true">
        <div class="reading-progress-fill" id="reading-progress-fill"></div>
      </div>
    `;

    header.querySelector('#btn-open-cmd')?.addEventListener('click', () => {
      this.commandPalette?.open();
    });

    header.querySelector('#btn-mobile-menu')?.addEventListener('click', () => {
      this.mobileMenuOpen = !this.mobileMenuOpen;
      const nav = header.querySelector('#primary-nav');
      nav?.classList.toggle('is-open', this.mobileMenuOpen);
      header.querySelector('#btn-mobile-menu')?.setAttribute('aria-expanded', String(this.mobileMenuOpen));
    });
  }

  _updateNavBadges() {
    const stats = this.store.computeDashboardStats();
    const badge = document.querySelector('#nav-due-badge');
    if (badge) {
      badge.textContent = String(stats.dueReviewCount);
      badge.classList.toggle('is-hidden', stats.dueReviewCount <= 0);
    }
    document.querySelectorAll('.nav-link').forEach((a) => {
      a.classList.toggle('is-active', a.dataset.route === this.currentRoute);
    });
    const nav = document.querySelector('#primary-nav');
    nav?.classList.toggle('is-open', this.mobileMenuOpen);
  }

  _updateSyncIndicator() {
    const pill = document.querySelector('#header-sync-pill');
    if (!pill) return;
    const summary = this.syncClient.getStatusSummary();
    pill.className = `sync-header-pill ${summary.authenticated ? 'is-synced' : ''} ${summary.status === 'syncing' ? 'is-syncing' : ''} ${summary.status === 'error' ? 'is-error' : ''}`;
    const label = pill.querySelector('.sync-label');
    if (label) {
      if (summary.status === 'syncing') label.textContent = '同步中…';
      else if (summary.status === 'error') label.textContent = '同步異常';
      else if (summary.authenticated) label.textContent = '已同步';
      else label.textContent = '本機模式';
    }
  }

  render() {
    const main = document.querySelector('#app-main');
    if (!main) return;

    // Preserve focused search/input caret across live-filter rerenders
    const active = document.activeElement;
    let focusSnapshot = null;
    if (active && main.contains(active) && active.id && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      focusSnapshot = {
        id: active.id,
        start: typeof active.selectionStart === 'number' ? active.selectionStart : null,
        end: typeof active.selectionEnd === 'number' ? active.selectionEnd : null,
      };
    }

    // Toggle focus mode class on body
    const isFocus = this.currentRoute === 'today' && this.store.getPreferences().layoutMode === 'focus';
    document.body.classList.toggle('mode-focus', isFocus);

    this._updateNavBadges();
    this._updateSyncIndicator();

    // Clone clean container to avoid duplicate listeners on rerender
    const fresh = main.cloneNode(false);
    main.parentNode.replaceChild(fresh, main);

    const rerender = () => this.render();
    const navigate = (r, opts) => this.navigate(r, opts);
    const toast = (msg, tone) => this.toast(msg, tone);

    if (this.currentRoute === 'today') {
      fresh.innerHTML = renderReaderView({
        store: this.store,
        editionId: this.currentEditionId,
        tts: this.tts,
      });
      bindReaderViewEvents({
        container: fresh,
        store: this.store,
        tts: this.tts,
        syncClient: this.syncClient,
        navigate,
        toast,
        rerender,
      });
    } else if (this.currentRoute === 'archive') {
      fresh.innerHTML = renderArchiveView({
        store: this.store,
        viewState: this.viewStates.archive,
      });
      bindArchiveViewEvents({
        container: fresh,
        viewState: this.viewStates.archive,
        navigate,
        rerender,
      });
    } else if (this.currentRoute === 'vocabulary') {
      fresh.innerHTML = renderVocabularyView({
        store: this.store,
        viewState: this.viewStates.vocabulary,
      });
      bindVocabularyViewEvents({
        container: fresh,
        store: this.store,
        tts: this.tts,
        viewState: this.viewStates.vocabulary,
        navigate,
        toast,
        rerender,
      });
    } else if (this.currentRoute === 'grammar') {
      fresh.innerHTML = renderGrammarView({
        store: this.store,
        viewState: this.viewStates.grammar,
      });
      bindGrammarViewEvents({
        container: fresh,
        store: this.store,
        tts: this.tts,
        viewState: this.viewStates.grammar,
        navigate,
        toast,
        rerender,
      });
    } else if (this.currentRoute === 'notes') {
      fresh.innerHTML = renderNotesView({
        store: this.store,
        viewState: this.viewStates.notes,
      });
      bindNotesViewEvents({
        container: fresh,
        store: this.store,
        viewState: this.viewStates.notes,
        navigate,
        toast,
        rerender,
      });
    } else if (this.currentRoute === 'review') {
      fresh.innerHTML = renderReviewView({
        store: this.store,
        viewState: this.viewStates.review,
      });
      bindReviewViewEvents({
        container: fresh,
        store: this.store,
        tts: this.tts,
        viewState: this.viewStates.review,
        toast,
        rerender,
      });
    } else if (this.currentRoute === 'dashboard') {
      fresh.innerHTML = renderDashboardView({ store: this.store });
      bindDashboardViewEvents({ container: fresh });
    } else if (this.currentRoute === 'settings') {
      fresh.innerHTML = renderSettingsView({
        store: this.store,
        tts: this.tts,
        syncClient: this.syncClient,
      });
      bindSettingsViewEvents({
        container: fresh,
        store: this.store,
        tts: this.tts,
        syncClient: this.syncClient,
        toast,
        rerender,
      });
    }

    // Determine whether this is a route/edition transition vs. an in-place interaction rerender
    const routeKey = `${this.currentRoute}:${this.currentEditionId || 'latest'}`;
    const isRouteTransition = routeKey !== this._lastRouteKey;
    this._lastRouteKey = routeKey;

    if (isRouteTransition) {
      animateCountUps(fresh);
      initScrollReveals(fresh);
    } else {
      // Avoid flickering page shell or hiding cards during in-place live search / bookmark toggles
      fresh.querySelectorAll('.view-enter').forEach((el) => el.classList.remove('view-enter'));
      fresh.querySelectorAll('.reveal-item').forEach((el) => el.classList.add('is-revealed'));
      // Still animate accuracy ring count-up when review session completes
      if (fresh.querySelector('.accuracy-ring-wrap')) {
        animateCountUps(fresh);
      }
    }

    // Restore focused input & caret seamlessly after live search rerender
    if (focusSnapshot) {
      const restored = fresh.querySelector(`#${CSS.escape(focusSnapshot.id)}`);
      if (restored) {
        restored.focus({ preventScroll: true });
        if (focusSnapshot.start !== null && typeof restored.setSelectionRange === 'function') {
          try {
            restored.setSelectionRange(focusSnapshot.start, focusSnapshot.end ?? focusSnapshot.start);
          } catch {
            // Some input types (e.g., search in older engines) may not support setSelectionRange
          }
        }
      }
    }

    requestAnimationFrame(() => {
      updateNavIndicator(document.querySelector('#primary-nav'));
      window.dispatchEvent(new Event('scroll'));
    });
  }
}

const app = new JapanDailyReaderApp();
window.__JDR_APP__ = app;
document.addEventListener('DOMContentLoaded', () => app.init());
