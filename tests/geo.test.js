import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rectangle, direct, validateInput, DEFAULTS, normalizeLongitude } from '../src/geo.js';
const reference = JSON.parse(readFileSync(new URL('./reference.json', import.meta.url)));
const sample = { lat: 25.033, lon: 121.5654, ...DEFAULTS };

test('defaults are 2000 × 2000 m, bearing 0°', () => {
  assert.deepEqual(DEFAULTS, { length: 2000, width: 2000, bearing: 0 });
});
test('all four corners agree with independent GeographicLib 2.1 within 1e-9 degrees', () => {
  for (const fixture of reference) {
    const actual = rectangle(fixture.input);
    actual.corners.forEach((p, i) => {
      const q = fixture.corners[i];
      assert.ok(Math.abs(p.lat - q.lat) < 1e-9, JSON.stringify(fixture.input));
      assert.ok(Math.abs(normalizeLongitude(p.lon - q.lon)) < 1e-9, JSON.stringify(fixture.input));
    });
  }
});
test('reference side distances differ from projection sizes by < 1 cm in sampled domain', () => {
  for (const fixture of reference) {
    fixture.sideDistances.forEach((distance, i) => {
      const size = i % 2 === 0 ? fixture.input.length : fixture.input.width;
      assert.ok(Math.abs(distance - size) < .01);
    });
  }
});
test('at 0° A is NW, B SW, C SE and D NE; 90° rotates clockwise', () => {
  const model = rectangle(sample);
  assert.deepEqual(model.corners.map(p => p.id), ['A', 'B', 'C', 'D']);
  assert.ok(model.corners[0].lat > sample.lat && model.corners[0].lon < sample.lon);
  assert.ok(model.corners[1].lat < sample.lat && model.corners[1].lon < sample.lon);
  assert.ok(model.corners[2].lat < sample.lat && model.corners[2].lon > sample.lon);
  assert.ok(model.corners[3].lat > sample.lat && model.corners[3].lon > sample.lon);
  const rotated = rectangle({ ...sample, bearing: 90 }).corners[0];
  assert.ok(rotated.lat > sample.lat && rotated.lon > sample.lon);
});
test('360° equals 0° and rerunning is deterministic without mutating input', () => {
  assert.deepEqual(rectangle(sample), rectangle({ ...sample, bearing: 360 }));
  assert.deepEqual(rectangle(Object.freeze(sample)), rectangle(sample));
});
test('rejects missing, non-finite, malformed, and out-of-range values', () => {
  for (const key of ['lat', 'lon', 'length', 'width', 'bearing']) {
    for (const invalid of ['', ' ', undefined, null, true, [], NaN, Infinity, '12oops']) {
      assert.throws(() => rectangle({ ...sample, [key]: invalid }));
    }
  }
  for (const change of [{ lat: 85.1 }, { lat: -85.1 }, { lon: 181 }, { lon: -181 },
    { length: 0 }, { width: -1 }, { length: 20001 }, { bearing: -1 }, { bearing: 361 }]) {
    assert.throws(() => rectangle({ ...sample, ...change }));
  }
  assert.throws(() => validateInput(null));
  assert.throws(() => direct(90, 0, 0, 1));
  assert.throws(() => direct(0, 0, 0, -1));
});
test('numeric strings, zero latitude, bounds, and zero distance are accepted', () => {
  assert.equal(validateInput({ ...sample, lat: '0' }).lat, 0);
  assert.equal(rectangle({ ...sample, lat: 85, lon: 180 }).corners.length, 4);
  assert.deepEqual(direct(0, 0, 0, 0), { lat: 0, lon: 0 });
});
