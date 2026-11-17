// Real Google Maps verification (not a simulation). Prerequisites: visible Edge session with the extension,
// a north-up 2D Maps page at an ocean location (no POIs), and the panel already mounted by a human
// (Option+Shift+M or toolbar click) because CDP key events cannot trigger the extension command.
// Run: playwright-cli -s=<session> run-code "$(cat tests/browser/real-maps-check.js)"
async page => {
  const shots = 'output/playwright/'; // run from the project root
  // Open sea NE of Keelung: no POIs, so a click never navigates to a place page.
  const frame = page.frames().find(f => f.url().startsWith('chrome-extension://'));
  if (!frame) throw new Error('no extension frame');
  const cdp = await page.context().newCDPSession(page);
  // Pierce the closed shadow root: find the overlay <svg> and read its inline style.
  async function overlay() {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const stack = [root];
    while (stack.length) {
      const n = stack.pop();
      if (n.nodeName === 'DIV' && n.attributes?.includes('wgs84-map-rectangle')) {
        const svg = n.shadowRoots?.[0]?.children?.find(c => c.nodeName === 'svg');
        if (!svg) return { style: 'no-svg' };
        const a = svg.attributes; const i = a.indexOf('style');
        const poly = svg.children?.[0]?.children?.find(c => c.nodeName === 'polygon');
        const pa = poly?.attributes || []; const pi = pa.indexOf('points');
        return { style: i >= 0 ? a[i + 1] : 'no-style', points: pi >= 0 ? pa[pi + 1] : '' };
      }
      for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) stack.push(c);
    }
    return { style: 'no-host' };
  }
  const shown = async () => /display:\s*block/.test((await overlay()).style);
  // Screen-space centroid of the drawn polygon (SVG is positioned at the canvas rect).
  async function centroid() {
    const { points } = await overlay();
    const pts = points.split(' ').map(p => p.split(',').map(Number));
    return { x: rect.l + pts.reduce((a, p) => a + p[0], 0) / 4, y: rect.t + pts.reduce((a, p) => a + p[1], 0) / 4 };
  }
  const waitShown = async (ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await shown()) return true; await page.waitForTimeout(150); } return false; };
  const waitHidden = async (ms = 1500) => { const t = Date.now(); while (Date.now() - t < ms) { if (!(await shown())) return true; await page.waitForTimeout(50); } return false; };
  const state = async () => ({
    url: page.url(), shown: await shown(),
    overlay: await frame.locator('#overlay-status').textContent(),
    status: await frame.locator('#status').textContent(),
    corners: await frame.locator('#corners').textContent(),
    lat: await frame.locator('#lat').inputValue(), lon: await frame.locator('#lon').inputValue(),
    length: await frame.locator('#length').inputValue(), width: await frame.locator('#width').inputValue(),
    bearing: await frame.locator('#bearing').inputValue(),
    dragBtn: await frame.locator('#drag-mode').textContent(),
  });
  const log = [];
  const check = (cond, name, extra) => { log.push(`${cond ? 'PASS' : 'FAIL'}: ${name}${extra ? ' | ' + extra : ''}`); };

  const version = await frame.locator('#app-version').textContent();
  await frame.locator('#lat').fill(''); await frame.locator('#lon').fill('');
  await frame.locator('#generate').click();
  await page.waitForTimeout(1500);
  check(await waitShown(), 'rectangle shown after generate');
  const rect = await page.evaluate(() => { const c = [...document.querySelectorAll('[role="application"] canvas')].map(c => c.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { l: c.left, t: c.top, w: c.width, h: c.height }; });
  const cx = rect.l + rect.w / 2, cy = rect.t + rect.h / 2;
  const mapPt = { x: cx - 380, y: cy + 200 }; // outside the ~460 px rectangle, inside the canvas
  let before = await state();

  // 1. single click, default mode
  await page.mouse.move(mapPt.x, mapPt.y); await page.mouse.down();
  await page.waitForTimeout(120);
  const shownDuringPress = await shown();
  await page.mouse.up(); await page.waitForTimeout(400);
  let after = await state();
  check(shownDuringPress && after.shown, 'default mode: single map click keeps rectangle visible', `press=${shownDuringPress} after=${after.shown}`);
  check(after.corners === before.corners, 'single click: corners unchanged');
  await page.screenshot({ path: shots + 'real-1-after-click.png' });

  // 2. real pan
  await page.mouse.move(mapPt.x, mapPt.y); await page.mouse.down();
  await page.mouse.move(mapPt.x + 150, mapPt.y + 80, { steps: 8 });
  const hiddenDuringPan = await waitHidden();
  await page.screenshot({ path: shots + 'real-2-during-pan.png' });
  await page.mouse.up();
  const backAfterPan = await waitShown();
  after = await state();
  check(hiddenDuringPan, 'real pan hides rectangle while moving');
  check(backAfterPan && after.corners === before.corners, 'rectangle returns after pan, corners unchanged', `url=${after.url.slice(27, 60)} overlay=${after.overlay.slice(0, 20)}`);
  await page.screenshot({ path: shots + 'real-3-after-pan.png' });

  // 3. wheel
  await page.mouse.move(mapPt.x, mapPt.y); await page.mouse.wheel(0, -200);
  const hiddenOnWheel = await waitHidden();
  const backAfterWheel = await waitShown();
  after = await state();
  check(hiddenOnWheel, 'wheel hides rectangle temporarily');
  check(backAfterWheel && after.corners === before.corners, 'rectangle returns after wheel, corners unchanged');

  // 4. move mode: click map, then drag immediately
  await frame.locator('#drag-mode').click(); await page.waitForTimeout(500);
  before = await state();
  check(before.dragBtn.includes('結束移動'), 'move mode entered');
  await page.mouse.move(mapPt.x, mapPt.y); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up();
  const shownAfterClickInMove = await shown();
  let c = await centroid();
  await page.mouse.move(c.x, c.y); await page.mouse.down();
  await page.mouse.move(c.x + 60, c.y + 30, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(2500); await waitShown();
  after = await state();
  check(shownAfterClickInMove, 'move mode: map click keeps rectangle visible');
  check(after.corners !== before.corners && after.lat !== before.lat && after.length === before.length && after.width === before.width && after.bearing === before.bearing,
    'drag immediately after map click moves rectangle, dims unchanged', `before=${before.lat},${before.lon} after=${after.lat},${after.lon} status=${after.status.slice(0, 30)}`);
  await page.screenshot({ path: shots + 'real-4-after-drag.png' });

  // 5. Escape cancels
  before = after;
  c = await centroid();
  await page.mouse.move(c.x, c.y); await page.mouse.down();
  await page.mouse.move(c.x + 60, c.y + 30, { steps: 6 }); await page.keyboard.press('Escape'); await page.mouse.up();
  await page.waitForTimeout(1200);
  after = await state();
  check(after.corners === before.corners && after.lat === before.lat, 'Escape cancels rectangle drag without mutation');
  await frame.locator('#drag-mode').click();
  return { version, url: page.url(), log };
}
