import test from 'node:test';
import assert from 'node:assert/strict';
import { rectangle } from '../src/geo.js';
import { geojson, kml, polygonRings, coordinateText, allCoordinates } from '../src/export.js';
const base = { lat: 25.033, lon: 121.5654, length: 2000, width: 2000, bearing: 0 };
function area(ring) {
  return ring.slice(0, -1).reduce((sum, p, i) =>
    sum + p[0] * ring[i + 1][1] - ring[i + 1][0] * p[1], 0) / 2;
}
test('GeoJSON uses closed CCW longitude/latitude rings with full precision', () => {
  const model = rectangle(base);
  const feature = JSON.parse(geojson(model));
  assert.equal(feature.type, 'Feature');
  assert.equal(feature.geometry.type, 'Polygon');
  const ring = feature.geometry.coordinates[0];
  assert.equal(ring.length, 5);
  assert.deepEqual(ring[0], ring.at(-1));
  assert.deepEqual(ring[0], [model.corners[0].lon, model.corners[0].lat]);
  assert.ok(area(ring) > 0);
  assert.equal(feature.properties.planar_area_m2, 4000000);
  assert.equal(feature.properties.corners.length, 4);
});
test('antimeridian exports split into bounded closed CCW polygons on either side', () => {
  for (const lon of [179.999, -179.999, 180, -180]) {
    for (const lat of [-85, 0, 85]) {
      for (const bearing of [0, 35, 90, 359]) {
        const model = rectangle({ ...base, lon, lat, bearing });
        const feature = JSON.parse(geojson(model));
        assert.equal(feature.geometry.type, 'MultiPolygon');
        assert.equal(feature.geometry.coordinates.length, 2);
        for (const ring of polygonRings(model)) {
          assert.deepEqual(ring[0], ring.at(-1));
          assert.ok(area(ring) > 0);
          for (const p of ring) assert.ok(Math.abs(p[0]) <= 180);
          for (let i = 1; i < ring.length; i++) assert.ok(Math.abs(ring[i][0] - ring[i - 1][0]) < 180);
        }
        assert.match(kml(model), /<MultiGeometry>/);
      }
    }
  }
});
test('KML contains a closed lon,lat,alt ring, WGS84 metadata and XML namespace', () => {
  const model = rectangle(base), text = kml(model);
  assert.match(text, /xmlns="http:\/\/www.opengis.net\/kml\/2.2"/);
  assert.match(text, /<altitudeMode>clampToGround<\/altitudeMode>/);
  const coords = text.match(/<coordinates>\s*([\s\S]*?)\s*<\/coordinates>/)[1].trim().split('\n');
  assert.equal(coords.length, 5);
  assert.equal(coords[0], coords[4]);
  assert.equal(coords[0], `${model.corners[0].lon},${model.corners[0].lat},0`);
});
test('clipboard labels latitude/longitude and contains exactly four original corners', () => {
  const model = rectangle(base);
  const rows = allCoordinates(model).split('\n');
  assert.equal(rows.length, 5);
  assert.equal(rows[0], '角點\t緯度\t經度');
  assert.equal(rows[1], `A\t${model.corners[0].lat.toFixed(9)}\t${model.corners[0].lon.toFixed(9)}`);
  assert.equal(coordinateText({ lat: 0, lon: -180 }), '0.000000000, -180.000000000');
});
