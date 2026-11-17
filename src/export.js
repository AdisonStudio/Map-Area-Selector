function signedArea(points) {
  return points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;
}

function clip(points, boundary, keepLeft) {
  const result = [];
  const inside = p => keepLeft ? p[0] <= boundary : p[0] >= boundary;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length];
    if (inside(p)) result.push(p);
    if (inside(p) !== inside(q)) {
      const t = (boundary - p[0]) / (q[0] - p[0]);
      result.push([boundary, p[1] + t * (q[1] - p[1])]);
    }
  }
  return result;
}

export function polygonRings(model) {
  const center = model.input.lon;
  const points = model.corners.map(p => {
    let lon = p.lon;
    while (lon - center > 180) lon -= 360;
    while (lon - center < -180) lon += 360;
    return [lon, p.lat];
  });
  let pieces = [points];
  if (points.some(p => p[0] > 180)) {
    pieces = [clip(points, 180, true), clip(points, 180, false).map(([x, y]) => [x - 360, y])];
  } else if (points.some(p => p[0] < -180)) {
    pieces = [clip(points, -180, false), clip(points, -180, true).map(([x, y]) => [x + 360, y])];
  }
  return pieces.filter(p => p.length >= 3 && Math.abs(signedArea(p)) > 1e-15).map(p => {
    if (signedArea(p) < 0) p.reverse();
    return [...p, [...p[0]]];
  });
}

export function geojson(model) {
  const rings = polygonRings(model);
  return JSON.stringify({ type: 'Feature', properties: {
    name: '地理矩形', center_latitude: model.input.lat, center_longitude: model.input.lon,
    length_m: model.input.length, width_m: model.input.width,
    bearing_deg: model.input.bearing, planar_area_m2: model.planarArea,
    datum: 'WGS84', construction: 'centered ellipsoidal azimuthal equidistant',
    corner_order: 'A-B-C-D',
    corners: model.corners.map(({ id, lat, lon }) => ({ id, latitude: lat, longitude: lon }))
  }, geometry: rings.length === 1 ? { type: 'Polygon', coordinates: [rings[0]] } :
    { type: 'MultiPolygon', coordinates: rings.map(r => [r]) } }, null, 2);
}

export function kml(model) {
  const polygons = polygonRings(model).map(ring => `<Polygon><tessellate>1</tessellate>
<altitudeMode>clampToGround</altitudeMode><outerBoundaryIs><LinearRing><coordinates>
${ring.map(([lon, lat]) => `${lon},${lat},0`).join('\n')}
</coordinates></LinearRing></outerBoundaryIs></Polygon>`);
  const geometry = polygons.length === 1 ? polygons[0] : `<MultiGeometry>${polygons.join('\n')}</MultiGeometry>`;
  const data = { center_latitude: model.input.lat, center_longitude: model.input.lon,
    length_m: model.input.length, width_m: model.input.width, bearing_deg: model.input.bearing,
    planar_area_m2: model.planarArea };
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark>
<name>地理矩形</name><description>WGS84；中心方位等距投影；A-B-C-D；尺寸為局部投影尺寸。</description>
<Style><LineStyle><color>ff50801b</color><width>2</width></LineStyle>
<PolyStyle><color>4450801b</color></PolyStyle></Style><ExtendedData>
${Object.entries(data).map(([key, value]) => `<Data name="${key}"><value>${value}</value></Data>`).join('\n')}
</ExtendedData>${geometry}</Placemark></Document></kml>`;
}

export const coordinateText = p => `${p.lat.toFixed(9)}, ${p.lon.toFixed(9)}`;
export function allCoordinates(model) {
  return ['角點\t緯度\t經度', ...model.corners.map(p =>
    `${p.id}\t${p.lat.toFixed(9)}\t${p.lon.toFixed(9)}`)].join('\n');
}
