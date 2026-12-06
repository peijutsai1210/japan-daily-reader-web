# 日本視角・每日新聞日文精讀系統（Japan Daily Reader）

以**日系精緻教材與日文雜誌風格**打造的每日真實日本新聞 JLPT N1・商務日文精讀系統。全站採用原生 **HTML / CSS / JavaScript（零框架、零建置步驟）**，支援桌面雙頁展開、單頁／專注閱讀、手機連續閱讀、**A4 雙頁列印 PDF**、GitHub Actions 每日全自動更新與 Supabase 跨裝置雙向雲端同步。

## 主要功能亮點

- **日系雜誌雙頁視覺**：霧藍桌面背景（`#84A8B4`）、米白色淡方格紙（`#FAFAF6`）、深青藍標題與單字卡左側色條（`#075361`）、珊瑚橘重點與文法卡外框（`#E77959`）。
- **每日晨報兩頁架構**：
  - **第 1 頁（新聞精讀）**：原始日文標題＋可隱藏繁中標題、原文導言摘錄（依法合理引用）、明確標示為編寫內容的 500～1000 字 N1／商務精讀文章、預設隱藏繁中翻譯一鍵顯示、漢字假名標註開關、5 個重點單字彩色點擊查詞、反白文章畫重點與加入筆記、日文語音朗讀與語速調節、新聞三重點、明確標示「以下是整理者的分析，不是新聞內容。」並區分事實與推測的影響分析、今日單字第 1 個、本篇閱讀筆記。
  - **第 2 頁（單字與文法）**：今日單字第 2～5 個與今日重點文法（語感、接續、本文例句、AI 編寫延伸例句、相似文法比較、常見錯誤、收藏與自動儲存筆記）。
- **8 大完整頁面**：今日晨報、歷史晨報（月曆＋時間軸永久典藏）、我的單字（跨篇去重合併例句、5 級熟悉度、手動新增）、我的文法、我的筆記（集中搜尋、標籤、時間戳記、返回原始新聞）、今日複習（1/3/7/14/30/60 天動態 SRS＋4 級評分＋8 種複習模式）、學習紀錄 Dashboard、系統設定。
- **全自動每日更新**：GitHub Actions 每日台灣時間 `07:30`（`UTC 23:30`，含週末假日）抓取過去 24 小時日本本土主流媒體新聞（NHK、日經、讀賣、朝日、每日、產經、共同通信、時事通信），透過 GitHub Secret `GEMINI_API_KEY` 產出晨報並永久累積至 `data/editions.json`；失敗時完整保留既有資料並記錄於 `data/status.json`，絕不捏造假新聞。
- **跨裝置雙向雲端同步**：完整 PostgreSQL Schema + Auth + RLS（[`supabase/schema.sql`](./supabase/schema.sql)），支援公司電腦、家中電腦與手機同步所有筆記、收藏與 SRS 複習進度。

## 上線 3 步驟設定

1. **開啟 GitHub Pages**：前往 Repository `Settings → Pages`，將 Source 設為 **GitHub Actions**，推送後即可於 `https://peijutsai1210.github.io/japan-daily-reader-web/` 存取固定網址。
2. **設定 `GEMINI_API_KEY` Secret**：前往 Repository `Settings → Secrets and variables → Actions`，新增 Repository secret `GEMINI_API_KEY`（填入您的 Google Gemini API Key，絕不暴露於前端）。
3. **設定 Supabase 跨裝置同步**：
   - 於 [Supabase Dashboard](https://supabase.com/dashboard/projects) 建立免費專案。
   - 在 SQL Editor 執行 [`supabase/schema.sql`](./supabase/schema.sql)。
   - 開啟網站「系統設定」頁，填入專案的 `Project URL` 與公開 `Publishable / Anon Key`，登入帳號即可自動跨裝置雙向同步（若欲讓所有裝置預設帶入，也可將這兩個公開值填入 `js/config.js` 的 `DEFAULT_SUPABASE_CONFIG`）。

## 本機開發與測試

```bash
# 驗證 data/editions.json 結構與字數
npm run validate

# 執行全部單元測試（SRS、去重合併、Supabase 同步、資料驗證）
npm test

# 啟動本機預覽伺服器
npm run serve
```
