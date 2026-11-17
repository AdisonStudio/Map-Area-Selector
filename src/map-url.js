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

export function navigationUrl(raw, input) {
  const current = mapsUrl(raw);
  const zoomMatch = current.pathname.match(/@[^/]+,(\d+(?:\.\d+)?)z(?:[,/]|$)/);
  const zoom = zoomMatch ? Math.min(21, Math.max(0, Math.round(Number(zoomMatch[1])))) : 15;
  const target = new URL('/maps/@', current.origin);
  target.search = new URLSearchParams({ api: '1', map_action: 'map',
    center: `${input.lat},${input.lon}`, zoom: String(zoom), basemap: 'roadmap' }).toString();
  return target.href;
}
