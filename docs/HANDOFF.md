# csv-join 接手紀錄

## 目前狀態（2026-12-26）

- **版本**：`v001 · Beta`（`version.js` 為嚴格三位數 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta · by TaiOne`）。
- **交付狀態**：**已完成本機交付與驗收，待 GH 發布員統一建倉發布**。
- **嚴守 GH 單線解耦**：本對話未執行 `gh repo create`、`git push`、啟用 Pages 或投遞 `directory-queue`，待常駐窗口「GH 發布員」接手單線排隊發布。
- **專案分類**：通用型工具（無 `data-region` 硬地區標記）。

## 施工前查核與適用條件

- 查核日期：2026-12-26。已讀 `C:\projects\webApp\AGENTS.md`、`webapp-kit/AGENTS.md`、`START.md`、`publishing.md`、`languages.md` 與 `docs/TASTE.md`。
- 裝置定位：全裝置響應式（電腦雙欄並排編輯最佳，手機單欄流暢操作、主要控件達觸控高度且表格容器獨立水平捲動）。
- 分享二分（R053）：純個人資料處理工具，複製工具連結按鈕（`#btnShareTool`）收進「？」說明頁頂端，主頁零分享干擾且不夾帶任何表格資料。
- 許願箱入口：「？」說明頁底部保留 `#feedback`，指向 `https://peterkuo.github.io/webApps/feedback/?app=csv-join&v=v001&lang=...`，並於 `tools/verify.mjs` 精確放行該前綴。
- Beta 語系範圍：`en` 與 `zh-TW` 完整原生介面；其餘 16 語系保留範本通用字串並以英文安全回退工具新字串。轉正移除 `Beta` 前須補齊全 18 語介面並通過 5 角色黑盒假人驗貨（Persona QA）。
- 公開清單 18 語名稱：`tools/directory-names.json` 已填齊全部 18 語簡短在地名稱並通過 `validateDirectoryNames`。

## 檔案分工、資料保存、版本與快取機制

- `join-core.js`：純邏輯 CSV/TSV 解析、編碼解碼（UTF-8 BOM / UTF-16 LE / UTF-16 BE / Big5 等）、自動分隔符偵測、Hash Join（Left / Inner / Right / Diff、SQL 全匹配 vs VLOOKUP 首筆、大小寫與空白正規化、空白鍵不誤配）、RFC 4180 + UTF-8 BOM CSV 輸出、TSV 複製序列化與中英範例資料。
- `index.html` / `style.css` / `app.js`：實體工具美學雙表工作台、Venn 示意 SVG 切換鈕、統計 KPI 帶與比例條、重複鍵／空白鍵提示膠囊、欄位勾選器、即時搜尋、200 列分頁預覽、拖放匯入、全部清空＋一鍵復原、`offline.html` 離線單檔完整內嵌。
- `sw.js`：獨立 `browser` / `manual` 快取並已納入 `./join-core.js` 與全部靜態資源。
- `site.js`：`canApplyUpdate()` 檢查 `!hasUserData()`，確保安裝版不會在載入表格時重載清空資料；GoatCounter 僅限正式站 `/csv-join/`。
- `localStorage`：僅儲存 `csv-join.language` 與 `csv-join.prefs`（含 `try/catch` 與損毀 JSON 容錯）；表格內容嚴格只留分頁記憶體。
- `icons/app-180.png`、`app-192.png`、`app-512.png`：由 `tools/icons.mjs` 產生之原創雙表交集圖示（取代範本加號圖示）。

## 本機預覽、測試、建置與發布指令

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
node ../webapp-kit/tools/stability-lint.mjs csv-join
node ../webapp-kit/tools/stability-smoke.mjs csv-join
```

## GitHub 目標規格（待 GH 發布員執行）

- 儲存庫：`peterkuo/csv-join`（Public，分支 `main`，Pages 來源 `main` 根目錄）
- 正式網址：`https://peterkuo.github.io/csv-join/`
- 英文 About：`Merge and compare two CSV or TSV tables locally in your browser — no VLOOKUP formulas, zero uploads, Excel-ready UTF-8 BOM export.`
- 公開清單：`webApps` 同步收錄時標記低調 `Beta` 標籤，不加 `data-region`。

## 驗收結果與待辦

- `node tools/prepare-preview.mjs`：PASS（`Preview v001`，`offline.html` 已同步重建）。
- `node --test tools/verify.mjs`：PASS（23/23 全數通過，0 fail、0 skip，含 18 語系 `tools/directory-names.json`、離線單檔、`#feedback` 白名單、SW 預快取、GoatCounter 隔離、歷史封存檢核與 `CsvJoinCore` 核心單元測試）。
- `node ../webapp-kit/tools/stability-lint.mjs csv-join`：PASS（`0 error(s), 0 warn(s)`）。
- `node ../webapp-kit/tools/stability-smoke.mjs csv-join`：PASS（`5/5 gates`：clean-load、corrupt-storage、3 viewports overflow、offline-mode、rapid-clicks，經 `concurrency-gate` 執行）。
- 無頭瀏覽器 E2E 補充驗證（經 `concurrency-gate`）：PASS（9/9 通過，0 console/page errors；驗證範例載入、大小寫與空白切換、Left/Inner/Right/Diff＋子篩選、狀態欄、搜尋篩選、全部清空＋Undo、`#feedback` 與 `#btnShareTool`、繁中／`ar` RTL／`de` 零溢位、手機 `390x844` 22 個可見控件 Hit-Test 與觸控尺寸、以及 `file://` 實開 `offline.html` 運作正常），並已完成桌面與手機視覺截圖檢視與微調。
- 實機待測項目：iPhone / iPad Safari 主畫面安裝與安全區頂部間距、Android Chrome 檔案選擇與下載、Windows Excel 實際雙擊開啟匯出之 UTF-8 BOM CSV。
- 下一步：由 GH 發布員單線建倉推送並啟用 Pages → 投遞 `directory-queue` 同步公開清單；後續轉正前補齊全 18 語工具字串並執行 Persona QA。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T16:44:21.703Z
- **GitHub 儲存庫**：https://github.com/peterkuo/csv-join（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/csv-join/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs csv-join --sync --queue` 投遞至 `webApps` 待合批收錄。
