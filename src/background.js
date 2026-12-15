import { centerFromUrl, mapsUrl } from './map-url.js';
import { mountPanel } from './panel-host.js';
import { navigationController } from './navigation.js';
import { rectangle } from './geo.js';

async function showPanel(tabId, token) {
  const suffix = token ? `&resume=${encodeURIComponent(token)}` : '';
  const panelUrl = chrome.runtime.getURL(`popup.html?tab=${tabId}${suffix}`);
  await chrome.scripting.executeScript({ target: { tabId }, func: mountPanel, args: [panelUrl] });
}
const navigation = navigationController(chrome, showPanel);

async function reportError(tabId, error) {
  console.error('地圖範圍選取操作失敗', error);
  try {
    await chrome.action.setBadgeText({ tabId, text: '!' });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#a13e20' });
    await chrome.action.setTitle({ tabId, title: `無法完成：${error.message}；請重新點擊圖示恢復。` });
  } catch (badgeError) { console.error('無法顯示工具列錯誤（分頁可能已關閉）', badgeError); }
}

chrome.action.onClicked.addListener(async tab => {
  try {
    if (!Number.isInteger(tab.id)) throw new Error('沒有可用的地圖分頁。');
    mapsUrl(tab.url);
    await navigation.reopen(tab.id);
    await chrome.action.setBadgeText({ tabId: tab.id, text: '' });
    await chrome.action.setTitle({ tabId: tab.id, title: '開啟地圖範圍選取面板' });
  } catch (error) {
    if (Number.isInteger(tab.id)) await reportError(tab.id, error);
    else console.error('沒有可用分頁', error);
  }
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === 'rectangle:drag-end' && sender.id === chrome.runtime.id &&
      sender.frameId === 0 && Number.isInteger(sender.tab?.id)) {
    chrome.runtime.sendMessage({ type: 'rectangle:apply-drag', tabId: sender.tab.id,
      center: message.center, bearing: message.bearing })
      .then(respond, error => respond({ error: error.message }));
    return true;
  }
  const allowed = ['rectangle:read-center', 'rectangle:move', 'rectangle:resume', 'rectangle:ack', 'rectangle:draw', 'rectangle:drag-mode'];
  if (!allowed.includes(message?.type)) return false;
  const expectedUrl = chrome.runtime.getURL('popup.html');
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(`${expectedUrl}?`) ||
      !Number.isInteger(message.tabId) || message.tabId < 0) {
    respond({ error: '中心讀取來源無效，請從 Google Maps 工具列重新開啟面板。' });
    return false;
  }
  const boundId = Number(new URL(sender.url).searchParams.get('tab'));
  if (boundId !== message.tabId || (sender.tab && sender.tab.id !== boundId)) {
    respond({ error: '面板與地圖分頁不一致，請重新開啟面板。' });
    return false;
  }
  (async () => {
    if (message.type === 'rectangle:drag-mode') {
      const [entry] = await chrome.scripting.executeScript({ target: { tabId: boundId },
        func: enabled => globalThis.__wgs84OverlayV1?.setMoveEnabled(enabled), args: [message.enabled === true] });
      respond(entry?.result ?? { error: '請先產生地圖矩形。' });
    } else if (message.type === 'rectangle:draw') {
      const model = rectangle(message.input);
      await chrome.scripting.executeScript({ target: { tabId: boundId },
        files: ['src/projection.js', 'src/overlay-content.js'] });
      const result = await chrome.scripting.executeScript({ target: { tabId: boundId },
        func: next => globalThis.__wgs84OverlayV1.setModel(next), args: [model] });
      respond(result[0]?.result || { error: '地圖矩形未回報顯示狀態。' });
    } else if (message.type === 'rectangle:move') {
      const prepared = await navigation.prepare(boundId, message.input, { automatic: message.automatic === true });
      if (prepared.ready) { respond(prepared); return; }
      // Acknowledge before navigation destroys the requesting iframe.
      respond({ navigating: true });
      navigation.move(boundId, prepared).catch(error => reportError(boundId, error));
    } else if (message.type === 'rectangle:resume') {
      respond(await navigation.resume(boundId, message.token));
    } else if (message.type === 'rectangle:ack') {
      await navigation.ack(boundId, message.token);
      respond({ ok: true });
    } else {
      const tab = await chrome.tabs.get(boundId);
      if (!tab.url) throw new Error('地圖讀取授權已失效，請重新點擊擴充功能圖示。');
      respond({ center: centerFromUrl(tab.url) });
    }
  })().catch(error => respond({ error: error.message }));
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'complete') navigation.completed(tabId).catch(error => reportError(tabId, error));
});
chrome.tabs.onRemoved.addListener(tabId => {
  navigation.clear(tabId).catch(error => console.error('清除定位暫存失敗', error));
});
