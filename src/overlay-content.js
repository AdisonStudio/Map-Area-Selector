(() => {
  if (globalThis.__wgs84OverlayV1) return;
  const projection = globalThis.__wgs84ProjectionV1;
  if (!projection) throw new Error('矩形投影模組尚未載入。');
  const ns = 'http://www.w3.org/2000/svg';
  const host = document.createElement('div');
  host.id = 'wgs84-map-rectangle';
  host.tabIndex = -1;
  host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;' +
    'pointer-events:none!important;z-index:2147483646!important;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const svg = document.createElementNS(ns, 'svg');
  svg.style.cssText = 'position:absolute;overflow:hidden;pointer-events:none;';
  svg.setAttribute('aria-label', 'WGS84 地理矩形，四角 A B C D');
  const polygon = document.createElementNS(ns, 'polygon');
  polygon.setAttribute('fill', '#19874e25');
  polygon.setAttribute('stroke', '#168347');
  polygon.setAttribute('stroke-width', '3');
  polygon.setAttribute('stroke-linejoin', 'round');
  // White halo under the green outline keeps it readable on satellite imagery; never hit-tested.
  const halo = document.createElementNS(ns, 'polyline');
  halo.setAttribute('fill', 'none'); halo.setAttribute('stroke', 'white'); halo.setAttribute('stroke-opacity', '0.9');
  halo.setAttribute('stroke-width', '7'); halo.setAttribute('stroke-linejoin', 'round'); halo.style.pointerEvents = 'none';
  const labels = document.createElementNS(ns, 'g');
  const handles = document.createElementNS(ns, 'g');
  const shape = document.createElementNS(ns, 'g');
  shape.append(halo, polygon, labels, handles);
  svg.append(shape);
  shadow.append(svg);
  document.documentElement.append(host);
  let model = null, timer = null, blockedUntil = 0, pointerHeld = false, lastStatus = '', lastView = '';
  let moveEnabled = false, drag = null, dropping = false;
  // Screen geometry of the last drawing: SVG origin, corner points and rotation-handle centres.
  const HANDLE_OFFSET = 26, HANDLE_RADIUS = 9, SNAP_DEGREES = 15;
  let origin = { x: 0, y: 0 }, lastPoints = [], handlePoints = [];
  // Map press: hide only after the pointer actually travels PAN_THRESHOLD px (a real pan).
  const PAN_THRESHOLD = 5;
  // Quiet time before redrawing; zoom is shorter at the cost of a possible jump while the URL catches up.
  const PAN_SETTLE_MS = 700, ZOOM_SETTLE_MS = 300;
  let press = null;
  function syncCursor() {
    // An Option/Alt drag starts outside move mode, so an active drag also enables hit-testing.
    polygon.style.pointerEvents = (moveEnabled || drag) && !dropping ? 'fill' : 'none';
    handles.style.pointerEvents = moveEnabled && !dropping ? 'all' : 'none';
    polygon.style.cursor = handles.style.cursor = drag ? 'grabbing' : 'grab';
    polygon.style.touchAction = handles.style.touchAction = 'none';
  }
  function centroid(points) {
    return { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length };
  }
  // Bearing the rotation gesture currently points at; Shift snaps to SNAP_DEGREES multiples.
  function targetBearing(event) {
    const delta = (Math.atan2(event.clientY - drag.cy, event.clientX - drag.cx) - drag.start) * 180 / Math.PI;
    let bearing = ((drag.bearing + delta) % 360 + 360) % 360;
    if (event.shiftKey) bearing = (Math.round(bearing / SNAP_DEGREES) * SNAP_DEGREES) % 360;
    return Math.round(bearing * 100) / 100;
  }
  function cancelDrag() {
    if (!drag) return;
    const { id } = drag;
    drag = null;
    shape.removeAttribute('transform');
    if (polygon.hasPointerCapture(id)) polygon.releasePointerCapture(id);
    syncCursor();
  }
  function movePointer(event) {
    if (drag?.id !== event.pointerId) return;
    if (drag.kind === 'rotate') {
      shape.setAttribute('transform', `rotate(${targetBearing(event) - drag.bearing} ${drag.cx - origin.x} ${drag.cy - origin.y})`);
    } else shape.setAttribute('transform', `translate(${event.clientX - drag.x} ${event.clientY - drag.y})`);
  }
  async function finishDrag(event) {
    if (drag?.id !== event.pointerId) return;
    const { kind, x, y, zoom, url, bearing } = drag;
    const previous = model;
    let payload = null;
    if (kind === 'rotate') {
      const next = targetBearing(event);
      if (next !== bearing) payload = { bearing: next };
    } else if (event.clientX !== x || event.clientY !== y) {
      payload = { center: projection.shiftCenter(model.input, zoom, event.clientX - x, event.clientY - y) };
    }
    cancelDrag();
    if (!payload || location.href !== url) return;
    dropping = true;
    syncCursor();
    try {
      const response = await chrome.runtime.sendMessage({ type: 'rectangle:drag-end', ...payload });
      if (!response?.ok) throw new Error(response?.error || '面板沒有回應。');
    } catch (error) {
      model = previous;
      lastView = '';
      tick();
      status(`矩形${kind === 'rotate' ? '旋轉' : '移動'}失敗：${error.message}`);
    } finally {
      dropping = false;
      syncCursor();
    }
  }
  function escape(event) {
    if (event.key !== 'Escape' || !drag) return;
    event.stopPropagation();
    cancelDrag();
  }
  polygon.addEventListener('pointermove', movePointer);
  polygon.addEventListener('pointerup', finishDrag);
  polygon.addEventListener('pointercancel', cancelDrag);
  polygon.addEventListener('lostpointercapture', cancelDrag);
  window.addEventListener('keydown', escape, true);
  syncCursor();
  function status(text) {
    if (text !== lastStatus) {
      const panel = globalThis.__wgs84RectanglePanelV1;
      panel?.frame?.contentWindow?.postMessage({ type: 'rectangle:overlay-status', text }, panel.origin);
      lastStatus = text;
    }
    return text;
  }
  function bounds() {
    return [...document.querySelectorAll('[role="application"] canvas')]
      .map(canvas => canvas.getBoundingClientRect())
      .filter(r => r.width >= 200 && r.height >= 200 && r.right > 0 && r.bottom > 0 &&
        r.left < innerWidth && r.top < innerHeight)
      .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  }
  function draw() {
    if (drag?.url && drag.url !== location.href) cancelDrag();
    if (!model) { svg.style.display = 'none'; return status('尚未產生地圖矩形。'); }
    if (pointerHeld || Date.now() < blockedUntil) {
      lastView = '';
      svg.style.display = 'none';
      return status('地圖移動中，停止操作後更新矩形。');
    }
    const rect = bounds();
    const camera = projection.cameraFromUrl(location.href, rect?.height);
    if (camera.error || !rect) {
      lastView = '';
      svg.style.display = 'none';
      return status(camera.error || '找不到地圖畫布，暫停顯示矩形；四角座標仍可複製或匯出。');
    }
    const view = [location.href, rect.left, rect.top, rect.width, rect.height].join('|');
    if (view === lastView) return lastStatus;
    lastView = view;
    const points = projection.projectCorners(model.corners, camera, rect);
    origin = { x: rect.left, y: rect.top };
    lastPoints = points;
    svg.style.display = 'block';
    svg.style.left = `${rect.left}px`; svg.style.top = `${rect.top}px`;
    svg.setAttribute('width', rect.width); svg.setAttribute('height', rect.height);
    svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    polygon.setAttribute('points', points.map(p => `${p.x},${p.y}`).join(' '));
    halo.setAttribute('points', [...points, points[0]].map(p => `${p.x},${p.y}`).join(' '));
    labels.replaceChildren();
    for (const p of points) {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
      dot.setAttribute('r', '6'); dot.setAttribute('fill', 'white');
      dot.setAttribute('stroke', '#168347'); dot.setAttribute('stroke-width', '3');
      const text = document.createElementNS(ns, 'text');
      text.setAttribute('x', p.x + 12); text.setAttribute('y', p.y - 12);
      text.setAttribute('fill', '#07562b'); text.setAttribute('stroke', 'white');
      text.setAttribute('stroke-width', '4'); text.setAttribute('paint-order', 'stroke');
      text.style.cssText = 'font:bold 16px system-ui,sans-serif;';
      text.textContent = p.id;
      labels.append(dot, text);
    }
    drawHandles();
    const offscreen = points.every(p => p.x < 0) || points.every(p => p.x > rect.width) ||
      points.every(p => p.y < 0) || points.every(p => p.y > rect.height);
    return status(offscreen ? '矩形在目前視野外；填入其中心並重新產生可移回該位置。' :
      '地圖矩形已顯示（依網址投影的參考位置；側欄與網址更新延遲可能造成偏移）。');
  }
  // Rotation handles sit outside each corner, along the ray from the centroid; move mode only.
  function drawHandles() {
    handles.replaceChildren();
    handlePoints = [];
    if (!moveEnabled || lastPoints.length !== 4) return;
    const c = centroid(lastPoints);
    for (const p of lastPoints) {
      const d = Math.hypot(p.x - c.x, p.y - c.y) || 1;
      const h = { x: p.x + (p.x - c.x) / d * HANDLE_OFFSET, y: p.y + (p.y - c.y) / d * HANDLE_OFFSET };
      handlePoints.push(h);
      const grip = document.createElementNS(ns, 'circle');
      grip.setAttribute('cx', h.x); grip.setAttribute('cy', h.y); grip.setAttribute('r', HANDLE_RADIUS);
      grip.setAttribute('fill', '#168347'); grip.setAttribute('stroke', 'white'); grip.setAttribute('stroke-width', '3');
      grip.setAttribute('data-handle', p.id);
      handles.append(grip);
    }
  }
  function handleAt(event) {
    return handlePoints.some(h => Math.hypot(event.clientX - origin.x - h.x, event.clientY - origin.y - h.y) <= HANDLE_RADIUS + 3);
  }
  // Ray-casting point-in-polygon test against the drawn rectangle (screen pixels).
  function insideShape(event) {
    if (svg.style.display !== 'block' || lastPoints.length !== 4) return false;
    const x = event.clientX - origin.x, y = event.clientY - origin.y;
    let inside = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const a = lastPoints[i], b = lastPoints[j];
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }
  function startDrag(event) {
    const camera = projection.cameraFromUrl(location.href, bounds()?.height);
    if (camera.error || !Number.isFinite(camera.zoom)) return false;
    // Window capture runs before Google Maps' own listeners, so the map never sees this press.
    event.preventDefault();
    event.stopImmediatePropagation();
    // preventDefault keeps focus in the panel iframe unless we move it explicitly.
    host.focus({ preventScroll: true });
    if (handleAt(event)) {
      const c = centroid(lastPoints);
      const cx = origin.x + c.x, cy = origin.y + c.y;
      drag = { kind: 'rotate', id: event.pointerId, cx, cy, url: location.href, bearing: model.input.bearing,
        start: Math.atan2(event.clientY - cy, event.clientX - cx) };
    } else {
      drag = { kind: 'move', id: event.pointerId, x: event.clientX, y: event.clientY,
        zoom: camera.zoom, url: location.href };
    }
    syncCursor();
    polygon.setPointerCapture(event.pointerId);
    return true;
  }
  function down(event) {
    const path = event.composedPath();
    const ready = event.button === 0 && model && !drag && !dropping;
    if (path.includes(host)) {
      if (ready && moveEnabled) startDrag(event);
      return;
    }
    if (path.some(e => e.id === 'wgs84-rectangle-panel-host')) return;
    // Option/Alt + press inside the rectangle drags it without entering move mode.
    if (ready && event.altKey && insideShape(event) && startDrag(event)) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  function pan(event) {
    if (!press || press.id !== event.pointerId) return;
    const dx = event.clientX - press.x, dy = event.clientY - press.y;
    if (dx * dx + dy * dy < PAN_THRESHOLD * PAN_THRESHOLD) return;
    press = null;
    pointerHeld = true; draw();
  }
  function up(event) {
    if (event.type === 'blur') cancelDrag();
    if (press && (event.type !== 'pointerup' || press.id === event.pointerId)) press = null;
    if (!pointerHeld) return;
    pointerHeld = false;
    blockedUntil = Date.now() + PAN_SETTLE_MS;
  }
  function wheel(event) {
    if (event.composedPath().some(e => e.id === 'wgs84-rectangle-panel-host')) return;
    blockedUntil = Date.now() + ZOOM_SETTLE_MS; draw();
  }
  function tick() {
    try { draw(); }
    catch (error) { svg.style.display = 'none'; status(`矩形顯示失敗：${error.message}`); }
  }
  function destroy() {
    cancelDrag();
    window.removeEventListener('keydown', escape, true);
    clearInterval(timer);
    window.removeEventListener('pointerdown', down, true);
    window.removeEventListener('pointermove', pan, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', up, true);
    window.removeEventListener('wheel', wheel, true);
    window.removeEventListener('blur', up);
    host.remove();
    delete globalThis.__wgs84OverlayV1;
  }
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointermove', pan, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  window.addEventListener('wheel', wheel, { capture: true, passive: true });
  window.addEventListener('blur', up);
  globalThis.__wgs84OverlayV1 = {
    setMoveEnabled(enabled) {
      moveEnabled = enabled;
      if (!enabled) cancelDrag();
      syncCursor();
      drawHandles();
      return { ok: true };
    },
    setModel(next) {
      cancelDrag();
      model = next;
      if (!timer) timer = setInterval(tick, 250);
      lastStatus = '';
      lastView = '';
      return { status: draw() };
    }, destroy
  };
})();
