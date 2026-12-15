// Parses a pasted "lat, lon" pair such as Google Maps' "25.0753, 121.5577".
// Returns null for anything that is not exactly two in-range numbers, so the
// caller can fall back to the browser's normal paste behaviour.
const NUMBER = '[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)';
const PAIR = new RegExp(`^\\(?\\s*(${NUMBER})\\s*(?:[,，]\\s*|\\s+)(${NUMBER})\\s*\\)?$`);

export function parseCoordinatePair(text) {
  const match = PAIR.exec(String(text ?? '').trim());
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}
