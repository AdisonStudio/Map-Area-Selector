import { rectangle, DEFAULTS } from './geo.js';
import { geojson, kml, allCoordinates } from './export.js';
import { STORAGE_KEY, decodeSaved, encodeSaved } from './storage.js';
import { render, showStatus, copyText, download } from './view.js';
import { setupPanel } from './panel-controls.js';
import { resolveInput } from './workflow.js';
import { parseCoordinatePair } from './coord-paste.js';
const $ = id => document.getElementById(id);
const fields = ['lat', 'lon', 'length', 'width', 'bearing'];
let model = null, saved = null, dirty = true, busy = false;
const boundTabId = setupPanel();

function setActions() {
  document.querySelectorAll('.result-action').forEach(button => {
    button.disabled = !model || dirty || busy;
  });
  $('drag-mode').disabled = !model || dirty || busy;
  $('restore').disabled = !saved || busy;
  $('inputs').disabled = busy;
}
function changed() {
  dirty = true;
  $('manual-copy').hidden = true;
  setActions();
  showStatus('參數尚未套用，請按「產生／更新四角座標」。', 'notice');
}
function fill(input) {
  fields.forEach(key => { if (input[key] !== undefined) $(key).value = input[key]; });
}
function collect() {
  if (fields.some(key => $(key).validity.badInput)) throw new Error('欄位含有無法辨識的數字，請修正後重試。');
  return Object.fromEntries(fields.map(key => [key, $(key).value]));
}
async function request(type, data = {}) {
  if (!globalThis.chrome?.runtime || boundTabId === null) {
    throw new Error('請切到 Google Maps，點擊 Edge 工具列的「地圖範圍選取」圖示，在地圖右側開啟面板。獨立工具分頁不會讀取其他分頁。');
  }
  const response = await chrome.runtime.sendMessage({ type, tabId: boundTabId, ...data });
  if (!response) throw new Error('地圖操作沒有回應，請重新開啟面板。');
  return response;
}
async function readCenter() {
  const response = await request('rectangle:read-center');
  if (!response.center) throw new Error(response.error || '地圖中心讀取失敗。');
  return response.center;
}

async function generate(event) {
  event.preventDefault();
  if (busy) return;
  busy = true;
  setActions();
  let navigating = false;
  try {
    const resolved = await resolveInput(collect(), readCenter);
    {
      showStatus(resolved.manual ? '正在將地圖定位至輸入座標，完成後將自動產生四角…' :
        '正在確認地圖中心與 2D 視角，完成後顯示矩形…');
      const response = await request('rectangle:move', { input: resolved.input, automatic: !resolved.manual });
      if (response.error) throw new Error(response.error);
      if (response.navigating) {
        navigating = true;
        setTimeout(() => {
          busy = false;
          setActions();
          showStatus('地圖定位等候逾時，尚未產生新結果。請重新開啟面板或重試。', 'error');
        }, 60000);
        return;
      }
      if (!response.ready) throw new Error('未確認地圖定位完成，未更新結果。');
    }
    await commit(resolved.input, !resolved.manual);
  } catch (error) { showStatus(error.message, 'error'); }
  finally { if (!navigating) { busy = false; setActions(); } }
}

async function commit(input, keepEmpty = false, dragged = false) {
  const next = rectangle(input);
  // A rejected drag must not change the form, exported coordinates, or saved record.
  if (dragged) await drawMap(next.input, true);
  let saveError = null;
  try {
    if (!globalThis.chrome?.storage?.local) throw new Error('擴充功能儲存空間不可用');
    await chrome.storage.local.set({ [STORAGE_KEY]: encodeSaved(next.input) });
    saved = next.input;
  } catch (error) { saveError = error; }
  model = next;
  dirty = false;
  fill(model.input);
  if (keepEmpty) { $('lat').value = ''; $('lon').value = ''; }
  $('source').textContent = dragged === 'rotate' ? `矩形已旋轉至方位角 ${input.bearing}°，中心 ${input.lat}, ${input.lon} 不變。` :
    `${dragged ? '矩形已移至' : keepEmpty ? '本次使用地圖中心' : '地圖已定位至'}：${input.lat}, ${input.lon}（緯度、經度）。`;
  render(model, copyText);
  if (!dragged) await drawMap(model.input);
  if (saveError) showStatus(`座標已產生，但未儲存：${saveError.message}。關閉前請先複製或匯出。`, 'error');
  else showStatus('四角座標已更新，並儲存於本機。');
  return !saveError;
}

async function drawMap(input, required = false) {
  try {
    const result = await request('rectangle:draw', { input });
    if (result.error) throw new Error(result.error);
    $('overlay-status').textContent = result.status;
    return true;
  } catch (error) {
    $('overlay-status').textContent = `矩形尚未顯示：${error.message}`;
    if (required) throw error;
    return false;
  }
}

$('drag-mode').addEventListener('click', async () => {
  const button = $('drag-mode');
  const enabled = button.getAttribute('aria-pressed') !== 'true';
  busy = true;
  setActions();
  try {
    const result = await request('rectangle:drag-mode', { enabled });
    if (!result.ok) throw new Error(result.error);
    button.setAttribute('aria-pressed', String(enabled));
    button.textContent = enabled ? '結束轉動（角把手旋轉、拖曳框內移動）' : '轉動矩形';
  } catch (error) { showStatus(error.message, 'error'); }
  finally { busy = false; setActions(); }
});

globalThis.chrome?.runtime?.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'rectangle:apply-drag' || boundTabId === null || message.tabId !== boundTabId ||
      sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('src/background.js')) return false;
  if (!model || dirty || busy) {
    respond({ error: '請先套用表單變更，再拖曳矩形。' });
    return false;
  }
  const rotate = !message.center && Number.isFinite(message.bearing);
  if (!message.center && !rotate) {
    respond({ error: '拖曳結果無效。' });
    return false;
  }
  busy = true;
  setActions();
  commit({ ...model.input, ...(rotate ? { bearing: message.bearing } : message.center) }, false, rotate ? 'rotate' : 'move')
    .then(() => respond({ ok: true }), error => {
      showStatus(`矩形${rotate ? '旋轉' : '移動'}失敗，保留原有座標：${error.message}`, 'error');
      respond({ error: error.message });
    })
    .finally(() => { busy = false; setActions(); });
  return true;
});

$('rectangle-form').addEventListener('submit', generate);
fields.forEach(key => $(key).addEventListener('input', () => {
  if (key === 'lat' || key === 'lon') $('source').textContent = '兩欄留空：使用當下地圖中心；兩欄填入：先定位，再產生。';
  changed();
}));
['lat', 'lon'].forEach(key => $(key).addEventListener('paste', event => {
  const pair = parseCoordinatePair(event.clipboardData?.getData('text') ?? '');
  if (!pair) return;
  event.preventDefault();
  $('lat').value = String(pair.lat);
  $('lon').value = String(pair.lon);
  $('lat').dispatchEvent(new Event('input', { bubbles: true }));
}));
$('read-map').addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  setActions();
  try {
    const center = await readCenter();
    $('lat').value = '';
    $('lon').value = '';
    $('source').textContent = `目前網址中心：${center.lat}, ${center.lon}。產生時會重新讀取。`;
    changed();
  }
  catch (error) { showStatus(`${error.message} 原有座標未變更。`, 'error'); }
  finally { busy = false; setActions(); }
});
$('restore').addEventListener('click', async () => {
  if (!saved || busy) return;
  try {
    model = rectangle(saved);
    fill(model.input);
    dirty = false;
    $('manual-copy').hidden = true;
    $('source').textContent = '來源：上次成功儲存的矩形中心（不是目前地圖中心）。';
    render(model, copyText);
    await drawMap(model.input);
    setActions();
    showStatus('已載入上次結果。');
  } catch (error) { showStatus(error.message, 'error'); }
});
$('copy-all').addEventListener('click', () => {
  if (model && !dirty) copyText(allCoordinates(model));
});
for (const [id, convert, filename, mime] of [
  ['geojson', geojson, 'rectangle.geojson', 'application/geo+json'],
  ['kml', kml, 'rectangle.kml', 'application/vnd.google-earth.kml+xml']
]) {
  $(id).addEventListener('click', () => {
    if (!model || dirty) return;
    try { download(convert(model), filename, mime); }
    catch (error) { showStatus(`匯出失敗：${error.message}`, 'error'); }
  });
}

async function init() {
  const version = globalThis.chrome?.runtime?.getManifest?.().version;
  $('app-version').textContent = version ? `v${version}` : '版本無法讀取';
  busy = true;
  setActions();
  fill(DEFAULTS);
  const issues = [];
  try {
    if (!globalThis.chrome?.storage?.local) throw new Error('非擴充功能環境，無法載入上次結果');
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    saved = decodeSaved(stored[STORAGE_KEY]);
  } catch (error) { issues.push(`儲存資料讀取失敗：${error.message}。`); }
  $('source').textContent = '兩欄留空：產生時使用當下地圖中心；填入兩欄：先定位，再產生。';
  const resumeToken = new URL(location.href).searchParams.get('resume');
  let resumed = false;
  if (resumeToken) {
    try {
      const response = await request('rectangle:resume', { token: resumeToken });
      if (response.input) fill(response.input);
      if (response.error) throw new Error(response.error);
      if (!response.input) throw new Error('沒有可接續的定位資料。');
      const persisted = await commit(response.input, response.keepEmpty === true);
      resumed = true;
      if (persisted) {
        const ack = await request('rectangle:ack', { token: resumeToken });
        if (ack.error) throw new Error(`結果已儲存，但暫存清理失敗：${ack.error}`);
      }
    } catch (error) { issues.push(error.message); }
  }
  busy = false;
  setActions();
  if (issues.length || !resumed) showStatus(issues.length ? issues.join(' ') : '可直接產生；座標留空時使用當下地圖中心。',
    issues.length ? 'error' : 'success');
}
init().catch(error => {
  busy = false;
  setActions();
  showStatus(`初始化失敗：${error.message}`, 'error');
});
