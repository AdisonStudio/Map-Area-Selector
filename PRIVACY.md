# 隱私權政策｜Privacy Policy

適用於：地圖範圍選取｜四角座標（Map Area Selector）瀏覽器擴充功能
生效日期：2026-12-16

## 繁體中文

**不收集任何資料。** 本擴充功能不收集、不傳送、不出售、不分享任何使用者資料，也不使用分析、廣告或追蹤服務。擴充功能沒有任何網路連線（內容安全政策設定為 `connect-src 'none'`）。

**本機處理的資料**
- **地圖網址**：只在你點擊工具列圖示或按快捷鍵時，讀取目前 Google Maps 分頁的網址，以取得地圖中心與縮放層級。不讀取其他分頁或網站，也不記錄瀏覽紀錄。
- **輸入與結果**：最後一次輸入的中心座標、長寬、方位角與計算結果，以 `chrome.storage.local` 儲存在你的瀏覽器中，下次開啟面板時自動帶入。
- **定位暫存**：輸入座標後切換地圖位置時，以 `chrome.storage.session` 暫存待完成的動作，瀏覽器關閉時即清除。
- **剪貼簿與匯出檔**：只在你按下「複製」或「匯出」時，將座標寫入剪貼簿或在本機產生 KML／GeoJSON 檔案；只在你於緯度或經度欄貼上文字時，讀取該次貼上的內容以拆分座標。

以上資料都不會離開你的裝置。移除擴充功能時，瀏覽器會一併刪除這些本機資料。

**權限用途**
- `activeTab`：在你主動啟用時，暫時存取目前的 Google Maps 分頁。
- `scripting`：在該分頁顯示面板與地圖上的矩形。
- `storage`：在本機保存上述輸入、結果與暫存狀態。

**聯絡方式**：請在 https://github.com/AdisonStudio/Map-Area-Selector/issues 提出問題。

本政策如有變更，將更新於此檔案並修改生效日期。

## English

**No data is collected.** This extension does not collect, transmit, sell or share any user data, and uses no analytics, advertising or tracking services. It makes no network connections (its Content Security Policy sets `connect-src 'none'`).

**Data handled locally**
- **Map URL**: only when you click the toolbar icon or press the shortcut, the extension reads the URL of the current Google Maps tab to get the map center and zoom. It does not read other tabs or sites and keeps no browsing history.
- **Inputs and results**: your last center, length, width, bearing and computed corners are kept in your browser with `chrome.storage.local` so the panel can restore them.
- **Navigation state**: when you enter coordinates and the map moves, a pending action is kept in `chrome.storage.session` and is cleared when the browser closes.
- **Clipboard and exports**: coordinates are written to the clipboard, or KML/GeoJSON files are generated locally, only when you press Copy or Export. Pasted text is read only when you paste into the latitude or longitude field, to split it into both fields.

None of this data leaves your device. Uninstalling the extension removes it.

**Permissions**
- `activeTab`: temporary access to the current Google Maps tab when you activate the extension.
- `scripting`: shows the panel and the map rectangle in that tab.
- `storage`: keeps the inputs, results and navigation state above locally.

**Contact**: open an issue at https://github.com/AdisonStudio/Map-Area-Selector/issues

Changes to this policy will be published in this file with a new effective date.
