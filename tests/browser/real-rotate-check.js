// Real Google Maps verification (not a simulation). Prerequisites: visible Edge session with the extension,
// a north-up 2D Maps page at an ocean location (no POIs), and the panel already mounted by a human
// (Option+Shift+M or toolbar click) because CDP key events cannot trigger the extension command.
// Run: playwright-cli -s=<session> run-code "$(cat tests/browser/real-rotate-check.js)"
async page => {
  const shots = 'output/playwright/'; // run from the project root
  const frame = page.frames().find(f => f.url().startsWith('chrome-extension://'));
  if (!frame) throw new Error('no extension frame');
  const cdp = await page.context().newCDPSession(page);
  async function overlay() {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const stack = [root];
    while (stack.length) {
      const n = stack.pop();
      if (n.nodeName === 'DIV' && n.attributes?.includes('wgs84-map-rectangle')) {
        const svg = n.shadowRoots?.[0]?.children?.find(c => c.nodeName === 'svg');
        const a = svg.attributes, g = svg.children[0], ga = g.attributes || [];
        const poly = g.children.find(c => c.nodeName === 'polygon'), pa = poly.attributes;
        const handles = (g.children.find(c => c.nodeName === 'g' && c.children?.some(k => k.attributes?.includes('data-handle')))?.children || [])
          .map(k => ({ x: +k.attributes[k.attributes.indexOf('cx') + 1], y: +k.attributes[k.attributes.indexOf('cy') + 1] }));
        return { shown: /display:\s*block/.test(a[a.indexOf('style') + 1]), points: pa[pa.indexOf('points') + 1],
          transform: ga.indexOf('transform') >= 0 ? ga[ga.indexOf('transform') + 1] : null, handles };
      }
      for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) stack.push(c);
    }
    return {};
  }
  const rect = await page.evaluate(() => { const c = [...document.querySelectorAll('[role="application"] canvas')].map(c => c.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { l: c.left, t: c.top }; });
  const state = async () => ({ ...(await overlay()), corners: await frame.locator('#corners').textContent(), source: await frame.locator('#source').textContent(),
    lat: await frame.locator('#lat').inputValue(), lon: await frame.locator('#lon').inputValue(), length: await frame.locator('#length').inputValue(),
    width: await frame.locator('#width').inputValue(), bearing: await frame.locator('#bearing').inputValue(), status: await frame.locator('#status').textContent() });
  const log = []; const check = (c, n, x) => log.push((c ? 'PASS: ' : 'FAIL: ') + n + (x ? ' | ' + JSON.stringify(x) : ''));
  // Drag the leftmost handle (clear of the panel) around the centroid by deg clockwise.
  async function rotate(deg, key) {
    const o = await overlay();
    const pts = o.points.split(' ').map(p => p.split(',').map(Number));
    const c = { x: pts.reduce((s, p) => s + p[0], 0) / 4, y: pts.reduce((s, p) => s + p[1], 0) / 4 };
    const h = [...o.handles].sort((a, b) => a.x - b.x)[0];
    const t = deg * Math.PI / 180, dx = h.x - c.x, dy = h.y - c.y;
    const to = { x: rect.l + c.x + dx * Math.cos(t) - dy * Math.sin(t), y: rect.t + c.y + dx * Math.sin(t) + dy * Math.cos(t) };
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [rect.l + h.x, rect.t + h.y]);
    await page.mouse.move(rect.l + h.x, rect.t + h.y); await page.mouse.down();
    if (key === 'Shift') await page.keyboard.down('Shift');
    await page.mouse.move(to.x, to.y, { steps: 8 });
    const preview = (await overlay()).transform;
    if (key === 'Escape') await page.keyboard.press('Escape');
    await page.mouse.up();
    if (key === 'Shift') await page.keyboard.up('Shift');
    await page.waitForTimeout(2500);
    return { hit, preview };
  }
  const version = await frame.locator('#app-version').textContent();
  await frame.locator('#lat').fill(''); await frame.locator('#lon').fill(''); await frame.locator('#bearing').fill('0');
  await frame.locator('#generate').click(); await page.waitForTimeout(2000);
  check((await overlay()).handles.length === 0, 'no handles outside move mode');
  await frame.locator('#drag-mode').click(); await page.waitForTimeout(800);
  let before = await state();
  check(before.handles.length === 4 && before.shown, 'move mode shows four handles', { btn: await frame.locator('#drag-mode').textContent() });
  await page.screenshot({ path: shots + 'real-rot-1-handles.png' });
  let r = await rotate(60);
  let after = await state();
  check(r.hit === 'wgs84-map-rectangle' && /rotate\(/.test(r.preview), 'handle hit and rotation preview', r);
  check(Math.abs(Number(after.bearing) - 60) < 0.5 && after.corners !== before.corners && after.length === before.length && after.width === before.width && after.source.includes('矩形已旋轉'), 'free rotation ~60 deg, center and dims unchanged',
    { bearing: after.bearing, source: after.source.slice(0, 40), status: after.status.slice(0, 30) });
  await page.screenshot({ path: shots + 'real-rot-2-after-60.png' });
  before = after;
  r = await rotate(40, 'Shift');
  after = await state();
  check(Number(after.bearing) % 15 === 0 && Number(after.bearing) !== Number(before.bearing), 'Shift snaps to 15 deg multiple', { bearing: after.bearing });
  before = after;
  r = await rotate(30, 'Escape');
  after = await state();
  check(/rotate\(/.test(r.preview) && !after.transform && after.bearing === before.bearing && after.corners === before.corners, 'Escape cancels rotation', { preview: r.preview, bearing: after.bearing });
  await frame.locator('#drag-mode').click(); await page.waitForTimeout(500);
  check((await overlay()).handles.length === 0 && (await frame.locator('#drag-mode').textContent()).includes('移動矩形'), 'exit move mode removes handles');
  await page.screenshot({ path: shots + 'real-rot-3-final.png' });
  return { version, url: page.url(), log };
}
