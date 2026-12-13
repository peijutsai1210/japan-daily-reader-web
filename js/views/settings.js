import { APP_CONFIG, escapeHtml } from '../config.js';

export function renderSettingsView({ store, tts, syncClient }) {
  const prefs = store.getPreferences();
  const status = store.status;
  const sbConfig = syncClient.getConfig();
  const syncStatus = syncClient.getStatusSummary();
  const jaVoices = tts.getJapaneseVoices();

  return `
    <section class="paper-panel page-view-shell view-enter">
      <header class="view-header">
        <div>
          <span class="view-kicker">SYSTEM SETTINGS ・ 系統與跨裝置雲端設定</span>
          <h1 class="view-title">系統設定</h1>
          <p class="view-subtitle">管理閱讀版面偏好、日文語音朗讀、每日自動化狀態與 Supabase 跨裝置雙向雲端同步。</p>
        </div>
      </header>

      <div class="settings-grid">
        <!-- 1. Supabase 跨裝置雲端同步 -->
        <article class="settings-card is-highlight-card" id="supabase-sync-panel">
          <div class="settings-card-head">
            <h2 class="section-heading">☁️ Supabase 跨裝置雲端同步</h2>
            <span class="sync-badge ${syncStatus.authenticated ? 'is-connected' : ''}">
              ${
                syncStatus.status === 'syncing'
                  ? '同步中…'
                  : syncStatus.authenticated
                    ? `✓ 已登入：${escapeHtml(syncStatus.userEmail)}`
                    : '離線本機模式'
              }
            </span>
          </div>
          <p class="settings-desc">
            綁定您自己的免費 Supabase 專案後，即可在公司電腦、家中電腦與手機開啟同一固定網址，雙向自動同步所有閱讀紀錄、畫重點、單字文法收藏、SRS 間隔與個人筆記。
            <br /><small class="muted-small">安全提醒：前端僅填入公開的 <strong>Project URL</strong> 與 <strong>Publishable / Anon Key</strong>，所有資料受 PostgreSQL RLS 規則（<code>auth.uid() = user_id</code>）嚴格隔離，絕不使用 Secret / Service Role Key。</small>
          </p>

          <form id="form-supabase-config" class="settings-form">
            <label>
              Supabase Project URL
              <input type="url" name="url" value="${escapeHtml(sbConfig.url)}" placeholder="https://xxxxxxxxxxxx.supabase.co" />
            </label>
            <label>
              Supabase Publishable / Anon Key
              <input type="text" name="anonKey" value="${escapeHtml(sbConfig.anonKey)}" placeholder="eyJhbGciOi... 或 sb_publishable_..." />
            </label>
            <div class="form-actions">
              <button type="submit" class="secondary-btn">儲存連線設定</button>
              <a class="mini-pill-btn" href="https://supabase.com/dashboard/projects" target="_blank" rel="noopener noreferrer">開啟 Supabase Dashboard ↗</a>
              <a class="mini-pill-btn" href="${APP_CONFIG.repoUrl}/blob/main/supabase/schema.sql" target="_blank" rel="noopener noreferrer">檢視 schema.sql ↗</a>
            </div>
          </form>

          <hr class="settings-divider" />

          ${
            syncStatus.authenticated
              ? `
              <div class="auth-logged-in-box">
                <p>目前同步帳號：<strong>${escapeHtml(syncStatus.userEmail)}</strong></p>
                <p class="muted-small">最後同步時間：${syncStatus.lastSyncedAt ? new Date(syncStatus.lastSyncedAt).toLocaleString('zh-TW') : '尚未同步'}</p>
                ${syncStatus.error ? `<p class="error-inline">同步錯誤：${escapeHtml(syncStatus.error)}</p>` : ''}
                <label class="checkbox-label">
                  <input type="checkbox" id="pref-auto-sync" ${prefs.autoSync ? 'checked' : ''} />
                  <span>資料變更後自動雙向同步至雲端</span>
                </label>
                <div class="form-actions">
                  <button type="button" class="primary-btn" data-action="sync-now" id="btn-sync-now">🔄 立即雙向同步</button>
                  <button type="button" class="secondary-btn" data-action="supabase-signout">登出帳號</button>
                </div>
              </div>
              `
              : `
              <form id="form-supabase-auth" class="settings-form">
                <h3>登入或註冊跨裝置同步帳號</h3>
                <div class="form-grid">
                  <label>Email 信箱<input type="email" name="email" required placeholder="you@example.com" /></label>
                  <label>密碼（至少 6 碼）<input type="password" name="password" required minlength="6" placeholder="••••••••" /></label>
                </div>
                <div class="form-actions">
                  <button type="submit" class="primary-btn" data-auth-mode="signin">登入並同步</button>
                  <button type="button" class="secondary-btn" data-action="supabase-signup">註冊新帳號</button>
                </div>
              </form>
              `
          }
        </article>

        <!-- 2. 閱讀與語音朗讀偏好 -->
        <article class="settings-card">
          <h2 class="section-heading">📖 閱讀與日文朗讀偏好</h2>
          <div class="settings-form">
            <label>
              預設閱讀版面（桌面版）
              <select id="pref-layout-mode" class="filter-select">
                <option value="spread" ${prefs.layoutMode === 'spread' ? 'selected' : ''}>雙頁雜誌展開（推薦）</option>
                <option value="single" ${prefs.layoutMode === 'single' ? 'selected' : ''}>單頁上下閱讀</option>
                <option value="focus" ${prefs.layoutMode === 'focus' ? 'selected' : ''}>專注閱讀模式</option>
              </select>
            </label>

            <label>
              預設閱讀字體大小
              <select id="pref-font-size" class="filter-select">
                <option value="sm" ${prefs.fontSize === 'sm' ? 'selected' : ''}>小（14px）</option>
                <option value="md" ${prefs.fontSize === 'md' ? 'selected' : ''}>標準（16px）</option>
                <option value="lg" ${prefs.fontSize === 'lg' ? 'selected' : ''}>大（18px）</option>
                <option value="xl" ${prefs.fontSize === 'xl' ? 'selected' : ''}>特大（21px）</option>
              </select>
            </label>

            <label class="checkbox-label">
              <input type="checkbox" id="pref-furigana" ${prefs.showFurigana ? 'checked' : ''} />
              <span>預設顯示漢字假名標註（ふりがな）</span>
            </label>

            <label class="checkbox-label">
              <input type="checkbox" id="pref-title-zh" ${prefs.showTitleZh ? 'checked' : ''} />
              <span>預設顯示繁體中文副標題</span>
            </label>

            <label class="checkbox-label">
              <input type="checkbox" id="pref-translation" ${prefs.showTranslation ? 'checked' : ''} />
              <span>預設展開繁中全文翻譯（建議關閉以訓練純日文直讀）</span>
            </label>

            <label>
              預設日文朗讀語速（目前 ${prefs.ttsRate}x）
              <select id="pref-tts-rate" class="filter-select">
                ${[0.7, 0.85, 1.0, 1.15, 1.3]
                  .map((r) => `<option value="${r}" ${Number(prefs.ttsRate) === r ? 'selected' : ''}>${r}x</option>`)
                  .join('')}
              </select>
            </label>

            <label>
              日文語音引擎選擇
              <select id="pref-tts-voice" class="filter-select">
                <option value="">系統自動選擇最佳日文語音</option>
                ${jaVoices
                  .map(
                    (v) =>
                      `<option value="${escapeHtml(v.name)}" ${prefs.ttsVoice === v.name ? 'selected' : ''}>${escapeHtml(v.name)} (${escapeHtml(v.lang)})</option>`,
                  )
                  .join('')}
              </select>
            </label>

            <div class="form-actions">
              <button type="button" class="secondary-btn" data-action="test-tts">🔊 試聽日文發音</button>
            </div>
          </div>
        </article>

        <!-- 3. 每日自動化晨報狀態 -->
        <article class="settings-card">
          <h2 class="section-heading">🤖 每日自動化生成狀態（GitHub Actions）</h2>
          ${
            status
              ? `
              <dl class="status-dl">
                <div><dt>系統狀態</dt><dd><strong class="${status.status === 'ok' ? 'text-teal' : 'text-coral'}">${status.status === 'ok' ? '● 正常運作' : '▲ 最近一次排程失敗（已保留既有資料）'}</strong></dd></div>
                <div><dt>自動排程</dt><dd>${escapeHtml(status.schedule || '每日台灣時間 07:30（UTC 23:30）')}</dd></div>
                <div><dt>最後執行時間</dt><dd>${escapeHtml(status.lastRunAt || '—')}</dd></div>
                <div><dt>最後成功時間</dt><dd>${escapeHtml(status.lastSuccessAt || '—')}</dd></div>
                <div><dt>最新晨報日期</dt><dd>${escapeHtml(status.latestEditionDate || '—')}（${escapeHtml(status.latestSource || '—')}）</dd></div>
                <div><dt>累計典藏期數</dt><dd>${status.totalEditions || store.editions.length} 期（永久累積不覆蓋）</dd></div>
                ${status.lastError ? `<div><dt>錯誤紀錄</dt><dd class="error-inline">${escapeHtml(status.lastError)}</dd></div>` : ''}
              </dl>
              <div class="form-actions">
                <a class="mini-pill-btn" href="${APP_CONFIG.repoUrl}/actions/workflows/daily-news.yml" target="_blank" rel="noopener noreferrer">手動重跑排程 ↗</a>
                <a class="mini-pill-btn" href="${APP_CONFIG.repoUrl}/settings/secrets/actions" target="_blank" rel="noopener noreferrer">設定 GEMINI_API_KEY ↗</a>
              </div>
              `
              : `<p class="muted-note">尚未讀取到 <code>data/status.json</code>。</p>`
          }
        </article>

        <!-- 4. 本機備份與還原 -->
        <article class="settings-card">
          <h2 class="section-heading">💾 學習資料匯出與還原</h2>
          <p class="settings-desc">您隨時可將所有個人筆記、收藏與 SRS 複習紀錄匯出為本機 JSON 備份，或從既有備份檔合併還原。</p>
          <div class="form-actions">
            <button type="button" class="secondary-btn" data-action="export-backup">⬇ 匯出 JSON 備份</button>
            <label class="secondary-btn file-upload-btn">
              ⬆ 匯入並合併備份
              <input type="file" id="import-backup-input" accept="application/json" hidden />
            </label>
            <button type="button" class="icon-btn is-danger" data-action="reset-local">重置本機學習紀錄</button>
          </div>
        </article>
      </div>
    </section>
  `;
}

export function bindSettingsViewEvents({ container, store, tts, syncClient, toast, rerender }) {
  container.querySelector('#pref-layout-mode')?.addEventListener('change', (e) => {
    store.updatePreferences({ layoutMode: e.target.value });
    toast('已更新預設版面設定');
  });
  container.querySelector('#pref-font-size')?.addEventListener('change', (e) => {
    store.updatePreferences({ fontSize: e.target.value });
    toast('已更新預設字體大小');
  });
  container.querySelector('#pref-furigana')?.addEventListener('change', (e) => {
    store.updatePreferences({ showFurigana: e.target.checked });
  });
  container.querySelector('#pref-title-zh')?.addEventListener('change', (e) => {
    store.updatePreferences({ showTitleZh: e.target.checked });
  });
  container.querySelector('#pref-translation')?.addEventListener('change', (e) => {
    store.updatePreferences({ showTranslation: e.target.checked });
  });
  container.querySelector('#pref-tts-rate')?.addEventListener('change', (e) => {
    const rate = Number(e.target.value) || 1.0;
    tts.setRate(rate);
    store.updatePreferences({ ttsRate: rate });
  });
  container.querySelector('#pref-tts-voice')?.addEventListener('change', (e) => {
    tts.setVoiceName(e.target.value);
    store.updatePreferences({ ttsVoice: e.target.value });
  });
  container.querySelector('#pref-auto-sync')?.addEventListener('change', (e) => {
    store.updatePreferences({ autoSync: e.target.checked });
  });

  // Save Supabase config
  container.querySelector('#form-supabase-config')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      syncClient.saveConfig({ url: fd.get('url'), anonKey: fd.get('anonKey') });
      toast('Supabase 連線設定已儲存！');
      rerender();
    } catch (err) {
      toast(err.message, 'warn');
    }
  });

  // Supabase sign in
  container.querySelector('#form-supabase-auth')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await syncClient.signIn(String(fd.get('email')), String(fd.get('password')));
      toast('登入成功，正在執行首次雙向雲端同步...');
      await syncClient.syncNow(store);
      toast('跨裝置雲端同步完成！');
      rerender();
    } catch (err) {
      toast(err.message, 'warn');
    }
  });

  // Import backup JSON
  container.querySelector('#import-backup-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      store.importBackupJson(text);
      toast('備份匯入並合併成功！');
      rerender();
    } catch (err) {
      toast(`匯入失敗：${err.message}`, 'warn');
    }
  });

  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'test-tts') {
      try {
        tts.speak('おはようございます。今日も日本の最新ニュースを精読しましょう。');
      } catch (err) {
        toast(err.message, 'warn');
      }
    } else if (action === 'supabase-signup') {
      const form = container.querySelector('#form-supabase-auth');
      if (!form) return;
      const fd = new FormData(form);
      const email = String(fd.get('email') || '').trim();
      const password = String(fd.get('password') || '');
      if (!email || password.length < 6) {
        toast('請先填寫正確 Email 與至少 6 碼密碼', 'warn');
        return;
      }
      try {
        const res = await syncClient.signUp(email, password);
        if (res.needsEmailConfirm) {
          toast('註冊成功！請至信箱點擊驗證連結後再行登入。');
        } else {
          await syncClient.syncNow(store);
          toast('註冊並完成首次雙向雲端同步！');
        }
        rerender();
      } catch (err) {
        toast(err.message, 'warn');
      }
    } else if (action === 'sync-now') {
      try {
        await syncClient.syncNow(store);
        toast('雙向雲端同步成功！');
        rerender();
      } catch (err) {
        toast(`同步失敗：${err.message}`, 'warn');
        rerender();
      }
    } else if (action === 'supabase-signout') {
      await syncClient.signOut();
      toast('已登出雲端同步帳號（本機資料仍安全保留）');
      rerender();
    } else if (action === 'export-backup') {
      const json = store.exportBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `japan-daily-reader-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('已下載學習資料備份檔！');
    } else if (action === 'reset-local') {
      if (window.confirm('確定要重置本機的所有閱讀紀錄、筆記與複習進度嗎？（已同步至雲端的資料不會自動刪除）')) {
        store.resetLocalState();
        toast('已重置本機學習紀錄');
        rerender();
      }
    }
  });
}
