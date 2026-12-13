import {
  renderMasteryDistributionHtml,
  renderMonthlyRecordsHtml,
  renderTopicDistributionHtml,
  renderWeeklyProgressSvg,
} from '../charts.js';

export function renderDashboardView({ store }) {
  const stats = store.computeDashboardStats();
  const completionPct = stats.totalEditions ? Math.round((stats.totalRead / stats.totalEditions) * 100) : 0;

  return `
    <section class="paper-panel page-view-shell view-enter">
      <header class="view-header">
        <div>
          <span class="view-kicker">LEARNING DASHBOARD ・ 學習紀錄儀表板</span>
          <h1 class="view-title">學習紀錄 Dashboard</h1>
          <p class="view-subtitle">全面追蹤每日精讀累積、連續天數、單字文法掌握度與跨主題閱讀分布。</p>
        </div>
        <a href="#review" class="primary-btn">立即複習待辦（${stats.dueReviewCount}）→</a>
      </header>

      <div class="kpi-grid">
        <div class="kpi-card reveal-item">
          <span class="kpi-label">累積閱讀篇數</span>
          <strong class="kpi-value"><span data-count-to="${stats.totalRead}">${stats.totalRead}</span> <small>/ ${stats.totalEditions} 期</small></strong>
          <span class="kpi-foot">完成率 ${completionPct}%</span>
        </div>
        <div class="kpi-card is-accent reveal-item">
          <span class="kpi-label">連續學習天數</span>
          <strong class="kpi-value"><span data-count-to="${stats.streakCurrent}">${stats.streakCurrent}</span> <small>天</small></strong>
          <span class="kpi-foot">歷史最長連續 ${stats.streakLongest} 天</span>
        </div>
        <div class="kpi-card reveal-item">
          <span class="kpi-label">本月閱讀篇數</span>
          <strong class="kpi-value"><span data-count-to="${stats.monthRead}">${stats.monthRead}</span> <small>篇</small></strong>
          <span class="kpi-foot">本月持續推進中</span>
        </div>
        <div class="kpi-card reveal-item">
          <span class="kpi-label">累積單字／文法</span>
          <strong class="kpi-value"><span data-count-to="${stats.totalVocab}">${stats.totalVocab}</span> <small>詞</small>・<span data-count-to="${stats.totalGrammar}">${stats.totalGrammar}</span> <small>文法</small></strong>
          <span class="kpi-foot">已收藏 ${stats.bookmarkedVocab} 詞・${stats.bookmarkedGrammar} 文法</span>
        </div>
        <div class="kpi-card is-coral reveal-item">
          <span class="kpi-label">今日待複習數</span>
          <strong class="kpi-value"><span data-count-to="${stats.dueReviewCount}">${stats.dueReviewCount}</span> <small>項</small></strong>
          <span class="kpi-foot">不熟悉單字 ${stats.weakVocabCount} 詞</span>
        </div>
        <div class="kpi-card reveal-item">
          <span class="kpi-label">累積學習筆記</span>
          <strong class="kpi-value"><span data-count-to="${stats.totalNotes}">${stats.totalNotes}</span> <small>則</small></strong>
          <span class="kpi-foot">含文章筆記、反白與詞彙備忘</span>
        </div>
      </div>

      <div class="dashboard-charts-grid">
        <article class="chart-card reveal-item">
          <h2 class="section-heading">本週學習進度（近 7 日）</h2>
          ${renderWeeklyProgressSvg(stats.weeklyProgress)}
        </article>

        <article class="chart-card reveal-item">
          <h2 class="section-heading">本月閱讀與複習紀錄</h2>
          ${renderMonthlyRecordsHtml(stats.monthlyRecords)}
        </article>

        <article class="chart-card reveal-item">
          <h2 class="section-heading">新聞主題分類分布</h2>
          ${renderTopicDistributionHtml(stats.topicDistribution)}
        </article>

        <article class="chart-card reveal-item">
          <h2 class="section-heading">單字與文法 5 級熟悉度分布</h2>
          ${renderMasteryDistributionHtml(stats.masteryDistribution)}
        </article>
      </div>
    </section>
  `;
}

export function bindDashboardViewEvents({ container }) {
  const weeklyReadout = container.querySelector('[data-chart-readout="weekly"]');
  container.querySelectorAll('.svg-bar-group').forEach((g) => {
    const show = () => {
      if (weeklyReadout) weeklyReadout.textContent = g.dataset.tip || '';
    };
    g.addEventListener('mouseenter', show);
    g.addEventListener('focus', show);
  });

  const monthlyReadout = container.querySelector('[data-chart-readout="monthly"]');
  container.querySelectorAll('.month-heat-cell').forEach((cell) => {
    const show = () => {
      if (monthlyReadout) monthlyReadout.textContent = cell.dataset.heatTip || '';
    };
    cell.addEventListener('mouseenter', show);
    cell.addEventListener('click', show);
    cell.addEventListener('focus', show);
  });
}
