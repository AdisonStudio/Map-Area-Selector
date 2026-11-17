import { validateInput } from './geo.js';

export async function resolveInput(raw, getCenter) {
  const latitudeEmpty = String(raw.lat ?? '').trim() === '';
  const longitudeEmpty = String(raw.lon ?? '').trim() === '';
  if (latitudeEmpty !== longitudeEmpty) {
    throw new Error('請同時填入緯度與經度，或將兩個欄位都留空以使用地圖中心。');
  }
  // Validate dimensions before reading or moving any map.
  validateInput({ ...raw, lat: 0, lon: 0 });
  if (latitudeEmpty) {
    return { input: validateInput({ ...raw, ...await getCenter() }), manual: false };
  }
  return { input: validateInput(raw), manual: true };
}
