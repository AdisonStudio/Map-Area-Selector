import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
let serial = 0;
async function setup() {
  const calls = [], listeners = {};
  globalThis.chrome = {
    storage: { session: { get: async () => ({}), set: async () => {}, remove: async () => {} } },
    runtime: {
      id: 'test-extension', getURL: path => `chrome-extension://test-extension/${path}`,
      onMessage: { addListener: fn => { listeners.message = fn; } }
    },
    action: {
      onClicked: { addListener: fn => { listeners.click = fn; } },
      setBadgeText: async data => calls.push(['badge', data]),
      setBadgeBackgroundColor: async data => calls.push(['badge-color', data]),
      setTitle: async data => calls.push(['title', data])
    },
    scripting: { executeScript: async data => calls.push(['inject', data]) },
    tabs: { get: async id => ({ id, url: 'https://www.google.com/maps/@25,121,15z' }),
      onUpdated: { addListener: fn => { listeners.updated = fn; } },
      onRemoved: { addListener: fn => { listeners.removed = fn; } } }
  };
  await import(`../src/background.js?case=${serial++}`);
  return { calls, listeners };
}
test('toolbar action mounts one panel in the clicked Maps tab, without creating a tab', async () => {
  const { calls, listeners } = await setup();
  await listeners.click({ id: 72, url: 'https://www.google.com/maps/@25,121,15z' });
  const injection = calls.find(([kind]) => kind === 'inject')[1];
  assert.deepEqual(injection.target, { tabId: 72 });
  assert.equal(injection.args[0], 'chrome-extension://test-extension/popup.html?tab=72');
  assert.equal(calls.find(([kind]) => kind === 'badge')[1].text, '');
});
test('panel reads its bound tab even when another tab is active', async () => {
  const { listeners } = await setup();
  let queriedId;
  chrome.tabs.get = async id => { queriedId = id; return { url: 'https://www.google.com/maps/@-25,0,15z' }; };
  const result = await new Promise(resolve => {
    const retained = listeners.message({ type: 'rectangle:read-center', tabId: 72 }, {
      id: 'test-extension', url: 'chrome-extension://test-extension/popup.html?tab=72', tab: { id: 72 }
    }, resolve);
    assert.equal(retained, true);
  });
  assert.equal(queriedId, 72);
  assert.deepEqual(result, { center: { lat: -25, lon: 0 } });
});
test('rejects mismatched tab, foreign sender, and spoofed panel URL', async () => {
  const { listeners } = await setup();
  let reads = 0;
  chrome.tabs.get = async () => { reads++; throw new Error('should not read'); };
  const valid = { id: 'test-extension', url: 'chrome-extension://test-extension/popup.html?tab=72', tab: { id: 72 } };
  for (const change of [{ id: 'foreign' }, { tab: { id: 73 } }, { url: 'https://google.com/' },
    { url: 'chrome-extension://test-extension/popup.html?tab=73' }]) {
    let reply;
    assert.equal(listeners.message({ type: 'rectangle:read-center', tabId: 72 },
      { ...valid, ...change }, result => { reply = result; }), false);
    assert.ok(reply.error);
  }
  assert.equal(reads, 0);
});
test('revoked access returns an explicit recovery instruction', async () => {
  const { listeners } = await setup();
  chrome.tabs.get = async () => ({ id: 72 });
  const response = await new Promise(resolve => listeners.message({ type: 'rectangle:read-center', tabId: 72 },
    { id: 'test-extension', url: 'chrome-extension://test-extension/popup.html?tab=72', tab: { id: 72 } }, resolve));
  assert.match(response.error, /重新點擊/);
});
test('manifest uses in-page action and only activeTab, scripting and storage', () => {
  const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url)));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.action.default_popup, undefined);
  assert.equal(manifest.host_permissions, undefined);
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'storage']);
});

test('drawing computes WGS84 corners and injects only into the bound map tab', async () => {
  const { listeners } = await setup();
  const scripts = [];
  chrome.scripting.executeScript = async payload => {
    scripts.push(payload);
    return [{ result: { status: '地圖矩形已顯示' } }];
  };
  const response = await new Promise(resolve => listeners.message({ type: 'rectangle:draw', tabId: 72,
    input: { lat: 25, lon: 121, length: 2000, width: 2000, bearing: 0 } },
  { id: 'test-extension', url: 'chrome-extension://test-extension/popup.html?tab=72', tab: { id: 72 } }, resolve));
  assert.match(response.status, /已顯示/);
  assert.ok(scripts.every(s => s.target.tabId === 72));
  assert.equal(scripts[1].args[0].corners.length, 4);
  assert.ok(scripts[1].args[0].corners[0].lat > 25);
});
test('invalid drawing dimensions do not inject or replace a map rectangle', async () => {
  const { listeners, calls } = await setup();
  const response = await new Promise(resolve => listeners.message({ type: 'rectangle:draw', tabId: 72,
    input: { lat: 25, lon: 121, length: 0, width: 2000, bearing: 0 } },
  { id: 'test-extension', url: 'chrome-extension://test-extension/popup.html?tab=72', tab: { id: 72 } }, resolve));
  assert.ok(response.error);
  assert.equal(calls.length, 0);
});
test('drag-end from the map frame forwards center or bearing to the bound panel', async () => {
  const { listeners } = await setup();
  const forwarded = [];
  chrome.runtime.sendMessage = async message => { forwarded.push(message); return { ok: true }; };
  const sender = { id: 'test-extension', frameId: 0, tab: { id: 72 } };
  for (const payload of [{ center: { lat: 25, lon: 121 } }, { bearing: 135 }]) {
    const reply = await new Promise(resolve => listeners.message({ type: 'rectangle:drag-end', ...payload }, sender, resolve));
    assert.deepEqual(reply, { ok: true });
  }
  assert.deepEqual(forwarded, [
    { type: 'rectangle:apply-drag', tabId: 72, center: { lat: 25, lon: 121 }, bearing: undefined },
    { type: 'rectangle:apply-drag', tabId: 72, center: undefined, bearing: 135 }
  ]);
});
