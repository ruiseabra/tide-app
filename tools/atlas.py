"""python3 tools/atlas.py borders.geojson countries.geojson cities500.txt app/atlas.bin
The borders, countries and cities of the Find map, which are open data: Natural Earth 1:10m (admin_0_boundary_lines_land and
admin_0_countries, public domain) and GeoNames cities500 (CC BY 4.0). Deflated JSON:
borders  [[1 where disputed or not settled, x, y, dx, dy, ...], ...] in thousandths of a degree, each point from the one before
countries [name, lon, lat, first zoom, last zoom] and cities [name, lon, lat, first zoom, 1 for capitals], the most important first."""
import sys, json, zlib, math
from collections import defaultdict
borders, countries, cities, out = sys.argv[1:]
GAP, NEAR, TOWN = 55, 7, 5000   # pixels free around a city when it first shows; km from a larger place for one below TOWN people to be kept

def thin(p, tol):   # Douglas-Peucker
    keep = [False] * len(p); keep[0] = keep[-1] = True; todo = [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop(); (x0, y0), (x1, y1) = p[a], p[b]; dx, dy = x1 - x0, y1 - y0; n = math.hypot(dx, dy); far, at = tol, None
        for i in range(a + 1, b):
            d = abs((p[i][0] - x0) * dy - (p[i][1] - y0) * dx) / n if n else math.hypot(p[i][0] - x0, p[i][1] - y0)
            if d > far: far, at = d, i
        if at: keep[at] = True; todo += [(a, at), (at, b)]
    return [q for q, k in zip(p, keep) if k]

lines = []
for f in json.load(open(borders))["features"]:
    g = f["geometry"]; kind = f["properties"]["FEATURECLA"]
    parts = []
    for l in [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]:   # (pieces that follow each other as one line)
        if parts and parts[-1][-1] == l[0]: parts[-1] += l[1:]
        else: parts.append(list(l))
    for l in parts:
        q = [(round(1000 * x), round(1000 * y)) for x, y, *_ in thin(l, 0.002)]
        lines.append([0 if kind.startswith("International") else 1, *q[0], *(v for a, b in zip(q, q[1:]) for v in (b[0] - a[0], b[1] - a[1]))])

land = sorted((f["properties"] for f in json.load(open(countries))["features"]), key=lambda p: (p["LABELRANK"], -p["POP_EST"]))
land = [[p["NAME"], round(p["LABEL_X"], 2), round(p["LABEL_Y"], 2), p["MIN_LABEL"], p["MAX_LABEL"]] for p in land]

rows = [l.rstrip("\n").split("\t") for l in open(cities, encoding="utf8")]
rows = [(r[1], float(r[5]), float(r[4]), int(r[14]), r[7] == "PPLC") for r in rows if r[7] not in ("PPLX", "PPLH", "PPLQ", "PPLW")]   # (no city quarters, no places without people now)
rows.sort(key=lambda r: -r[3] * (3 if r[4] else 1))
merc = lambda lat: 0.5 - math.log((1 + math.sin(math.radians(lat))) / (1 - math.sin(math.radians(lat)))) / (4 * math.pi)
KM = 1 / 40075; done, grid, STEP = [], [defaultdict(list) for _ in range(12)], [2.0 ** -k for k in range(1, 13)]
def nearest(x, y):   # distance on the map (the world is 1 wide) to the nearest place kept so far
    for g, s in zip(reversed(grid), reversed(STEP)):
        i, j = int(x / s), int(y / s); n = round(1 / s)
        d = min((math.hypot((x - a + 0.5) % 1 - 0.5, y - b) for u in (-1, 0, 1) for v in (-1, 0, 1) for a, b in g[(i + u) % n, j + v]), default=9)
        if d <= s: return d
    return 1.0
for name, lon, lat, pop, capital in rows:
    x, y = lon / 360 + 0.5, merc(lat); d = nearest(x, y)
    if pop < TOWN and not capital and d * math.cos(math.radians(lat)) < NEAR * KM: continue
    z = math.log2(GAP / 256 / max(d, 1e-6)); z = max(z, 1 if pop > 1e6 or capital else 3 if pop > 1e5 else 4 if pop > 2e4 else 5)
    done.append([name, round(lon, 3), round(lat, 3), round(min(z, 12), 1), int(capital)])
    for g, s in zip(grid, STEP): g[int(x / s), int(y / s)].append((x, y))
data = json.dumps({"borders": lines, "countries": land, "cities": done}, ensure_ascii=False, separators=(",", ":")).encode()
open(out, "wb").write(zlib.compress(data, 9))
print(len(lines), "borders of", sum(len(l) // 2 for l in lines), "points,", len(land), "countries,", len(done), "cities;", round(len(zlib.compress(data, 9)) / 1e3), "KB")
