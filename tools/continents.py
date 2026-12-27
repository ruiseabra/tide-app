"""tools/continents.py tides.ctd countries.geojson continents.bin

The continent of every coastal point of the data file, one byte each (0-6, in the order of NAMES), from the nearest land of
Natural Earth's 1:10m map subunits (public domain: ne_10m_admin_0_map_subunits.geojson). Countries go whole, their overseas
islands by where they are; Russia is split at the Urals, and Sinai is in Asia.
"""
import json, struct, sys, zlib
import numpy as np
from scipy.spatial import cKDTree

NAMES = ['Africa', 'Antarctica', 'Asia', 'Europe', 'North America', 'Oceania', 'South America']
UN = {'Americas': 'South America'}   # islands that Natural Earth leaves to the oceans: the region of the United Nations
OWN = {'Hawaii': 'Oceania', 'Clipperton Island': 'North America', 'Heard Island and McDonald Islands': 'Oceania'}


def points(file):
    with open(file, 'rb') as f:
        f.seek(4); n = struct.unpack('<I', f.read(4))[0]; h = json.loads(f.read(n)); o, l, z = h['sections']['ids']
        f.seek(8 + n + o); b = f.read(l)
    ids = np.cumsum(np.frombuffer(zlib.decompress(b) if z else b, '<i4').astype('i8'))
    lon = (ids % 10800) / 30
    return ids // 10800 / 30 - 90, np.where(lon > 180, lon - 360, lon)


def xyz(lat, lon):
    a, o = np.radians(lat), np.radians(lon)
    return np.c_[np.cos(a) * np.cos(o), np.cos(a) * np.sin(o), np.sin(a)]


def main(data, countries, out):
    lat, lon = points(data); P, C, U = [], [], []
    for i, f in enumerate(json.load(open(countries))['features']):
        p, g = f['properties'], f['geometry']; c = OWN.get(p['SUBUNIT'], p['CONTINENT'])
        if c not in NAMES: c = UN.get(p['REGION_UN'], p['REGION_UN'])
        for poly in g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]:
            for r in poly:   # a point at least every 0.05 degrees along the coast
                r = np.array(r)[:, :2]; k = np.maximum(1, np.ceil(np.abs(np.diff(r, axis=0)).max(1) / 0.05).astype(int))
                q = np.concatenate([a + (b - a) * np.arange(m)[:, None] / m for a, b, m in zip(r[:-1], r[1:], k)])
                P.append(q); C.append(np.full(len(q), NAMES.index(c))); U += [p['SUBUNIT']] * len(q)
    P, C, U = np.concatenate(P), np.concatenate(C), np.array(U)
    j = cKDTree(xyz(P[:, 1], P[:, 0])).query(xyz(lat, lon), workers=-1)[1]; k, u = C[j], U[j]; asia, europe = NAMES.index('Asia'), NAMES.index('Europe')
    r = u == 'Russia'; k[r] = np.where(((lon[r] > 66) | (lon[r] < 0)) & ~((lat[r] > 75.5) & (lon[r] > 0) & (lon[r] < 70)), asia, europe)
    # Sinai: east of the Suez Canal, and of the middle of the gulf south of it
    k[(u == 'Egypt') & (lat > 27.6) & (lon > np.where(lat > 29.9, 32.4, 32.4 + (29.9 - lat) * 0.55))] = asia
    k[lat < -60] = NAMES.index('Antarctica')
    k.astype('u1').tofile(out)
    for i, n in enumerate(NAMES): print(n, int((k == i).sum()))


if __name__ == '__main__':
    main(*sys.argv[1:])
