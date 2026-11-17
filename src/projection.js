// Plain shared script for isolated content-script worlds and Node tests.
(() => {
  function cameraFromUrl(raw) {
    const url = new URL(raw);
    const match = url.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)z(?=\/|$)/);
    let lat, lon, zoom;
    if (match) [, lat, lon, zoom] = match;
    else if (url.searchParams.get('api') === '1' && url.searchParams.get('map_action') === 'map' &&
      url.searchParams.get('basemap') === 'roadmap') {
      [lat, lon] = (url.searchParams.get('center') || '').split(',');
      zoom = url.searchParams.get('zoom');
    }
    if ([lat, lon, zoom].some(v => v == null || v === '' || !Number.isFinite(Number(v)))) {
      return { error: '此視角無法投影矩形，請按「產生／更新」切換至北向上 2D 地圖。' };
    }
    lat = Number(lat); lon = Number(lon); zoom = Number(zoom);
    if (Math.abs(lat) > 85.05112878 || Math.abs(lon) > 180 || zoom < 0 || zoom > 23) {
      return { error: '目前地圖投影超出支援範圍。' };
    }
    return { lat, lon, zoom };
  }
  function mercator(point) {
    const lat = Math.max(-85.05112878, Math.min(85.05112878, point.lat)) * Math.PI / 180;
    return [(point.lon + 180) / 360, (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2];
  }
  function projectCorners(corners, camera, bounds) {
    if (camera.error) throw new Error(camera.error);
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
