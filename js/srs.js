import { getTodayTaipeiDate } from './config.js';

export const SRS_INTERVALS = [1, 3, 7, 14, 30, 60];

export const SRS_RATINGS = [
  { key: 'again', grade: 1, label: '完全忘記', sub: '重設間隔', hotkey: '1', tone: 'danger' },
  { key: 'hard', grade: 2, label: '有點困難', sub: '縮短間隔', hotkey: '2', tone: 'warn' },
  { key: 'good', grade: 3, label: '想起來了', sub: '推進階梯', hotkey: '3', tone: 'primary' },
  { key: 'easy', grade: 4, label: '非常輕鬆', sub: '加速跳階', hotkey: '4', tone: 'success' },
];

export function addDaysToDate(dateStr, days) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Number(days || 0));
  return dt.toISOString().slice(0, 10);
}

export function createInitialSrs(todayStr = getTodayTaipeiDate()) {
  return {
    step: 0,
    intervalDays: SRS_INTERVALS[0],
    dueDate: todayStr,
    reviewCount: 0,
    lapseCount: 0,
    lastReviewedAt: null,
  };
}

/**
 * Calculates the next SRS state and mastery level using the [1, 3, 7, 14, 30, 60]-day ladder
 * and 4-grade rating ('again' | 'hard' | 'good' | 'easy').
 */
export function reviewSrsItem(currentSrs, currentMastery = 1, rating = 'good', todayStr = getTodayTaipeiDate()) {
  const base = currentSrs ? { ...createInitialSrs(todayStr), ...currentSrs } : createInitialSrs(todayStr);
  const maxStep = SRS_INTERVALS.length - 1;
  const curStep = Math.max(0, Math.min(maxStep, Number(base.step) || 0));
  const curMastery = Math.max(1, Math.min(5, Number(currentMastery) || 1));

  let nextStep = curStep;
  let nextInterval = SRS_INTERVALS[0];
  let nextMastery = curMastery;
  let nextLapse = Number(base.lapseCount) || 0;

  if (rating === 'again') {
    nextStep = 0;
    nextInterval = SRS_INTERVALS[0]; // 1 day
    nextLapse += 1;
    nextMastery = Math.max(1, curMastery - 1);
  } else if (rating === 'hard') {
    nextStep = curStep === 0 ? 0 : Math.max(0, curStep - 1);
    nextInterval = SRS_INTERVALS[nextStep];
    nextMastery = curMastery > 3 ? 3 : Math.max(1, curMastery);
  } else if (rating === 'good') {
    if (base.reviewCount === 0) {
      // First successful review starts at 1 day -> next good goes to 3 days -> 7 -> 14 -> 30 -> 60
      nextStep = curStep === 0 ? 1 : Math.min(maxStep, curStep + 1);
    } else {
      nextStep = Math.min(maxStep, curStep + 1);
    }
    nextInterval = SRS_INTERVALS[nextStep];
    const stepTargetMastery = Math.min(5, Math.max(2, nextStep + 1));
    nextMastery = Math.min(5, Math.max(curMastery, Math.min(curMastery + 1, stepTargetMastery)));
  } else if (rating === 'easy') {
    nextStep = Math.min(maxStep, curStep + 2);
    nextInterval = SRS_INTERVALS[nextStep];
    nextMastery = Math.min(5, Math.max(curMastery + 1, Math.min(5, nextStep + 1)));
  } else {
    throw new Error(`Invalid SRS rating: ${rating}`);
  }

  return {
    srs: {
      step: nextStep,
      intervalDays: nextInterval,
      dueDate: addDaysToDate(todayStr, nextInterval),
      reviewCount: (Number(base.reviewCount) || 0) + 1,
      lapseCount: nextLapse,
      lastReviewedAt: new Date().toISOString(),
    },
    masteryLevel: nextMastery,
  };
}

export function previewIntervals(currentSrs, todayStr = getTodayTaipeiDate()) {
  const result = {};
  for (const r of SRS_RATINGS) {
    result[r.key] = reviewSrsItem(currentSrs, 2, r.key, todayStr).srs.intervalDays;
  }
  return result;
}

export function isItemDue(srs, todayStr = getTodayTaipeiDate()) {
  if (!srs || !srs.dueDate) return true;
  return String(srs.dueDate) <= String(todayStr);
}

export function daysUntilDue(srs, todayStr = getTodayTaipeiDate()) {
  if (!srs || !srs.dueDate) return 0;
  const [y1, m1, d1] = todayStr.split('-').map(Number);
  const [y2, m2, d2] = String(srs.dueDate).split('-').map(Number);
  const ms = Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1);
  return Math.round(ms / (24 * 3600 * 1000));
}
