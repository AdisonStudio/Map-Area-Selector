async page => {
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(() => {
    if (window === window.parent) return;
    window.chrome = {
      runtime: {
        id: 'validation', getURL: p => `chrome-extension://validation/${p}`,
        onMessage: { addListener: fn => { window.dragListener = fn; } },
        sendMessage: message => parent.handleRequest(message)
      },
      storage: { local: {
        get: async () => structuredClone(parent.store),
        set: async value => { if (parent.failSave) throw new Error('simulated storage failure'); Object.assign(parent.store, structuredClone(value)); }
      } }
    };
  });
  await page.route('**/maps/@25,121,15z', route => route.fulfill({ contentType: 'text/html', body: '<html><head><meta charset="utf-8"></head><body style="margin:0"><div role="application"><canvas style="width:800px;height:700px"></canvas></div></body></html>' }));
  await page.goto('http://127.0.0.1:8765/maps/@25,121,15z');
  await page.addScriptTag({ url: '/src/projection.js' });
  await page.evaluate(async () => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {
      const root = attach.call(this, options);
      if (this.id === 'wgs84-map-rectangle') window.testShadow = root;
      return root;
    };
    window.replies = [];
    window.store = {}; window.messages = []; window.failSave = false; window.failDraw = false;
    const { rectangle } = await import('/src/geo.js');
    window.makeRectangle = rectangle;
    window.chrome = { runtime: { sendMessage: async message => {
      messages.push(message);
      const response = await new Promise(resolve => {
        const handled = document.querySelector('iframe').contentWindow.dragListener(
          { type: 'rectangle:apply-drag', tabId: 72, center: message.center, bearing: message.bearing },
          { id: 'validation', url: 'chrome-extension://validation/src/background.js' }, resolve);
        if (!handled) setTimeout(() => resolve({error:'unhandled'}), 100);
      });
      replies.push(response);
      return response;
    } } };
    window.handleRequest = async message => {
      if (message.type === 'rectangle:read-center') return { center: {lat:25,lon:121} };
      if (message.type === 'rectangle:move') return { ready: true };
      if (message.type === 'rectangle:draw') {
        if (failDraw) return {error:'simulated draw failure'};
        return __wgs84OverlayV1.setModel(rectangle(message.input));
      }
      if (message.type === 'rectangle:drag-mode') return __wgs84OverlayV1.setMoveEnabled(message.enabled);
      throw new Error(`Unexpected message: ${message.type}`);
    };
  });
  await page.addScriptTag({ url: '/src/overlay-content.js' });
  await page.evaluate(() => {
    const iframe = document.createElement('iframe'); iframe.src='/popup.html?tab=72';
    iframe.style='position:fixed;right:0;top:0;width:460px;height:700px;z-index:2147483647';
    document.body.append(iframe);
    window.__wgs84RectanglePanelV1 = {frame:iframe,origin:location.origin};
  });
  await page.frameLocator('iframe').locator('#generate').waitFor({state:'visible'});
  const frame = page.frameLocator('iframe');
  const passed = [];
  function check(condition, name, detail) {
    if (!condition) throw new Error(`FAIL: ${name}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    passed.push(name);
  }
  const state = () => page.evaluate(() => ({
    saved: JSON.stringify(store), count: messages.length,
    points: testShadow.querySelector('polygon').getAttribute('points'),
    transform: testShadow.querySelector('g').getAttribute('transform'),
    coordinates: document.querySelector('iframe').contentDocument.querySelector('#corners').textContent,
    input: store.rectangleV1?.input
  }));
  const visible = () => page.evaluate(() => testShadow.querySelector('svg').style.display === 'block');
  const waitVisible = () => page.waitForFunction(() => testShadow.querySelector('svg').style.display === 'block', null, {timeout: 3000});
  const center = () => page.evaluate(() => {
    const points = testShadow.querySelector('polygon').getAttribute('points').split(' ').map(p => p.split(',').map(Number));
    return {x: points.reduce((s, p) => s + p[0], 0) / 4, y: points.reduce((s, p) => s + p[1], 0) / 4};
  });
  // Press the map canvas at (50,50) - outside the rectangle - optionally moving; returns whether the SVG was hidden.
  async function mapPress(dx, dy, cancel) {
    await page.mouse.move(50, 50);
    await page.mouse.down();
    if (dx || dy) await page.mouse.move(50 + dx, 50 + dy, {steps: 4});
    const hidden = !(await visible());
    if (cancel) await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel', {pointerId: 1})));
    await page.mouse.up();
    return hidden;
  }
  async function gesture(dx, dy, key) {
    await waitVisible();
    const point = await center();
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + dx, point.y + dy, {steps: 5});
    if (key) {
      check(!!(await state()).transform, 'drag preview is active before cancellation');
      await page.keyboard.press(key);
    }
    await page.mouse.up();
    await page.waitForFunction(() => replies.length === messages.length);
  }
  await frame.locator('#generate').click();
  await gesture(20, 0);
  check((await state()).count === 0, 'default mode does not drag');
  await waitVisible(); // the default-mode gesture above was itself a map pan
  let before = await state(), after;
  await page.waitForFunction(() => !!store.rectangleV1);
  before = await state();
  // Option/Alt + drag inside the rectangle moves it without move mode; the map never sees the press.
  await page.evaluate(() => { window.mapDowns = 0; document.querySelector('canvas').addEventListener('pointerdown', () => mapDowns++); });
  await page.keyboard.down('Alt');
  await gesture(30, 0);
  await page.keyboard.up('Alt');
  after = await state();
  check(after.count === 1 && Math.abs(after.input.lat - before.input.lat) < 1e-9 && after.input.lon > before.input.lon &&
    after.input.length === before.input.length && after.input.bearing === before.input.bearing &&
    after.coordinates !== before.coordinates, 'Option drag in default mode moves the rectangle', {before: before.input, after: after.input});
  check(await page.evaluate(() => mapDowns === 0), 'Option drag press never reaches the map');
  check(!(await page.evaluate(() => testShadow.querySelector('polygon').style.pointerEvents === 'fill')),
    'Option drag leaves the rectangle click-through afterwards');
  await page.keyboard.down('Alt');
  check(await mapPress(50, 30), 'Option press outside the rectangle still pans the map');
  await page.keyboard.up('Alt');
  check(await page.evaluate(() => mapDowns === 1) && (await state()).count === 1, 'Option press outside reaches the map, no drag');
  await waitVisible();
  before = await state();
  check(!(await mapPress(0, 0)) && (await visible()), 'default mode: map click keeps rectangle visible');
  check(!(await mapPress(2, 1)) && (await visible()), 'sub-threshold jitter keeps rectangle visible');
  check(await mapPress(50, 30), 'real map pan hides rectangle while moving');
  await waitVisible();
  after = await state();
  check(after.coordinates === before.coordinates && after.saved === before.saved && after.points === before.points &&
    after.count === before.count, 'rectangle returns after pan with unchanged corners');
  check(await mapPress(50, 30, true), 'pan hides before pointercancel');
  await waitVisible();
  check((await state()).coordinates === before.coordinates, 'pointercancel does not leave rectangle hidden');
  await page.mouse.move(50, 50); await page.mouse.wheel(0, 120);
  // mouse.wheel returns before the renderer handles the event, so observe the hide asynchronously.
  const wheelHid = await page.waitForFunction(() => testShadow.querySelector('svg').style.display === 'none',
    null, {timeout: 1000}).then(() => true, () => false);
  check(wheelHid, 'wheel zoom hides rectangle temporarily');
  await waitVisible();
  check((await state()).coordinates === before.coordinates, 'rectangle returns after wheel with unchanged corners');
  await frame.locator('#drag-mode').click();
  before = await state();
  check(await page.evaluate(() => document.activeElement.tagName === 'IFRAME'), 'panel owns focus before drag');
  await gesture(40, 20, 'Escape');
  after = await state();
  check(after.saved === before.saved && after.count === before.count && after.points === before.points &&
    !after.transform && after.coordinates === before.coordinates, 'Escape from panel focus cancels without mutation');
  check(!(await mapPress(0, 0)) && (await visible()), 'move mode: map click keeps rectangle visible');
  const point = await center();
  await page.mouse.move(point.x, point.y); await page.mouse.down();
  await page.mouse.move(point.x + 60, point.y + 30, {steps: 5}); await page.mouse.up();
  await page.waitForFunction(() => replies.length === messages.length);
  after = await state();
  check(after.count === before.count + 1 && after.input.lon > 121 && after.input.lat < 25 &&
    after.points !== before.points, 'rectangle drag immediately after map click succeeds');
  before = after;
  await gesture(60, 30);
  after = await state();
  check(after.input.lon > 121 && after.input.lat < 25 && after.input.length === 2000 &&
    after.input.width === 2000 && after.input.bearing === 0 && after.points !== before.points &&
    after.coordinates !== before.coordinates, 'successful drag updates shape and coordinates, preserving dimensions');
  before = after;
  await gesture(0, 0);
  after = await state();
  check(after.saved === before.saved && after.count === before.count, 'zero displacement does not save');
  // Rotation handles: drag a corner handle around the centroid by `deg` clockwise.
  const handles = () => page.evaluate(() => testShadow.querySelectorAll('circle[data-handle]').length);
  async function rotate(deg, key) {
    await waitVisible();
    const g = await page.evaluate(() => {
      // Leftmost handle: the panel iframe covers x >= 820 and would swallow the pointerdown.
      const svg = testShadow.querySelector('svg');
      const h = [...testShadow.querySelectorAll('circle[data-handle]')].sort((a, b) => a.getAttribute('cx') - b.getAttribute('cx'))[0];
      const pts = testShadow.querySelector('polygon').getAttribute('points').split(' ').map(p => p.split(',').map(Number));
      return {ox: parseFloat(svg.style.left) || 0, oy: parseFloat(svg.style.top) || 0, hx: +h.getAttribute('cx'), hy: +h.getAttribute('cy'),
        cx: pts.reduce((s, p) => s + p[0], 0) / 4, cy: pts.reduce((s, p) => s + p[1], 0) / 4};
    });
    const t = deg * Math.PI / 180, dx = g.hx - g.cx, dy = g.hy - g.cy;
    const to = {x: g.ox + g.cx + dx * Math.cos(t) - dy * Math.sin(t), y: g.oy + g.cy + dx * Math.sin(t) + dy * Math.cos(t)};
    await page.mouse.move(g.ox + g.hx, g.oy + g.hy);
    await page.mouse.down();
    if (key === 'Shift') await page.keyboard.down('Shift');
    await page.mouse.move(to.x, to.y, {steps: 6});
    const preview = (await state()).transform;
    if (key === 'Escape') await page.keyboard.press('Escape');
    await page.mouse.up();
    if (key === 'Shift') await page.keyboard.up('Shift');
    await page.waitForFunction(() => replies.length === messages.length);
    return preview;
  }
  check(await handles() === 4, 'move mode shows four rotation handles');
  before = await state();
  let preview = await rotate(90);
  after = await state();
  check(/rotate\(/.test(preview) && Math.abs(after.input.bearing - 90) < 0.02 && after.input.lat === before.input.lat &&
    after.input.lon === before.input.lon && after.input.length === 2000 && after.input.width === 2000 &&
    after.coordinates !== before.coordinates, 'handle drag rotates 90 degrees around the fixed center',
    {preview, input: after.input, beforeInput: before.input, replies: await page.evaluate(() => replies.slice(-2))});
  before = after;
  await rotate(40, 'Shift');
  after = await state();
  check(after.input.bearing === 135 && after.input.lat === before.input.lat, 'Shift snaps rotation to 15 degree steps');
  before = after;
  preview = await rotate(30, 'Escape');
  after = await state();
  check(/rotate\(/.test(preview) && !after.transform && after.saved === before.saved && after.count === before.count &&
    after.points === before.points, 'Escape cancels rotation without mutation',
    {preview, transform: after.transform, saved: after.saved === before.saved, count: [before.count, after.count],
      points: after.points === before.points, bearing: [before.input.bearing, after.input.bearing], replies: await page.evaluate(() => replies.slice(-1))});
  await rotate(0);
  after = await state();
  check(after.saved === before.saved && after.count === before.count, 'zero rotation does not save');
  before = await state();
  await page.evaluate(() => { failDraw = true; });
  await gesture(30, 0);
  after = await state();
  check(after.saved === before.saved && after.coordinates === before.coordinates && after.points === before.points,
    'redraw rejection preserves saved record, coordinates and shape');
  check(await page.evaluate(() => !!replies.at(-1).error) &&
    (await frame.locator('#status').textContent()).includes('保留原有座標'), 'redraw rejection reports failure');
  await page.evaluate(() => { failDraw = false; });
  // Fail after the overlay has accepted a model, exercising rollback on a drawing exception.
  await page.evaluate(() => {
    const polygon = testShadow.querySelector('polygon');
    const original = polygon.setAttribute;
    polygon.setAttribute = function(name, value) {
      if (name === 'points') { this.setAttribute = original; throw new Error('simulated SVG failure'); }
      return original.call(this, name, value);
    };
  });
  await gesture(30, 0);
  after = await state();
  check(after.saved === before.saved && after.coordinates === before.coordinates && after.points === before.points,
    'partial drawing exception restores original shape and keeps data');
  await gesture(20, 0);
  after = await state();
  check(after.saved !== before.saved && after.points !== before.points, 'drag can retry after drawing failure');
  await frame.locator('#width').fill('1700');
  before = await state();
  await gesture(20, 0);
  after = await state();
  check(after.saved === before.saved && after.points === before.points, 'dirty form rejects drag');
  await frame.locator('#generate').click();
  await page.evaluate(() => { failSave = true; });
  before = await state();
  await gesture(20, 0);
  after = await state();
  check(after.saved === before.saved && after.coordinates !== before.coordinates && after.points !== before.points &&
    (await frame.locator('#status').textContent()).includes('未儲存'), 'storage failure retains saved record and warns');
  await page.evaluate(() => { failSave = false; });
  await frame.locator('#drag-mode').click();
  before = await state();
  await gesture(20, 0);
  after = await state();
  check(after.count === before.count && after.saved === before.saved, 'exit move mode prevents further drags');
  check(await handles() === 0, 'exit move mode removes rotation handles');
  return {passed};
}
