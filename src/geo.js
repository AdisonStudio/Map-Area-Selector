// WGS84 / Vincenty direct solution. No spherical-distance approximation.
const A = 6378137;
const F = 1 / 298.257223563;
const B = A * (1 - F);
const RAD = Math.PI / 180;
export const DEFAULTS = Object.freeze({ length: 2000, width: 2000, bearing: 0 });
export const normalizeLongitude = value => ((value + 180) % 360 + 360) % 360 - 180;

function number(value, label, min, max) {
  if ((typeof value !== 'number' && typeof value !== 'string') ||
      String(value).trim() === '' || !Number.isFinite(Number(value))) {
    throw new Error(`${label}必須是有效數字。`);
  }
  const result = Number(value);
  if (result < min || result > max) throw new Error(`${label}必須介於 ${min} 與 ${max}。`);
  return result;
}

export function validateInput(input) {
  if (!input || typeof input !== 'object') throw new Error('缺少矩形參數。');
  return {
    lat: number(input.lat, '中心緯度', -85, 85),
    lon: number(input.lon, '中心經度', -180, 180),
    length: number(input.length, '長度（公尺）', 1, 20000),
    width: number(input.width, '寬度（公尺）', 1, 20000),
    bearing: number(input.bearing, '方位角', 0, 360) % 360
  };
}

export function direct(lat, lon, bearing, distance) {
  if (![lat, lon, bearing, distance].every(Number.isFinite) ||
      Math.abs(lat) >= 90 || Math.abs(lon) > 180 || distance < 0 || distance > 30000) {
    throw new Error('測地計算參數超出支援範圍。');
  }
  if (distance === 0) return { lat, lon: normalizeLongitude(lon) };
  const alpha = bearing * RAD;
  const u = Math.atan((1 - F) * Math.tan(lat * RAD));
  const sinU = Math.sin(u), cosU = Math.cos(u);
  const sinAlpha = cosU * Math.sin(alpha);
  const cosSqAlpha = 1 - sinAlpha * sinAlpha;
  const sigma1 = Math.atan2(Math.tan(u), Math.cos(alpha));
  const uSq = cosSqAlpha * (A * A - B * B) / (B * B);
  const coeffA = 1 + uSq / 16384 * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
  const coeffB = uSq / 1024 * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
  const base = distance / (B * coeffA);
  let sigma = base, converged = false;
  for (let i = 0; i < 100; i++) {
    const sinS = Math.sin(sigma), cosS = Math.cos(sigma);
    const cos2 = Math.cos(2 * sigma1 + sigma);
    const delta = coeffB * sinS * (cos2 + coeffB / 4 *
      (cosS * (-1 + 2 * cos2 * cos2) - coeffB / 6 * cos2 *
       (-3 + 4 * sinS * sinS) * (-3 + 4 * cos2 * cos2)));
    const next = base + delta;
    if (Math.abs(next - sigma) < 1e-13) { sigma = next; converged = true; break; }
    sigma = next;
  }
  if (!converged) throw new Error('測地計算未收斂，未更新結果。');
  const sinS = Math.sin(sigma), cosS = Math.cos(sigma);
  const temp = sinU * sinS - cosU * cosS * Math.cos(alpha);
  const lat2 = Math.atan2(sinU * cosS + cosU * sinS * Math.cos(alpha),
    (1 - F) * Math.hypot(sinAlpha, temp));
  const lambda = Math.atan2(sinS * Math.sin(alpha),
    cosU * cosS - sinU * sinS * Math.cos(alpha));
  const c = F / 16 * cosSqAlpha * (4 + F * (4 - 3 * cosSqAlpha));
  const cos2 = Math.cos(2 * sigma1 + sigma);
  const correction = (1 - c) * F * sinAlpha * (sigma + c * sinS *
    (cos2 + c * cosS * (-1 + 2 * cos2 * cos2)));
  return { lat: lat2 / RAD, lon: normalizeLongitude(lon + (lambda - correction) / RAD) };
}

export function rectangle(raw) {
  const input = validateInput(raw);
  const { lat, lon, length, width, bearing } = input;
  const theta = bearing * RAD;
  // A→B→C→D is counterclockwise. Labels are fixed to the rectangle.
  const offsets = [[-width / 2, length / 2], [-width / 2, -length / 2],
    [width / 2, -length / 2], [width / 2, length / 2]];
  const corners = offsets.map(([x, y], index) => {
    const east = x * Math.cos(theta) + y * Math.sin(theta);
    const north = -x * Math.sin(theta) + y * Math.cos(theta);
    const point = direct(lat, lon, Math.atan2(east, north) / RAD, Math.hypot(east, north));
    return { id: 'ABCD'[index], ...point, east, north };
  });
  return { input, corners, planarArea: length * width };
}
