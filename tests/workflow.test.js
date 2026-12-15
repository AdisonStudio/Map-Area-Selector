import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveInput } from '../src/workflow.js';
import { centerFromUrl, centerMatches, navigationUrl } from '../src/map-url.js';
import { navigationController, NAVIGATION_TIMEOUT } from '../src/navigation.js';
const input = { lat: 25.033, lon: 121.5654, length: 2000, width: 2000, bearing: 0 };

function fixture() {
  const records = {}, moves = [], panels = [];
  const state = { tab: { id: 7, status: 'complete', url: 'https://www.google.com/maps/@20,120,14z' } };
  const api = {
    storage: { session: {
      get: async key => ({ [key]: records[key] }),
      set: async obj => Object.assign(records, structuredClone(obj)),
      remove: async key => { delete records[key]; }
    } },
    tabs: {
      get: async () => state.tab,
      update: async (id, data) => {
        moves.push({ id, ...data });
        state.tab = { id, status: 'loading', ...data };
      }
    }
  };
  const controller = navigationController(api, async (id, token) => panels.push({ id, token }));
  return { controller, api, records, moves, panels, state };
}

test('both blank fields use the center at submission time; zero coordinates count as input', async () => {
  let calls = 0;
  const getCenter = async () => { calls++; return { lat: 1, lon: 2 }; };
  const first = await resolveInput({ ...input, lat: '', lon: ' ' }, getCenter);
  assert.equal(first.manual, false);
  assert.equal(first.input.lat, 1);
  const second = await resolveInput({ ...input, lat: '0', lon: '0' }, getCenter);
  assert.equal(second.manual, true);
  assert.equal(second.input.lon, 0);
  assert.equal(calls, 1);
});
test('partial coordinates and invalid sizes never read or move the map', async () => {
  let calls = 0;
  const center = async () => { calls++; return { lat: 1, lon: 2 }; };
  await assert.rejects(resolveInput({ ...input, lat: '', lon: '121' }, center), /同時填入/);
  await assert.rejects(resolveInput({ ...input, lat: '25', lon: '' }, center), /同時填入/);
  await assert.rejects(resolveInput({ ...input, lat: '', lon: '', length: 0 }, center), /必須介於/);
  assert.equal(calls, 0);
});
test('failure reading automatic center propagates; no fabricated default location', async () => {
  await assert.rejects(resolveInput({ ...input, lat: '', lon: '' }, async () => {
    throw new Error('missing map center');
  }), /missing map center/);
});
test('navigation uses official same-origin Maps URL with encoded center and sensible zoom', () => {
  const url = new URL(navigationUrl('https://www.google.com.tw/maps/@20,120,14.6z', input));
  assert.equal(url.origin, 'https://www.google.com.tw');
  assert.equal(url.searchParams.get('api'), '1');
  assert.equal(url.searchParams.get('map_action'), 'map');
  assert.equal(url.searchParams.get('center'), '25.033,121.5654');
  assert.equal(url.searchParams.get('zoom'), '15');
  assert.deepEqual(centerFromUrl(url.href), { lat: input.lat, lon: input.lon });
  assert.equal(centerMatches('https://www.google.com/maps/@0,-180,15z', { lat: 0, lon: 180 }), true);
  assert.equal(centerMatches('https://www.google.com/maps', input), false);
});
test('manual coordinates are persisted before navigation; computation waits for load completion', async () => {
  const f = fixture();
  const prepared = await f.controller.prepare(7, input);
  assert.equal(prepared.ready, false);
  assert.deepEqual(f.records['rectanglePending:7'].input, input);
  assert.equal(f.moves.length, 0);
  await f.controller.move(7, prepared);
  assert.equal(f.moves[0].id, 7);
  assert.equal(await f.controller.completed(7), false);
  assert.equal(f.panels.length, 0);
  f.state.tab.status = 'complete';
  assert.equal(await f.controller.completed(7), true);
  assert.deepEqual(await f.controller.resume(7, prepared.token), { input });
  assert.equal(f.panels[0].token, prepared.token);
});
test('matching, fully loaded center skips redundant navigation', async () => {
  const f = fixture();
  f.state.tab.url = 'https://www.google.com/maps/@25.033,121.5654,14z';
  assert.deepEqual(await f.controller.prepare(7, input), { ready: true, input });
  assert.equal(f.moves.length, 0);
});
test('navigation failure restores input with an explicit error and never marks it ready', async () => {
  const f = fixture();
  const prepared = await f.controller.prepare(7, input);
  f.api.tabs.update = async () => { throw new Error('tab unavailable'); };
  await assert.rejects(f.controller.move(7, prepared), /tab unavailable/);
  const resumed = await f.controller.resume(7, prepared.token);
  assert.deepEqual(resumed.input, input);
  assert.match(resumed.error, /定位失敗/);
  assert.equal(f.records['rectanglePending:7'].phase, 'error');
});
test('timeout preserves input and does not compute', async () => {
  const f = fixture();
  const prepared = await f.controller.prepare(7, input);
  assert.ok(f.records['rectanglePending:7'].expiresAt <= Date.now() + NAVIGATION_TIMEOUT);
  f.records['rectanglePending:7'].expiresAt = Date.now() - 1;
  await f.controller.move(7, prepared);
  f.state.tab.status = 'complete';
  await f.controller.completed(7);
  const result = await f.controller.resume(7, prepared.token);
  assert.match(result.error, /逾時/);
  assert.deepEqual(result.input, input);
});
test('unmatched center and origin redirect block continuation', async () => {
  for (const url of ['https://www.google.com/maps/@24,120,14z',
    'https://www.google.com.tw/maps/@25.033,121.5654,14z']) {
    const f = fixture();
    const prepared = await f.controller.prepare(7, input);
    f.state.tab.url = url;
    await f.controller.completed(7);
    assert.ok((await f.controller.resume(7, prepared.token)).error);
  }
});
test('worker restart can resume from session data; duplicate completion and stale ack are safe', async () => {
  const f = fixture();
  const prepared = await f.controller.prepare(7, input);
  await f.controller.move(7, prepared);
  f.state.tab.status = 'complete';
  const restarted = navigationController(f.api, async () => {});
  await restarted.completed(7);
  assert.deepEqual(await restarted.resume(7, prepared.token), { input });
  assert.equal(await restarted.completed(7), false);
  await restarted.ack(7, 'old-token');
  assert.ok(f.records['rectanglePending:7']);
  await restarted.ack(7, prepared.token);
  assert.equal(f.records['rectanglePending:7'], undefined);
});
test('map changed after ready state blocks continuation; closed tab cleanup removes pending data', async () => {
  const f = fixture();
  const prepared = await f.controller.prepare(7, input);
  await f.controller.move(7, prepared);
  f.state.tab.status = 'complete';
  await f.controller.completed(7);
  f.state.tab.url = 'https://www.google.com/maps/@20,120,14z';
  assert.match((await f.controller.resume(7, prepared.token)).error, /中心已改變/);
  await f.controller.clear(7);
  await assert.rejects(f.controller.resume(7, prepared.token), /不存在/);
});

test('simultaneous completion events mount only once', async () => {
  const f = fixture();
  const prepared = await f.controller.prepare(7, input);
  await f.controller.move(7, prepared);
  f.state.tab.status = 'complete';
  await Promise.all([f.controller.completed(7), f.controller.completed(7)]);
  assert.equal(f.panels.length, 1);
});

test('satellite view stays satellite: tilted reopens top-down, metre zoom uses tab height', async () => {
  const f = fixture();
  f.state.tab.url = 'https://www.google.com/maps/@25.033,121.5654,500a,35y,90t/data=!3m1!1e3';
  let url = new URL((await f.controller.prepare(7, input)).url);
  assert.equal(url.searchParams.get('basemap'), 'satellite');
  f.state.tab = { id: 7, status: 'complete', height: 800, url: 'https://www.google.com/maps/@20,120,864m/data=!3m1!1e3' };
  url = new URL((await f.controller.prepare(7, input)).url);
  assert.equal(url.searchParams.get('basemap'), 'satellite');
  assert.equal(url.searchParams.get('zoom'), '17');
  f.state.tab.url = 'https://www.google.com/maps/@25.033,121.5654,3458m/data=!3m1!1e3';
  assert.deepEqual(await f.controller.prepare(7, input), { ready: true, input });
});

test('unsupported camera switches to roadmap and preserves empty-coordinate mode after resume', async () => {
  const f = fixture();
  f.state.tab.url = 'https://www.google.com/maps/@25.033,121.5654,3000a,35y,90t';
  const prepared = await f.controller.prepare(7, input, { automatic: true });
  assert.equal(prepared.ready, false);
  assert.equal(new URL(prepared.url).searchParams.get('basemap'), 'roadmap');
  await f.controller.move(7, prepared);
  f.state.tab.status = 'complete';
  await f.controller.completed(7);
  assert.deepEqual(await f.controller.resume(7, prepared.token), { input, keepEmpty: true });
});
