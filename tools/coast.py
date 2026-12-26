"""Cuts the GSHHG coastline (LGPL, Wessel & Smith) into tiles for the app's map: coast.bin + coast.json."""
import sys, json, zlib, struct, numpy as np, shapefile, shapely
from multiprocessing import Pool
src, out = sys.argv[1:3]
LEVELS = [("i", 30, 0.02), ("f", 10, 0.002), ("f", 2, 0.0002)]   # resolution, tile size and tolerance (deg)

def polygons(res):
    g = []
    for lev in (1, 5):   # land, and Antarctica to its ice front
        for s in shapefile.Reader(f"{src}/{res}/GSHHS_{res}_L{lev}.shp", encoding="latin1").iterShapes():
            pts = np.asarray(s.points)
            if len(pts) > 3 and np.array_equal(pts[1:3], [[0, -90], [0, -90]]):   # (East Antarctica comes with its corners misplaced)
                pts = np.concatenate([pts[3:-1], [[180, -90], [0, -90]], pts[3:4]])
            parts = list(s.parts) + [len(pts)]
            g += [shapely.Polygon(pts[a:b]) for a, b in zip(parts[:-1], parts[1:]) if b - a >= 4]
    return np.array(g)

def half(p, k, at, sign):
    """The part of a ring on one side of a line (Sutherland-Hodgman): exact for filling, whatever the ring"""
    d = sign * (p[:, k] - at); q = np.roll(p, -1, axis=0); e = np.roll(d, -1); keep = d >= 0; cross = keep != (e >= 0)
    if keep.all(): return p
    with np.errstate(divide="ignore", invalid="ignore"): c = p + (d / (d - e))[:, None] * (q - p)
    c[:, k] = at
    out = np.stack([p, c], 1).reshape(-1, 2)
    return out[np.stack([keep, cross], 1).ravel()]

def clip(g, x0, y0, x1, y1):
    out = []
    for p in g:
        r = shapely.get_coordinates(p)[:-1]
        for a in ((0, x0, 1), (0, x1, -1), (1, y0, 1), (1, y1, -1)):
            r = half(r, *a)
            if len(r) < 3: break
        else: out.append(shapely.Polygon(r))
    return np.array(out, dtype=object)

def cut(g, x0, y0, w, h, size, res):
    """tiles {(ix, iy): polygons}, halving the box each time so that long coasts are cut cheaply"""
    b = shapely.bounds(g)
    k = (b[:, 0] <= x0 + w) & (b[:, 2] >= x0) & (b[:, 1] <= y0 + h) & (b[:, 3] >= y0)
    g, b = g[k], b[k]
    if not len(g): return
    inside = (b[:, 0] >= x0) & (b[:, 2] <= x0 + w) & (b[:, 1] >= y0) & (b[:, 3] <= y0 + h)
    if (~inside).any():
        m = size * 1e-3   # (a little overlap, so that no seams show)
        c = clip(g[~inside], x0 - m, y0 - m, x0 + w + m, y0 + h + m); g = np.concatenate([g[inside], c])
    if not len(g): return
    if w <= size and h <= size: res[(round((x0 + 180) / size), round((y0 + 90) / size))] = g; return
    if w > size and w >= h:
        n = max(1, round(w / size) // 2) * size
        cut(g, x0, y0, n, h, size, res); cut(g, x0 + n, y0, w - n, h, size, res)
    else:
        n = max(1, round(h / size) // 2) * size
        cut(g, x0, y0, w, n, size, res); cut(g, x0, y0 + n, w, h - n, size, res)

def encode(g, ix, iy, size, tol):
    g = shapely.simplify(shapely.get_exterior_ring(g), tol)
    rings, n = [], []
    for p in g:
        xy = shapely.get_coordinates(p)[:-1]
        q = np.round((xy - [ix * size - 180, iy * size - 90]) / size * 60000 - 30000)
        q = np.clip(q, -32700, 32700).astype(np.int32)
        q = q[np.r_[True, np.any(np.diff(q, axis=0) != 0, axis=1)]]
        if len(q) >= 3: rings.append(np.diff(q, axis=0, prepend=0)); n.append(len(q))
    if not n: return None
    d = np.concatenate(rings).astype(np.int64)
    raw = struct.pack("<I", len(n)) + np.array(n, "<u4").tobytes() + (d[:, 0] & 65535).astype("<u2").tobytes() + (d[:, 1] & 65535).astype("<u2").tobytes()
    return zlib.compress(raw, 7)

def level(a):
    res, size, tol = a
    tiles = {}
    cut(polygons(res), -180, -90, 360, 180, size, tiles)
    return [(k, encode(g, *k, size, tol)) for k, g in sorted(tiles.items())]

if __name__ == "__main__":
    with Pool(3) as p: lev = p.map(level, LEVELS)
    meta, pos = [], 0
    with open(f"{out}/coast.bin", "wb") as f:
        for (res, size, _), tiles in zip(LEVELS, lev):
            index = {}
            for (ix, iy), z in tiles:
                if z is None: continue
                index[f"{ix},{iy}"] = [pos, len(z)]; f.write(z); pos += len(z)
            meta.append({"size": size, "tiles": index}); print(res, len(index), round(pos / 1e6, 1), "MB so far")
    json.dump(meta, open(f"{out}/coast.json", "w"), separators=(",", ":"))
