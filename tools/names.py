"""python tools/names.py allCountries.zip ids outdir : names of places near the coast, from GeoNames (CC BY 4.0), in tiles
of 1 degree for the app's suggestions of site names: names.bin + names.json"""
import sys, io, csv, json, zlib, zipfile, collections, numpy as np
src, idf, out = sys.argv[1:4]
ids = np.fromfile(idf, "<i4"); near = np.zeros((5402, 10800), bool); r, c = ids // 10800, ids % 10800
for i in range(-2, 3):
    for j in range(-4, 5): near[np.clip(r + i, 0, 5401), (c + j) % 10800] = True
# kinds of place, from the best for a name to the last resort
KIND = {}
for k, codes in enumerate(["BCH BCHS CAPE PT PTS RK RKS COVE HDLD CLF RF PEN SPIT BAR SHOL", "ISL ISLS ISLT ISLET ISLF ATOL RKFL", "BAY BAYS BGHT INLT HBR FJD FJDS SD LGN ANCH EST RDST LTHSE PRT MAR", "PPL PPLA PPLA2 PPLA3 PPLA4 PPLA5 PPLC PPLL PPLS PPLF PPLX PPLR LCTY"]):
    for q in codes.split(): KIND[q] = k
T = collections.defaultdict(list); cc = {}; n = 0; seen = set()
with zipfile.ZipFile(src) as z, z.open("allCountries.txt") as f:
    for l in io.TextIOWrapper(f, "utf8"):
        p = l.split("\t", 9); k = KIND.get(p[7])
        if k is None: continue
        la, lo = float(p[4]), float(p[5]); a, b = int(round((la + 90) * 30)), int(round((lo % 360) * 30)) % 10800
        if not near[a, b]: continue
        key = (p[1], a // 2, b // 2)
        if key in seen: continue
        seen.add(key); C = p[8][:2] or "--"
        T[(int(np.floor(lo + 180)) % 360, int(np.floor(la + 90)))].append((la, lo, k, cc.setdefault(C, len(cc)), p[1].replace("\n", " "))); n += 1
index, pos = {}, 0
with open(f"{out}/names.bin", "wb") as g:
    for (x, y), v in sorted(T.items()):
        v.sort(); m = len(v); q = np.array([[(a + 90 - y) * 65535, (b + 180) % 360 % 1 * 65535] for a, b, *_ in v]).round().clip(0, 65535).astype("<u2")
        z = zlib.compress(np.uint32(m).tobytes() + q[:, 0].tobytes() + q[:, 1].tobytes() + bytes(e[2] for e in v) + bytes(e[3] for e in v) + "\n".join(e[4] for e in v).encode(), 9)
        index[f"{x},{y}"] = [pos, len(z)]; g.write(z); pos += len(z)
json.dump({"countries": list(cc), "tiles": index}, open(f"{out}/names.json", "w"), separators=(",", ":")); print(n, "names,", len(index), "tiles,", round(pos / 1e6, 1), "MB,", len(cc), "countries")
