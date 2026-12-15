import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCoordinatePair } from '../src/coord-paste.js';

test('Google Maps "lat, lon" text splits into both values at full precision', () => {
  assert.deepEqual(parseCoordinatePair('25.07536039885344, 121.55774337171107'),
    { lat: 25.07536039885344, lon: 121.55774337171107 });
});

test('common separators and wrappers are accepted', () => {
  const expected = { lat: -33.8568, lon: 151.2153 };
  for (const text of ['-33.8568,151.2153', ' -33.8568 , 151.2153 \n', '-33.8568 151.2153',
    '(-33.8568, 151.2153)', '-33.8568，151.2153', '-33.8568\t+151.2153']) {
    assert.deepEqual(parseCoordinatePair(text), expected, text);
  }
});

test('single numbers, junk and out-of-range pairs are left to normal paste', () => {
  for (const text of ['25.0753', '', 'abc', '25.07, 121.55, 14z', '25.07; 121.55',
    '91, 121', '25, 181', '25.07, abc', null, undefined]) {
    assert.equal(parseCoordinatePair(text), null, String(text));
  }
});
