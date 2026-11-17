"""Regenerate independent oracle: python3 -m pip install geographiclib==2.1."""
import json
import math
from pathlib import Path
from geographiclib.geodesic import Geodesic

cases = []
for i, lat in enumerate([-85, -60, -25, 0, 25.033, 60, 85]):
    for j, size in enumerate([1, 2000, 20000]):
        for angle in [0, 35, 90, 180, 359.999]:
            lon = [0, 121.5654, 179.999, -179.999][(i + j) % 4]
            cases.append(dict(lat=lat, lon=lon, length=size, width=size, bearing=angle))
cases.extend([
    dict(lat=25.033, lon=121.5654, length=2000, width=1000, bearing=35),
    dict(lat=85, lon=179.999, length=20000, width=1, bearing=35),
    dict(lat=-85, lon=-179.999, length=1, width=20000, bearing=35),
    dict(lat=0, lon=180, length=2000, width=2000, bearing=0),
    dict(lat=0, lon=-180, length=2000, width=2000, bearing=360),
])
records = []
max_side_error = 0
for case in cases:
    length, width = case['length'], case['width']
    theta = math.radians(case['bearing'])
    corners = []
    for x, y in [(-width/2, length/2), (-width/2, -length/2),
                 (width/2, -length/2), (width/2, length/2)]:
        east = x * math.cos(theta) + y * math.sin(theta)
        north = -x * math.sin(theta) + y * math.cos(theta)
        point = Geodesic.WGS84.Direct(case['lat'], case['lon'],
                                     math.degrees(math.atan2(east, north)), math.hypot(east, north))
        corners.append(dict(lat=point['lat2'], lon=point['lon2']))
    distances = []
    for i, p in enumerate(corners):
        q = corners[(i+1) % 4]
        distance = Geodesic.WGS84.Inverse(p['lat'], p['lon'], q['lat'], q['lon'])['s12']
        distances.append(distance)
        max_side_error = max(max_side_error, abs(distance - [length, width][i % 2]))
    records.append(dict(input=case, corners=corners, sideDistances=distances))
path = Path(__file__).with_name('reference.json')
path.write_text('[\n' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in records) + '\n]\n')
print(f'{len(records)} independent fixtures; max side deviation = {max_side_error:.9f} m')
