import { escapeHtml } from '../config.js';
import {
  renderMasteryDistributionHtml,
  renderMonthlyRecordsHtml,
  renderTopicDistributionHtml,
  renderWeeklyProgressSvg,
} from '../charts.js';

export function renderDashboardView({ store }) {
  const stats = store.computeDashboardStats();

  return `
    <section class="paper-panel page-view-shell">
      <header class="view-header">
        <div>
          <span class="view-kicker">LEARNING DASHBOARD ・ 學習紀錄儀表板</span>
          <h1 class="view-title">學習紀錄 Dashboard</h1>
          <p class="view-subtitle">全面追蹤每日精讀累積、連續天數、單字文法掌握度與跨主題閱讀分布。</p>
        </div>
        <a href="#review" class="primary-btn">立即複習待辦（${stats.dueReviewCount}）→</a>
      </header>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">累積閱讀篇數</span>
          <strong class="kpi-value">${stats.totalRead} <small>/ ${stats.totalEditions} 期</small></strong>
          <span class="kpi-foot">完成率 ${stats.totalEditions ? Math.round((stats.totalRead / stats.totalEditions) * 100) : 0}%</span>
        </div>
        <div class="kpi-card is-accent">
          <span class="kpi-label">連續學習天數</span>
          <strong class="kpi-value">${stats.streakCurrent} <small>天</small></strong>
          <span class="kpi-foot">歷史最長連續 ${stats.streakLongest} 天</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">本月閱讀篇數</span>
          <strong class="kpi-value">${stats.monthRead} <small>篇</small></strong>
          <span class="kpi-foot">本月持續推進中</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">累積單字／文法</span>
          <strong class="kpi-value">${stats.totalVocab} <small>詞</small>・${stats.totalGrammar} <small>文法</small></strong>
          <span class="kpi-foot">已收藏 ${stats.bookmarkedVocab} 詞・${stats.bookmarkedGrammar} 文法</span>
        </div>
        <div class="kpi-card is-coral">
          <span class="kpi-label">今日待複習數</span>
          <strong class="kpi-value">${stats.dueReviewCount} <small>項</small></strong>
          <span class="kpi-foot">不熟悉單字 ${stats.weakVocabCount} 詞</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">累積學習筆記</span>
          <strong class="kpi-value">${stats.totalNotes} <small>則</small></strong>
          <span class="kpi-foot">含文章筆記、反白與詞彙備忘</span>
        </div>
      </div>

      <div class="dashboard-charts-grid">
        <article class="chart-card">
          <h2 class="section-heading">本週學習進度（近 7 日）</h2>
          ${renderWeeklyProgressSvg(stats.weeklyProgress)}
        </article>

        <article class="chart-card">
          <h2 class="section-heading">本月閱讀與複習紀錄</h2>
          ${renderMonthlyRecordsHtml(stats.monthlyRecords)}
        </article>

        <article class="chart-card">
          <h2 class="section-heading">新聞主題分類分布</h2>
          ${renderTopicDistributionHtml(stats.topicDistribution)}
        </article>

        <article class="chart-card">
          <h2 class="section-heading">單字與文法 5 級熟悉度分布</h2>
          ${renderMasteryDistributionHtml(stats.masteryDistribution)}
        </article>
      </div>
    </section>
  `;
}
