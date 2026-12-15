import { validateInput } from './geo.js';
import { centerMatches, mapsUrl, navigationUrl } from './map-url.js';
import './projection.js';
const key = tabId => `rectanglePending:${tabId}`;
export const NAVIGATION_TIMEOUT = 60000;

// Session storage survives service-worker sleep, but never overwrites the saved rectangle.
export function navigationController(api, showPanel) {
  const completing = new Set();
  const read = async tabId => (await api.storage.session.get(key(tabId)))[key(tabId)];
  const write = (tabId, record) => api.storage.session.set({ [key(tabId)]: record });
  const clear = tabId => api.storage.session.remove(key(tabId));

  async function prepare(tabId, raw, options = {}) {
    const input = validateInput(raw);
    const tab = await api.tabs.get(tabId);
    if (!tab.url) throw new Error('地圖讀取授權已失效，請重新點擊擴充功能圖示。');
    const origin = mapsUrl(tab.url).origin;
    if (tab.status === 'complete' && centerMatches(tab.url, input) &&
        !globalThis.__wgs84ProjectionV1.cameraFromUrl(tab.url).error) {
      await clear(tabId);
      return { ready: true, input };
    }
    const record = { input, origin, automatic: options.automatic === true, token: crypto.randomUUID(), phase: 'waiting',
      expiresAt: Date.now() + NAVIGATION_TIMEOUT };
    await write(tabId, record);
    return { ready: false, token: record.token, url: navigationUrl(tab.url, input, tab.height) };
  }

  async function move(tabId, prepared) {
    try {
      await api.tabs.update(tabId, { url: prepared.url });
    } catch (error) {
      const pending = await read(tabId);
      if (pending?.token === prepared.token) {
        await write(tabId, { ...pending, phase: 'error', error: `地圖定位失敗：${error.message}` });
        await showPanel(tabId, pending.token);
      }
      throw error;
    }
  }

  async function completed(tabId) {
    if (completing.has(tabId)) return false;
    completing.add(tabId);
    try { return await finish(tabId); }
    finally { completing.delete(tabId); }
  }

  async function finish(tabId) {
    const pending = await read(tabId);
    if (!pending || pending.phase !== 'waiting') return false;
    const tab = await api.tabs.get(tabId);
    if (tab.status !== 'complete') return false;
    let error;
    if (Date.now() > pending.expiresAt) error = '地圖定位已逾時，尚未產生新結果。請確認位置後重試。';
    else if (!tab.url || !centerMatches(tab.url, pending.input)) {
      error = '地圖網址中心未符合指定座標，尚未產生新結果。請確認位置後重試。';
    } else if (mapsUrl(tab.url).origin !== pending.origin) {
      error = '地圖已轉向其他網域，請重新點擊工具列授權後重試。';
    }
    if ((await read(tabId))?.token !== pending.token) return false;
    await write(tabId, { ...pending, phase: error ? 'error' : 'ready', ...(error ? { error } : {}) });
    await showPanel(tabId, pending.token);
    return true;
  }

  async function resume(tabId, token) {
    const pending = await read(tabId);
    if (!pending || pending.token !== token) throw new Error('定位暫存資料不存在或已過期，請重新輸入。');
    if (pending.phase === 'error') return { input: pending.input, error: pending.error };
    if (Date.now() > pending.expiresAt) return { input: pending.input, error: '地圖定位已逾時，請重新產生。' };
    const tab = await api.tabs.get(tabId);
    if (pending.phase !== 'ready' || tab.status !== 'complete' || !centerMatches(tab.url, pending.input)) {
      return { input: pending.input, error: '地圖尚未完成定位或中心已改變，請重新產生。' };
    }
    return { input: pending.input, ...(pending.automatic ? { keepEmpty: true } : {}) };
  }

  async function ack(tabId, token) {
    const pending = await read(tabId);
    if (pending?.token === token) await clear(tabId);
  }

  async function reopen(tabId) {
    const pending = await read(tabId);
    if (!pending) return showPanel(tabId);
    if (pending.phase === 'waiting') {
      if (await completed(tabId)) return;
      throw new Error('地圖仍在載入，請等候完成後再開啟面板。');
    }
    await showPanel(tabId, pending.token);
  }
  return { prepare, move, completed, resume, ack, reopen, clear };
}
