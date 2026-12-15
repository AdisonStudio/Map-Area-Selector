import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/projection.js';
import { rectangle } from '../src/geo.js';
const { cameraFromUrl, projectCorners, shiftCenter } = globalThis.__wgs84ProjectionV1;
const bounds = { width: 1000, height: 800 };

test('supports fractional 2D zoom and rejects 3D, tilted-satellite and rotated cameras', () => {
  assert.deepEqual(cameraFromUrl('https://www.google.com/maps/@25,121,15.32z'), { lat: 25, lon: 121, zoom: 15.32 });
  for (const suffix of ['3a,75y,90t', '15z,35h,45t', '500a,35y,90t/data=!3m1!1e3', '0m', '1000m,90h']) {
    assert.ok(cameraFromUrl(`https://www.google.com/maps/@25,121,${suffix}`).error, suffix);
  }
});
test('satellite metre cameras convert to the zoom Google itself used (real URLs from Edge)', () => {
  // [lat, metres in URL, canvas height px, zoom requested via api=1]
  for (const [lat, metres, height, zoom] of [[25.0753, 3458, 800, 15], [25.0753, 2593, 600, 15],
    [60, 1909, 800, 15], [0, 30541, 800, 12], [25.0753, 864, 800, 17]]) {
    const camera = cameraFromUrl(`https://www.google.com/maps/@${lat},121.5577,${metres}m/data=!3m1!1e3?entry=ttu`, height);
    assert.ok(Math.abs(camera.zoom - zoom) < 0.001, `${lat} ${metres}m -> ${camera.zoom}`);
  }
  assert.deepEqual(cameraFromUrl('https://www.google.com/maps/@25,121,3458m/data=!3m1!1e3'), { lat: 25, lon: 121, meters: 3458 });
  assert.throws(() => projectCorners([{ id: 'A', lat: 25, lon: 121 }], { lat: 25, lon: 121, meters: 3458 }, bounds));
  assert.equal(cameraFromUrl('https://www.google.com/maps/@?api=1&map_action=map&center=25,121&zoom=15&basemap=satellite').zoom, 15);
});
test('camera center projects exactly to canvas center and north is up', () => {
  const points = projectCorners([{ id: 'O', lat: 0, lon: 0 }, { id: 'N', lat: 1, lon: 0 }],
    { lat: 0, lon: 0, zoom: 0 }, bounds);
  assert.deepEqual(points[0], { id: 'O', x: 500, y: 400 });
  assert.ok(points[1].y < 400);
});
test('known equatorial quarter world spans 64 px at zoom zero, and zoom doubles size', () => {
  const corners = [{ id: 'E', lat: 0, lon: 90 }];
  assert.equal(projectCorners(corners, { lat: 0, lon: 0, zoom: 0 }, bounds)[0].x, 564);
  assert.equal(projectCorners(corners, { lat: 0, lon: 0, zoom: 1 }, bounds)[0].x, 628);
});
test('panning east moves a fixed geographic rectangle west; coordinates do not change', () => {
  const model = rectangle({ lat: 25, lon: 121, length: 2000, width: 2000, bearing: 0 });
  const frozen = JSON.stringify(model.corners);
  const before = projectCorners(model.corners, { lat: 25, lon: 121, zoom: 15 }, bounds);
  const after = projectCorners(model.corners, { lat: 25, lon: 121.01, zoom: 15 }, bounds);
  assert.ok(after.every((p, i) => p.x < before[i].x));
  assert.equal(JSON.stringify(model.corners), frozen);
});
test('antimeridian takes the nearby wrapped world instead of a globe-spanning polygon', () => {
  const result = projectCorners([{ id: 'A', lat: 0, lon: -179.999 }],
    { lat: 0, lon: 179.999, zoom: 10 }, bounds)[0];
  assert.ok(result.x > 500 && result.x < 503);
});

test('dragged centers project back to the pointer displacement across latitudes, zooms and the antimeridian', () => {
  for (const lat of [-80, -25, 0, 25, 80]) for (const lon of [-179.99, 0, 121, 179.99]) {
    for (const zoom of [3, 10, 15.32, 23]) for (const [dx, dy] of [[0, 0], [30, 20], [-30, -20], [100, -80]]) {
      const shifted = shiftCenter({ lat, lon }, zoom, dx, dy);
      const [pixel] = projectCorners([shifted], { lat, lon, zoom }, bounds);
      assert.ok(Math.abs(pixel.x - bounds.width / 2 - dx) < 1e-5);
      assert.ok(Math.abs(pixel.y - bounds.height / 2 - dy) < 1e-5);
      assert.ok(shifted.lon >= -180 && shifted.lon < 180);
    }
  }
});

test('dragging beyond the supported latitude clamps to the input bounds', () => {
  assert.equal(shiftCenter({ lat: 84, lon: 0 }, 5, 0, -10000).lat, 85);
  assert.equal(shiftCenter({ lat: -84, lon: 0 }, 5, 0, 10000).lat, -85);
});
