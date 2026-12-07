export const APP_CONFIG = {
  name: '日本視角・每日新聞日文精讀系統',
  shortName: 'Japan Daily Reader',
  version: '1.0.0',
  repoUrl: 'https://github.com/peijutsai1210/japan-daily-reader-web',
  storageKey: 'jdr_user_state_v1',
  supabaseConfigKey: 'jdr_supabase_config_v1',
  supabaseSessionKey: 'jdr_supabase_session_v1',
  editionsUrl: './data/editions.json',
  statusUrl: './data/status.json',
};

// 若希望所有裝置免手動輸入 Supabase URL / Anon Key，可於建立專案後填入這兩個「公開」欄位
// （注意：只填 Publishable / Anon Key，絕不可將 Service Role Secret Key 放入前端！）
export const DEFAULT_SUPABASE_CONFIG = {
  url: 'https://blepsajslqzdpwrmniwu.supabase.co',
  anonKey: 'sb_publishable_oI-E9bzn8IZe_1xrj9YIzg_ph1JVnmq',
};

export const MASTERY_LEVELS = [
  { level: 1, label: 'Lv.1 生疏', short: '生疏', color: '#D96B52' },
  { level: 2, label: 'Lv.2 有印象', short: '有印象', color: '#E69F5C' },
  { level: 3, label: 'Lv.3 需提示', short: '需提示', color: '#C9B15E' },
  { level: 4, label: 'Lv.4 熟悉', short: '熟悉', color: '#4E8C99' },
  { level: 5, label: 'Lv.5 精通', short: '精通', color: '#075361' },
];

export const HIGHLIGHT_COLORS = [
  { id: 'coral', label: '珊瑚橘', bg: 'rgba(231, 121, 89, 0.28)', border: '#E77959' },
  { id: 'mist', label: '霧藍', bg: 'rgba(132, 168, 180, 0.34)', border: '#5A8594' },
  { id: 'amber', label: '暖杏黃', bg: 'rgba(241, 206, 121, 0.42)', border: '#C99A3B' },
];

export const VOCAB_BADGE_COLORS = {
  teal: { bg: 'rgba(7, 83, 97, 0.12)', text: '#075361', border: '#075361' },
  coral: { bg: 'rgba(231, 121, 89, 0.16)', text: '#B84B2C', border: '#E77959' },
  indigo: { bg: 'rgba(67, 97, 138, 0.14)', text: '#2D4870', border: '#43618A' },
  amber: { bg: 'rgba(212, 146, 51, 0.16)', text: '#915C11', border: '#D49233' },
  sage: { bg: 'rgba(74, 124, 102, 0.15)', text: '#2C5C47', border: '#4A7C66' },
};

export function getTodayTaipeiDate(now = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
