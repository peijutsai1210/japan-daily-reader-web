import { escapeHtml, MASTERY_LEVELS } from './config.js';

/**
 * Renders crisp, accessible inline SVG charts styled in our Japanese editorial palette:
 * Deep Teal (#075361), Coral Orange (#E77959), Misty Blue (#84A8B4), Cream Paper (#FAFAF6).
 */
export function renderWeeklyProgressSvg(weeklyProgress = []) {
  const maxVal = Math.max(4, ...weeklyProgress.map((d) => d.readCount + d.reviewCount));
  const width = 460;
  const height = 180;
  const padL = 24;
  const padR = 16;
  const padT = 22;
  const padB = 40;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const step = chartW / Math.max(1, weeklyProgress.length);
  const barW = Math.min(34, step * 0.56);

  const bars = weeklyProgress
    .map((d, i) => {
      const total = d.readCount + d.reviewCount;
      const x = padL + i * step + (step - barW) / 2;
      const hTotal = (total / maxVal) * chartH;
      const hRead = total > 0 ? (d.readCount / total) * hTotal : 0;
      const hRev = hTotal - hRead;
      const yRev = padT + chartH - hTotal;
      const yRead = yRev + hRev;

      return `
        <g>
          <rect x="${x}" y="${padT}" width="${barW}" height="${chartH}" rx="4" fill="rgba(7,83,97,0.06)"/>
          ${hRev > 0 ? `<rect x="${x}" y="${yRev}" width="${barW}" height="${hRev}" rx="3" fill="#E77959"/>` : ''}
          ${hRead > 0 ? `<rect x="${x}" y="${yRead}" width="${barW}" height="${hRead}" rx="3" fill="#075361"/>` : ''}
          ${total > 0 ? `<text x="${x + barW / 2}" y="${Math.max(12, yRev - 5)}" text-anchor="middle" font-size="11" font-weight="600" fill="#075361">${total}</text>` : ''}
          <text x="${x + barW / 2}" y="${height - 20}" text-anchor="middle" font-size="11" fill="#333333" font-weight="500">${escapeHtml(d.label)}</text>
          <text x="${x + barW / 2}" y="${height - 5}" text-anchor="middle" font-size="10" fill="#5B6B73">(${escapeHtml(d.weekday)})</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" class="dashboard-svg" role="img" aria-label="本週學習進度長條圖">
      <line x1="${padL}" y1="${padT + chartH}" x2="${width - padR}" y2="${padT + chartH}" stroke="rgba(7,83,97,0.22)" stroke-width="1"/>
      ${bars}
    </svg>
    <div class="chart-legend">
      <span><i class="legend-dot" style="background:#075361"></i>精讀晨報</span>
      <span><i class="legend-dot" style="background:#E77959"></i>SRS 複習題數</span>
    </div>
  `;
}

export function renderMonthlyRecordsHtml(monthlyRecords = []) {
  const cells = monthlyRecords
    .map((r) => {
      let levelClass = 'heat-0';
      if (r.totalActivity >= 8) levelClass = 'heat-3';
      else if (r.totalActivity >= 3) levelClass = 'heat-2';
      else if (r.totalActivity >= 1 || r.active) levelClass = 'heat-1';
      return `
        <div class="month-heat-cell ${levelClass}" title="${escapeHtml(r.date)}｜閱讀 ${r.readCount} 篇・複習 ${r.reviewCount} 次">
          <span>${r.day}</span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="month-heat-grid">${cells}</div>
    <div class="chart-legend">
      <span><i class="legend-dot heat-0"></i>無紀錄</span>
      <span><i class="legend-dot heat-1"></i>輕度學習</span>
      <span><i class="legend-dot heat-2"></i>穩健精讀</span>
      <span><i class="legend-dot heat-3"></i>深度衝刺</span>
    </div>
  `;
}

export function renderTopicDistributionHtml(topicDistribution = []) {
  if (!topicDistribution.length) {
    return '<p class="muted-note">尚無主題分類資料。</p>';
  }
  const maxTotal = Math.max(1, ...topicDistribution.map((t) => t.total));
  const palette = ['#075361', '#E77959', '#4A7C66', '#43618A', '#C99A3B'];
  return `
    <div class="topic-bars">
      ${topicDistribution
        .map((t, idx) => {
          const pct = Math.round((t.total / maxTotal) * 100);
          const color = palette[idx % palette.length];
          return `
            <div class="topic-bar-row">
              <div class="topic-bar-head">
                <span class="topic-name">${escapeHtml(t.category)}</span>
                <span class="topic-meta">已讀 ${t.read} / 共 ${t.total} 篇</span>
              </div>
              <div class="topic-track">
                <div class="topic-fill" style="width:${pct}%;background:${color}"></div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderMasteryDistributionHtml(masteryDistribution = []) {
  const total = Math.max(1, masteryDistribution.reduce((sum, m) => sum + m.count, 0));
  return `
    <div class="mastery-bars">
      ${masteryDistribution
        .map((m) => {
          const info = MASTERY_LEVELS.find((l) => l.level === m.level) || MASTERY_LEVELS[0];
          const pct = Math.round((m.count / total) * 100);
          return `
            <div class="topic-bar-row">
              <div class="topic-bar-head">
                <span class="topic-name">${escapeHtml(info.label)}</span>
                <span class="topic-meta">${m.count} 項（${pct}%）</span>
              </div>
              <div class="topic-track">
                <div class="topic-fill" style="width:${pct}%;background:${info.color}"></div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}
