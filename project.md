# 專案現況與接手事項

更新日期：2026-12-15（Asia/Taipei）
專案：`/Volumes/Code/_Adison/map-rectangle`
目前 manifest.json／package.json 版本：`1.8.1`。

## 交接結論

v1.4.0：普通點擊隱藏矩形已修正（1.3.1），拖曳旋轉已實作（四角外側把手，Shift 吸附 15°），
兩者皆在真實 Google Maps 驗收通過（細節見 `TESTING.md`）。目前沒有已知未修復缺陷。
不要將模擬環境測試通過寫成真實 Google Maps 驗收通過。

## 使用者要求與工作限制

- 回覆使用繁體中文，開頭先提供使用者要求的英文改寫。
- 使用者已明確要求忽略 CodeGraph；Git 已於 2026-11-17 依使用者要求建立，僅在使用者要求時 commit。
- 使用者日常 Edge（Default 設定檔）已以「載入解壓縮」安裝本資料夾；改程式後需在 edge://extensions 重新載入。
- 使用者在意 token 用量：只讀必要檔案或片段，避免反覆整份讀取與大量工具輸出。
- 寫程式前先閱讀相關檔案；規格若涉及範圍、失敗行為、資料量或冪等性不明，先釐清。
- 修改後測試實際行為。動態程式檔最多 300 行，靜態檔最多 350 行。
- 使用者明確表示不信任前一位代理的驗證結果；每次修改後必須自己重跑 `npm test`、瀏覽器回歸與真實 Maps 驗收，並據實回報。

## 專案用途與現有能力

Microsoft Edge Manifest V3 擴充功能，於 Google Maps 頁面內放置常駐面板。
以中心、長寬與方位角計算 WGS84 矩形四角，提供複製、KML／GeoJSON 匯出與單筆本機儲存。

- 座標留空時使用所在 Maps 分頁網址中心；指定座標時先導航，再恢復面板並產生結果。
- SVG 覆蓋層顯示矩形與 A–D 四角；使用網址中心、縮放及畫布範圍估算投影。
- 按「轉動矩形」（v1.8.1 前名「移動矩形」）後可拖曳框內，改變中心；長寬與方位角保持不變。
- 移動模式下拖曳四角外側把手可旋轉（只改方位角，Shift 吸附 15°，Escape 取消）。
- 無外部執行期依賴、無建置步驟。Node.js 20 以上可執行 `npm test`。
- 權限只有 activeTab、scripting、storage；不要為方便測試擴大權限。
- 儲存鍵為 rectangleV1，保存輸入與 UTC 時間；不保存歷史清單，角點由輸入重算。

## 已完成的修正

### 複製中心座標（v1.8.0）

結果區 `#center` 列，格式同角點；「全部複製」與匯出不含中心（未改變既有格式）。

### 衛星圖支援（v1.7.0）

衛星網址用 `…,3458m`（畫布高度地面公尺，Google 以 6371010 m 球體計）取代 `z`。`cameraFromUrl(raw, height)` 需畫布高度才得到 zoom；
背景程序無 DOM，只檢查 `.error`，導航以 `tab.height` 估算。`navigationUrl` 以 `!3m…!1e3` 判斷保留衛星圖。

### Option／Alt＋拖曳直接移動（v1.6.0）

不需移動模式；`down()` 以 `altKey`＋`insideShape()` 幾何命中判定，在 window 捕獲階段攔下按壓後呼叫 `startDrag()`。
使用者曾提議「長按進入拖移」，因地圖已先收到按下事件、放開會被當點擊、大矩形易誤抓而改採此方案。

### 貼上「緯度, 經度」自動拆欄（v1.5.0）

`src/coord-paste.js` 解析成對座標；`src/popup.js` 於緯度／經度欄 `paste` 事件攔截並填入兩欄。
欄位為 `type=number`，瀏覽器會把含逗號的字串清成空值，所以必須在 paste 事件處理，不能在 input 事件處理。

### Escape 取消拖曳

原先焦點留在面板 iframe，地圖文件收不到 Escape，放開滑鼠仍會提交移動。
`src/overlay-content.js` 已將覆蓋層 host 設為可程式聚焦，開始拖曳時呼叫 `host.focus({ preventScroll: true })`。
瀏覽器回歸確認：先從面板操作、再拖曳並按 Escape，不修改圖形、座標或儲存。

### 拖曳重畫失敗時的一致性

`src/popup.js` 的拖曳提交現在先等待 `drawMap(next.input, true)` 成功，再更新表單、模型與儲存。
重畫請求失敗會回覆錯誤，不回報移動成功。
`src/overlay-content.js` 保存移動前模型；失敗時還原並重畫，繪圖仍失敗則隱藏並提示。
保留既有儲存失敗語意：當次圖形與座標可更新，但舊儲存記錄保留，面板明確顯示未儲存。

### 面板版本號

`popup.html` 的標題上方有 `#app-version`。
`src/popup.js` 初始化時使用 `chrome.runtime.getManifest().version` 顯示版本，不寫死數字。
無擴充功能 API 時顯示「版本無法讀取」。這不是獨立的背景程序版本握手檢查。

### 普通點擊不再隱藏矩形（v1.3.1，已在真實 Maps 驗收）

`src/overlay-content.js` 的 `down()` 對地圖 pointerdown 只記錄 `press`（指標 id 與座標）；
新增 `pan()` 監聽 window 捕獲階段 `pointermove`，位移達 `PAN_THRESHOLD`（5 px）才設 `pointerHeld` 並隱藏。
`up()` 處理 `pointerup`／`pointercancel`／`blur`，一律清除 `press`；平移結束後仍保留 700 ms 封鎖；滾輪縮放自 v1.6.1 起為 300 ms（使用者選擇，接受可能短暫跳動）。
矩形本身的拖曳走 `host` 分支，不經過平移判斷；滾輪暫時隱藏不變。
`tests/browser/drag-regression.js` 增至 23 項，含單擊、抖動、平移、`pointercancel`、滾輪與「點擊後立即拖曳」。

### 拖曳旋轉（v1.4.0，已在真實 Maps 驗收）

使用者拍板的規格：矩形角外側加把手，Shift 吸附 15°。
`src/overlay-content.js`：`drawHandles()` 在移動模式沿中心→角方向外推 26 px 畫四個圓形把手；
`down()` 以 `handleAt()` 幾何命中判定（封閉 Shadow DOM 的 `composedPath` 在 window 端看不到內部元素）；
`drag.kind` 為 `move` 或 `rotate`，`movePointer`／`finishDrag` 共用；`targetBearing()` 計算目標方位角並處理吸附。
提交沿用 `rectangle:drag-end`，改帶 `bearing`；`background.js` 一併轉送；`popup.js` 以 `commit(..., 'rotate')` 套用。

## 擴充功能載入版本問題

使用者曾在按「移動矩形」後看到「地圖操作沒有回應，請重新開啟面板。」
曾透過真正 Edge extension service worker 的 `chrome.runtime.getManifest()` 讀到執行中版本為 1.2.0，
但磁碟 manifest 已是 1.3.0。
[INFERRED] 舊背景程序不支援新面板的拖曳訊息，是當次無回應的原因。
該次重載驗證因瀏覽器已關閉而未完成；之後另開正確專案的測試視窗，使用者回報功能可用。

另外曾存在另一份專案：
`/Users/adison/Documents/Codex/2026-11-16/referenced-chatgpt-conversation-this-is-an/outputs/map-rectangle`
它與目前工作目錄不是同一資料夾，部分程式不同。不要把修正只寫在錯誤副本。

最近建立的可見 Edge 測試環境：

- Playwright CLI session：`map-rectangle-visible`。
- 獨立設定檔：`output/playwright/edge-profile`。
- 啟動設定檔：`/tmp/map-rectangle-edge-visible.json`，載入目前工作目錄的擴充功能。
- 是獨立測試設定檔，不是使用者平常的 Edge，也不是 InPrivate。
- [UNVERIFIED] 接手時視窗是否仍開啟需重新確認，不要假設 session 存在。

修改後應重新載入擴充功能並重新整理 Maps，再開啟面板，避免新舊面板與背景程序混用。

## 測試狀態與限制

- 最近一次 `npm test`：47 項通過（v1.7.0）；瀏覽器回歸 34 項。
- 核心測試包含 320 組拖曳位移回算及緯度上限。
- `tests/browser/drag-regression.js`：29 項 Edge 回歸檢查通過（含旋轉 6 項）；將點擊修正撤回時對應案例會失敗。
- `tests/browser/real-maps-check.js`、`real-rotate-check.js`：真實 Google Maps 檢查腳本，需真人先掛載面板。
- 已確認把 Escape／重畫修正撤回到測試載入內容時，對應回歸案例會失敗。
- 瀏覽器案例使用真實 DOM、iframe、封閉 Shadow DOM 與指標／鍵盤事件，但模擬地圖畫布、Chrome 訊息與儲存。
- 真實 Google Maps 驗收（v1.3.1）：單擊、平移、滾輪、移動模式點擊後立即拖曳、Escape 皆通過，見 `TESTING.md`。
- 真實頁面自動化的限制：Playwright CDP 鍵盤無法觸發 `_execute_action`，面板需真人按 Option+Shift+M 或點圖示；
  `osascript` 無輔助使用權限；cmux-cua 尚未完成初始設定。點擊須避開 POI；拖曳起點須避開面板覆蓋區。
- 改 `background.js` 後只重啟 Edge 不會更新 service worker 腳本（曾以 1.4.0 版號跑舊轉送程式）；
  需 `chrome.runtime.reload()` 或 `edge://extensions` 重新載入，之後再請真人重新掛載面板。
- [UNVERIFIED] 覆蓋層與 Google Maps 內部投影的逐像素對齊未驗證，不能宣稱測量級精度。

執行方式與歷史紀錄見 `TESTING.md`。瀏覽器回歸需本機伺服器、Edge 與 Playwright CLI，
詳細命令已寫在該文件，不需重新建立一套測試工具。

## 建議接手順序

1. 目前沒有待辦缺陷；新需求由使用者提出。
2. 任何修改後重跑 `npm test`、瀏覽器回歸，並在真實 Google Maps 驗收（需真人掛載面板；改背景程序需重載擴充功能）。
3. 更新 README、TESTING.md、此文件與版本號。

## 相關檔案

- `src/overlay-content.js`：地圖覆蓋層、指標事件、暫時隱藏、拖曳與取消。
- `src/popup.js`：面板狀態、移動模式切換、提交、儲存與版本顯示。
- `src/background.js`：來源驗證、拖曳訊息轉送與腳本注入。
- `src/projection.js`：畫面投影與拖曳中心位移換算。
- `src/panel-host.js`、`src/panel-controls.js`：面板 iframe、收合與關閉。
- `tests/projection.test.js`、`tests/panel.test.js`：投影與背景程序測試。
- `tests/browser/drag-regression.js`：瀏覽器拖曳回歸。
