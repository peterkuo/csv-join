# csv-join 專案規則

此為獨立的 GitHub Pages 純靜態 Web App「CSV 雙表合併（CSV Table Join & VLOOKUP）」。先讀相鄰的 `../webapp-kit/AGENTS.md` 及其共用章節，再讀本專案 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md` 與 `docs/RIGHTS.md`。

## 專案定位與分類
- **類型**：通用型工具（非硬地區限定，無 `data-region` 標記）。
- **目前階段**：`v001 · Beta`（`version.js` 維持嚴格三位數 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta · by TaiOne`）。
- **Beta 語系策略**：完整提供繁體中文（`zh-TW`）與英文（`en`）原生介面；其餘 16 語系保留共用範本文字並對新工具字串安全回退英文（轉正前補齊全 18 語）。`tools/directory-names.json` 已填齊全 18 語系簡短在地名稱。

## 核心設計決策與例外
- **純記憶體零上傳隱私**：使用者匯入或貼上的 CSV/TSV 表格資料僅存於分頁記憶體，絕不寫入 `localStorage`、不夾帶於 URL 或統計、不上傳伺服器。`localStorage` 僅記錄語言與合併選項偏好。
- **分享歸類（R053）**：屬於個人資料處理工具，複製工具連結按鈕（`#btnShareTool`）收於「？」說明頁頂端，絕不包含任何表格內容。
- **Excel 零亂碼**：匯出 CSV 採 RFC 4180 引號規則 + `\uFEFF` UTF-8 BOM + `\r\n` 換行；讀檔自動支援 UTF-8 BOM / UTF-16 LE / UTF-16 BE / Big5 等常見編碼回退。
- **全站意見與許願箱**：於「？」說明頁底部保留 `#feedback`，指向 `https://peterkuo.github.io/webApps/feedback/?app=csv-join&v=v001&lang=...`，並於 `tools/verify.mjs` 精確放行該前綴。
- **離線單檔與快取**：`join-core.js` 列入 `index.html` `<!-- web:head -->` 與 `sw.js` 預快取清單，確保離線版與單檔 `offline.html` 完整可用。

## 常用指令（於 `csv-join` 根目錄執行）
- `node tools/prepare-preview.mjs`：確認預覽版號並重建 `offline.html`
- `node --test tools/verify.mjs`：執行規範與核心合併引擎測試
- `node tools/preview.mjs`：啟動本機預覽（預設 `http://127.0.0.1:4173/`）
- `node ../webapp-kit/tools/stability-lint.mjs csv-join`：靜態穩定度檢查
- `node ../webapp-kit/tools/stability-smoke.mjs csv-join`：無頭瀏覽器 5 關混沌煙霧測試（自動經 `concurrency-gate`）

## 本專案發布原則
- 首發階段遵守 GH 單線解耦原則：完成驗收、乾淨本機 `git commit`、登記 Local `catalog.mjs` 並釋放鎖，由常駐窗口「GH 發布員」統一建倉、推送、啟用 Pages 與投遞 `directory-queue`。
