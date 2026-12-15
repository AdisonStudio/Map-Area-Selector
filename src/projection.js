// Plain shared script for isolated content-script worlds and Node tests.
(() => {
  const UNSUPPORTED = '此視角無法投影矩形，請按「產生／更新」切換至北向上 2D 地圖。';
  const OUT_OF_RANGE = '目前地圖投影超出支援範圍。';
  // Satellite URLs give the canvas height in ground metres ("3458m") instead of a zoom level. Google measures
  // it on a 6371010 m sphere: zoom = log2(METRES_Z0 * cos(lat) * canvasHeight / metres), checked against
  // real z-URLs at four viewport sizes and latitudes.
  const METRES_Z0 = 2 * Math.PI * 6371010 / 256;
  const num = v => (v == null || v === '' ? NaN : Number(v));
  // `height` is the map canvas height in CSS px. Without it a metre camera is valid but has no zoom yet.
  function cameraFromUrl(raw, height) {
    const url = new URL(raw);
    const match = url.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)([zm])(?=\/|$)/);
    let lat, lon, zoom, meters;
    if (match) {
      [, lat, lon] = match;
      if (match[4] === 'z') zoom = match[3]; else meters = match[3];
    } else if (url.searchParams.get('api') === '1' && url.searchParams.get('map_action') === 'map' &&
      ['roadmap', 'satellite'].includes(url.searchParams.get('basemap'))) {
      [lat, lon] = (url.searchParams.get('center') || '').split(',');
      zoom = url.searchParams.get('zoom');
    }
    lat = num(lat); lon = num(lon); zoom = num(zoom); meters = num(meters);
    const metric = Number.isFinite(meters);
    if (![lat, lon].every(Number.isFinite) || !(metric ? meters > 0 : Number.isFinite(zoom))) return { error: UNSUPPORTED };
    if (Math.abs(lat) > 85.05112878 || Math.abs(lon) > 180) return { error: OUT_OF_RANGE };
    if (metric) {
      if (!(height > 0)) return { lat, lon, meters };
      zoom = Math.log2(METRES_Z0 * Math.cos(lat * Math.PI / 180) * height / meters);
    }
    if (zoom < 0 || zoom > 23) return { error: OUT_OF_RANGE };
    return { lat, lon, zoom };
  }
  function mercator(point) {
    const lat = Math.max(-85.05112878, Math.min(85.05112878, point.lat)) * Math.PI / 180;
    return [(point.lon + 180) / 360, (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2];
  }
  function projectCorners(corners, camera, bounds) {
    if (camera.error) throw new Error(camera.error);
    if (!Number.isFinite(camera.zoom)) throw new Error('缺少地圖畫布高度，無法換算衛星視角縮放。');
    const center = mercator(camera);
    const scale = 256 * 2 ** camera.zoom;
    return corners.map(p => {
      const world = mercator(p);
      let dx = world[0] - center[0];
      dx -= Math.round(dx);
      return { id: p.id, x: bounds.width / 2 + dx * scale,
        y: bounds.height / 2 + (world[1] - center[1]) * scale };
    });
  }
  function shiftCenter(point, zoom, dx, dy) {
    const [x, y] = mercator(point);
    const scale = 256 * 2 ** zoom;
    const lon = (((x + dx / scale) % 1 + 1) % 1) * 360 - 180;
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + dy / scale)))) * 180 / Math.PI;
    return { lat: Math.max(-85, Math.min(85, lat)), lon };
  }
  globalThis.__wgs84ProjectionV1 = Object.freeze({ cameraFromUrl, projectCorners, shiftCenter });
})();
