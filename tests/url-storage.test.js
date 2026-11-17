import test from 'node:test';
import assert from 'node:assert/strict';
import { centerFromUrl } from '../src/map-url.js';
import { decodeSaved, encodeSaved } from '../src/storage.js';
const input = { lat: 25.033, lon: 121.5654, length: 2000, width: 2000, bearing: 0 };

test('reads explicit camera centers, not place or search coordinates', () => {
  assert.deepEqual(centerFromUrl('https://www.google.com/maps/@25.033,121.5654,15z'),
    { lat: 25.033, lon: 121.5654 });
  assert.deepEqual(centerFromUrl('https://www.google.com.tw/maps/place/example/@-25,0,1234m/data=!3d10!4d20'),
    { lat: -25, lon: 0 });
  assert.deepEqual(centerFromUrl('https://maps.google.co.jp/@0,-180,4.5z?entry=ttu'),
    { lat: 0, lon: -180 });
});
test('rejects absent/invalid centers, street view, spoofed hosts and unrelated URLs', () => {
  for (const url of [undefined, '', 'not-url', 'https://www.google.com/maps',
    'https://www.google.com/maps/search/?api=1&query=25,121',
    'https://www.google.com/maps/place/example/data=!3d25!4d121',
    'https://www.google.com/maps/@25,121,3a,75y,90t',
    'https://www.google.com/maps/@91,121,15z',
    'https://www.google.com/maps/@25,181,15z',
    'https://google.com.evil.test/maps/@25,121,15z',
    'https://evil.test/?url=https://google.com/maps/@25,121,15z',
    'http://google.com/maps/@25,121,15z', 'https://www.google.com/search/@25,121,15z']) {
    assert.throws(() => centerFromUrl(url), String(url));
  }
});
test('first run is empty, saved data roundtrips, corrupt/versioned data errors are visible', () => {
  assert.equal(decodeSaved(undefined), null);
  const record = encodeSaved(input);
  assert.deepEqual(decodeSaved(record), input);
  assert.match(record.updatedAt, /Z$/);
  assert.throws(() => decodeSaved({ version: 2, input }));
  assert.throws(() => decodeSaved({ version: 1, input: { ...input, lat: null } }));
  assert.deepEqual(encodeSaved(input).input, encodeSaved(input).input);
});
