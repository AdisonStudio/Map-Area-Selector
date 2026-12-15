import './projection.js';

const DOMAINS = new Set(['google.com', 'google.com.tw', 'google.co.jp',
  'google.co.uk', 'google.com.au', 'google.ca', 'google.de', 'google.fr',
  'google.co.nz', 'google.com.hk', 'google.com.sg', 'google.co.in']);

export function mapsUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error('目前分頁網址無法辨識。'); }
  const domain = url.hostname.replace(/^(www|maps)\./, '');
  if (url.protocol !== 'https:' || !DOMAINS.has(domain) ||
      !(url.pathname === '/maps' || url.pathname.startsWith('/maps/') ||
        url.hostname.startsWith('maps.'))) {
    throw new Error('請開啟支援的 Google Maps 網頁，或手動輸入中心經緯度。');
  }
  return url;
}

export function centerFromUrl(raw) {
  const url = mapsUrl(raw);
  // Only the explicit camera-center tuple; never place IDs, !3d/!4d or search q.
  let match = url.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),\d+(?:\.\d+)?[zm](?=[,/@]|$)/);
  if (!match && url.searchParams.get('api') === '1' && url.searchParams.get('map_action') === 'map') {
    match = url.searchParams.get('center')?.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  }
  if (!match) throw new Error('網址沒有可讀取的地圖中心。請移動地圖、等網址更新後重試，或手動輸入。');
  const lat = Number(match[1]), lon = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) {
    throw new Error('網址中心超出支援範圍：緯度 ±85°、經度 ±180°。');
  }
  return { lat, lon };
}

export function centerMatches(raw, input) {
  let center;
  try { center = centerFromUrl(raw); }
  catch { return false; } // Missing/unrecognized URL center is explicitly a non-match.
  const lonDelta = ((center.lon - input.lon + 540) % 360) - 180;
  return Math.abs(center.lat - input.lat) <= 1e-6 && Math.abs(lonDelta) <= 1e-6;
}

// `height` (the tab's CSS px height) converts a satellite metre camera to a zoom level; absent, zoom falls back to 15.
export function navigationUrl(raw, input, height) {
  const current = mapsUrl(raw);
  const zoomMatch = current.pathname.match(/@[^/]+,(\d+(?:\.\d+)?)z(?:[,/]|$)/);
  const camera = globalThis.__wgs84ProjectionV1.cameraFromUrl(current.href, height);
  const urlZoom = zoomMatch ? Number(zoomMatch[1]) : Number.isFinite(camera.zoom) ? camera.zoom : 15;
  const zoom = Math.min(21, Math.max(0, Math.round(urlZoom)));
  // Keep satellite imagery (data blob "!3m…!1e3"), including 3D/tilted satellite, which reopens top-down.
  const basemap = /!3m\d+!1e3(?!\d)/.test(current.pathname) ? 'satellite' : 'roadmap';
  const target = new URL('/maps/@', current.origin);
  target.search = new URLSearchParams({ api: '1', map_action: 'map',
    center: `${input.lat},${input.lon}`, zoom: String(zoom), basemap }).toString();
  return target.href;
}
