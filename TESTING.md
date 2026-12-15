# 測試紀錄與驗收

日期：2026-11-16（Asia/Taipei）

## v1.6.0 Option／Alt 拖曳驗證（2026-12-15）

- `src/overlay-content.js`：平常模式下，`pointerdown` 帶 `altKey` 且落在矩形內（射線法 `insideShape`）時，
  於 window 捕獲階段 `preventDefault`＋`stopImmediatePropagation` 後開始移動拖曳；拖曳中暫時開啟多邊形命中，
  結束後恢復點擊穿透。共用 `startDrag()`，與移動模式同一條提交路徑。面板加一行操作提示。
- `npm test`：45 項通過。
- `tests/browser/drag-regression.js`：29 → 34 項全部通過。新增：Option 拖曳移動且長寬方位不變、地圖畫布收不到該次
  pointerdown、拖曳後矩形恢復點擊穿透、矩形外 Option 按壓照常平移、矩形外按壓會到達地圖且不拖曳。
- 反向確認：停用 Option 分支後，「Option drag in default mode moves the rectangle」失敗。
- [UNVERIFIED] 真實 Google Maps 是否另有更早註冊的 window 捕獲監聽器搶先處理，需真人掛載面板後實測。

## v1.5.0 貼上座標對拆驗證（2026-12-15）

- 新增 `src/coord-paste.js`（`parseCoordinatePair`）；`popup.js` 在緯度／經度欄 `paste` 時拆開填入兩欄。
- `npm test`：45 項通過（新增 `tests/coord-paste.test.js` 3 項：完整精度、多種分隔符、拒絕單值／雜訊／超範圍）。
- Edge 真實貼上（Playwright、系統剪貼簿 + Meta+V、`type=number` 欄位）：貼到緯度欄或經度欄皆填入
  `25.07536039885344`／`121.55774337171107`；單一數字照常貼入；`hello, world` 不填入任何值。
- `tests/browser/drag-regression.js`：29 項全部通過。
- [UNVERIFIED] 未在真實 Google Maps 上的擴充功能面板內手動貼上；面板 iframe 與上述測試頁為同一份 popup.html／popup.js。

## v1.4.0 拖曳旋轉驗證

- 新增：移動模式下四角外側各一個旋轉把手（`src/overlay-content.js`），拖曳只改方位角，Shift 吸附 15°，
  Escape 取消；`background.js` 轉送 `bearing`，`popup.js` 依 `center` 或 `bearing` 套用。
- `npm test`：42 項通過（新增背景程序轉送 center／bearing 測試）。
- Edge 瀏覽器：`tests/browser/drag-regression.js` 由 23 項增至 29 項，全部通過。新增案例：
  移動模式四個把手、拖曳把手 90° 後方位角 90 且中心長寬不變、Shift 拖 40° 吸附至 135、
  Escape 取消旋轉不變更、零旋轉不儲存、結束移動後把手消失。
- 真實 Google Maps（外海 25.30, 121.90，執行中版本 1.4.0，面板由真人掛載）：`tests/browser/real-rotate-check.js`
  - 一般模式無把手；進入移動模式後四個把手出現，按鈕文字「結束移動（拖曳框內移動、角把手旋轉）」。
  - 拖曳最左側把手 60°：`elementFromPoint` 命中覆蓋層，預覽 `rotate(60 …)`，放開後方位角欄位 60，
    來源文字「矩形已旋轉至方位角 60°，中心 25.3, 121.9 不變」，四角文字改變、長寬不變（截圖 real-rot-2）。
  - 按住 Shift 再拖 40°：方位角 105（吸附 15° 倍數）。
  - Escape：預覽 `rotate(30 …)` 後取消，方位角與四角不變。結束移動後把手消失。
  - 移動拖曳在 1.4.0 真實頁面仍正常（「矩形已移至」）。
- 重要發現：改 `background.js` 後只重啟瀏覽器不夠。Edge 以舊 service worker 腳本啟動（版本號已是 1.4.0，
  但轉送時仍丟掉 `bearing`），需在 service worker 執行 `chrome.runtime.reload()` 或在 `edge://extensions`
  手動重新載入；重載後 `activeTab` 失效，需再次真人掛載面板。
- 旋轉提交後面板會把留空的經緯度欄位填入目前中心（與移動相同），`#source` 說明中心不變。
- [UNVERIFIED] 旋轉預覽是螢幕平面旋轉，放開後依大地測量重算；高緯度或大尺寸時兩者的視覺差異未量測。

## v1.3.1 點擊隱藏修正驗證

- 修正：`src/overlay-content.js` 按下地圖只記錄位置，指標位移達 5 px 才視為平移並暫時隱藏；
  `pointerup`／`pointercancel`／失焦一律清除按下狀態。版本升為 1.3.1。
- `npm test`：41 項通過（Node.js 26）。
- Edge 瀏覽器：`tests/browser/drag-regression.js` 由 13 項增至 23 項，全部通過。新增案例：
  一般模式單擊不隱藏、5 px 內抖動不隱藏、真實平移隱藏後恢復且四角不變、`pointercancel` 不留在隱藏狀態、
  滾輪暫時隱藏後恢復、移動模式單擊不隱藏、單擊後不等待立即拖曳矩形成功。
- 反向驗證：暫時把 `down()` 改回舊的「按下即隱藏」，第一個新案例立即失敗，證明測試能抓到此問題。
- 真實 Google Maps（獨立 Edge 設定檔，擴充功能執行中版本經 service worker 確認為 1.3.1，
  面板由真人按 Option+Shift+M 掛載，地點為外海 25.30, 121.90 以避免 POI）：
  以 CDP `DOM.getDocument(pierce)` 讀取封閉 Shadow DOM 內 SVG 的 `display` 與 polygon 座標，確認
  - 一般模式單擊地圖：按下期間與放開後 SVG 皆為 `display:block`，四角不變（截圖 real-1）。
  - 真實平移 150 px：移動期間隱藏並顯示「地圖移動中」（截圖 real-2），放開後網址更新、矩形恢復、四角不變。
  - 滾輪縮放：暫時隱藏後恢復，四角不變。
  - 移動模式：單擊地圖後矩形仍顯示，立即拖曳矩形出現 `translate(-60 30)` 預覽，放開後面板顯示「矩形已移至」，
    長寬與方位角不變；Escape 取消不改四角；結束移動恢復。
- 真實頁面的干擾與限制：
  - 點擊落在 POI 時 Google 會切到 `/place/` 網址，載入期間網址暫時沒有相機參數，覆蓋層回報「此視角無法投影」
    後再恢復；屬 Google 行為，驗收需避開 POI。
  - 2000 m 矩形在 15z 約 600 px 寬，右半被面板蓋住；拖曳起點必須取面板外的矩形區域。
  - Playwright 的 CDP 鍵盤無法觸發擴充功能指令（`_execute_action`），`activeTab` 授權需真人手勢。
  - [UNVERIFIED] 覆蓋層與 Google 內部投影逐像素對齊仍未驗證。

## v1.3 拖曳回歸驗證

- 本次 `npm test`：41 項通過，包含 320 組拖曳位移回算及緯度上限。
- Edge 瀏覽器：`tests/browser/drag-regression.js` 的 13 項檢查通過。
- 確認焦點起初在面板 iframe，拖曳預覽確實開始後，Escape 取消不修改圖形、座標或儲存。
- 正常拖曳同步更新四角與圖形，保留尺寸及方位角；原地點擊不寫入。
- 模擬重畫請求失敗及 SVG 繪圖中途例外，確認保留原座標與儲存、恢復原圖形並回報失敗。
- 失敗後可以重新拖曳；未套用表單拒絕更新；結束移動後不再處理拖曳。
- 儲存失敗保留舊記錄，當次圖形與座標同步更新，並明確提示未儲存。
- [UNVERIFIED] 此批使用真正 Edge DOM、iframe、封閉 Shadow DOM 與滑鼠／鍵盤事件，
  但地圖畫布、Chrome 訊息及儲存介面為模擬；不代表 v1.3 已通過真實 Google Maps 端到端驗收。

### 重跑瀏覽器回歸

需要 Microsoft Edge、Node.js／npm、Python 3，以及 Playwright CLI。
在專案根目錄開啟一個終端機，僅服務本機測試檔案：

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

另一個終端機同樣位於專案根目錄（以下為 macOS／Linux shell 指令）：

```sh
npx --yes --package @playwright/cli playwright-cli -s=drag-regression open about:blank --browser msedge
npx --yes --package @playwright/cli playwright-cli -s=drag-regression run-code "$(cat tests/browser/drag-regression.js)"
npx --yes --package @playwright/cli playwright-cli -s=drag-regression close
```

成功時回傳 `passed` 的 29 項名稱；失敗時顯示 `FAIL` 與案例名稱。
測試僅使用記憶體中的模擬儲存，每次重跑重建；結束後在伺服器終端機按 Ctrl+C。

## 已完成

- v1.2.0／Node.js 26.13.1：`npm test`，39 項通過，0 項失敗。
- 獨立 GeographicLib 2.1：110 組參考資料、440 個角點。
- 參考包含赤道、南北高緯度、換日線、1 m／2 km／20 km、0°／35°／90°／180° 等角度。
- 所有參考角點差異小於 `1e-9°`；樣本地表邊長偏差最大 `0.008249138 m`。
- 在獨立 Microsoft Edge 測試設定檔載入 Manifest V3 擴充功能。
- 在真實 Google Maps 頁面執行同一份面板掛載程式，載入真正擴充功能 iframe。
- 驗證尺寸／角度預設值、計算四角、儲存成功、無效尺寸不覆寫舊資料、還原上次結果。
- 驗證參數變更後停用舊座標複製與匯出，重新產生後啟用。
- 剪貼簿寫入成功；已檢查顯示明確成功狀態。
- 實際下載 `rectangle.geojson`、`rectangle.kml`，分別以 JSON 與 XML 解析器讀取成功。
- 驗證面板收合為 64 px、重新展開、點擊地圖後面板仍存在。
- 驗證重複掛載仍只有一個面板，關閉後容器完整移除。
- 最終版面沒有水平溢出；方向預覽預設收合，面板可垂直捲動。
- 核心測試驗證來源分頁 ID 綁定、拒絕跨分頁與外部來源偽造訊息、權限失效時顯示恢復指示。
- v1.1 新增流程測試：兩欄留空、單欄缺漏、零值座標、送出時重新讀取中心、先定位後計算。
- 驗證定位錯誤、60 秒期限、背景程序重建後恢復、中心不符、來源網域改變、過期確認訊息與重複完成事件。
- Edge 真實面板另通過 10 項表單流程檢查；這批檢查使用模擬的地圖回應與真實本機儲存，
  確認未收到定位完成回應前不寫入新結果，以及自動模式不保留過時中心。

## v1.2 真實地圖整合驗證

使用者在測試 Edge 原生工具列點擊擴充功能並確認矩形出現後，接續驗證正式流程，
不再模擬地圖中心回應或繪圖訊息：

- 空白座標產生後，地圖矩形可見，A–D 四角與填色已截圖確認。
- 更新為 2000 × 1000 m、35°，仍只有一個矩形容器。
- 收合面板後，完整矩形與四個角點可見。
- 手動輸入不同中心，在同一 Google Maps 分頁實際導航。
- 頁面載入後自動恢復面板、產生四角並重畫矩形，無須第二次點擊。
- 導航後只有一個矩形，面板保有完整四角座標。

## 驗證邊界

早期 v1.0／v1.1 使用測試入口掛載及模擬回應；v1.2 已在使用者原生點擊授權後完成上列真實流程。
沒有為完成測試而修改個人瀏覽器或增加持續主機權限。
[UNVERIFIED] 覆蓋層依網址中心、縮放與畫布範圍估算，未驗證與 Google 內部投影逐像素一致。
側欄、網址延遲與 Google 網站變更可能造成偏移；不能把可見矩形當成測量級底圖對齊。

[UNVERIFIED] 未在 Windows Edge、Google Earth 或其他第三方 GIS 視覺驗收匯出檔。
已驗證檔案結構、座標順序與換日線分割，不宣稱所有檢視器的呈現方式相同。

### 真實 Google Maps 自動化檢查

`tests/browser/real-maps-check.js`（點擊／平移／滾輪／移動）與 `tests/browser/real-rotate-check.js`（旋轉）
在真人掛載面板後，於可見 Edge session 以 `run-code` 執行，透過 CDP `DOM.getDocument(pierce:true)` 讀取封閉
Shadow DOM 內的 SVG；截圖寫入 `output/playwright/`。點擊位置須避開 POI，拖曳起點須避開面板遮蔽區。

## 人工驗收步驟

1. 重新載入擴充功能，並重新整理先前開啟的 Google Maps 頁面，避免殘留舊面板。
2. 在含 `@緯度,經度,縮放` 的 Google Maps 頁面點擊擴充功能圖示。
   預期：右側出現面板、不開新分頁；座標欄位留空，尺寸 2000 × 2000 m、角度 0°。
3. 再次點擊圖示，預期仍只有一個面板。
4. 座標留空，收合、移動地圖、展開，按「產生／更新」，確認使用最新網址中心。
5. 開啟另一個 Maps 分頁並啟動面板，確認兩個面板各自讀取所在分頁，不互相串用中心。
6. 填入另一個位置的經緯度，長 2000、寬 1000、角度 35°；按產生。
   預期先在同一分頁定位，載入完成後恢復面板並產生四角，不開新分頁。
7. 複製單角、全部四角，貼到文字編輯器核對欄位順序為緯度、經度。
8. 匯出兩種格式；座標順序應為經度、緯度，外環封閉。
9. 修改長度為 0 或清空緯度，預期清楚報錯、不覆寫最後儲存結果。
10. 關閉、重新開啟面板；預設座標留空，可用「載入上次結果」恢復上次參數。
11. 在非 Maps 分頁點擊圖示，預期只顯示 `!` 與工具列提示，不開新分頁。
12. 測試快捷鍵 `Alt+Shift+M`（Mac：`Option+Shift+M`），如有衝突至 Edge 設定調整。
13. 只填緯度或只填經度，預期先報錯，不定位；`0,0` 則應正常視為指定位置。
14. 定位期間讓網路失敗或改到另一位置，預期不覆寫最後有效結果，可重新開啟面板恢復輸入。
15. 按「使用地圖中心」，預期兩欄清空，再產生時重新讀取當下中心。
16. 確認地圖上有綠色矩形與 A–D 角點；收合面板檢查完整外框。
17. 平移或縮放地圖，待網址停止更新後確認矩形重新顯示，四角經緯度不變。
18. 切到不支援視角，應暫停繪圖並提示；再次產生會切回 2D 路線圖。
19. 按「移動矩形」，拖曳框內後按 Escape 再放開，確認中心、四角與原圖形不變。
20. 再次拖曳並放開，確認中心及四角更新、長寬與角度不變，載入上次結果可還原新位置。
21. 按「結束移動」，確認框內拖曳恢復一般地圖操作，不更新儲存座標。
22. 移動模式下拖曳任一角外側的綠色把手，確認矩形以中心旋轉，放開後方位角更新、中心與長寬不變。
23. 按住 Shift 拖曳把手，確認方位角為 15° 的倍數；拖曳中按 Escape，確認方位角不變。

## 精度解讀

上述數值是演算法與投影構造的驗證，不是底圖位置、地籍界線、GPS 或地形測量精度。
四角複製至 9 位小數，仍應以輸入中心座標本身的可信程度判斷實際用途。
