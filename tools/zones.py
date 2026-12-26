"""Time zones corrected: app/zones.js. The zones in the data file come from a quick lookup that is wrong near some borders;
   here they are compared with the borders of OpenStreetMap (timezonefinder), and the cells of 0.1 degrees where the clock
   would differ, or only the name of the zone, are listed. python3 tools/zones.py coast.csv app/zones.js   (coast.csv: lat, lon, tz of every coastal pixel)"""
import sys, csv, json, collections, datetime as D
from zoneinfo import ZoneInfo
from timezonefinder import TimezoneFinder
src, out = sys.argv[1:3]
OLDER = {"America/Coyhaique": "America/Punta_Arenas", "America/Nuuk": "America/Godthab"}   # same clock, known to older phones too
when = [D.datetime(2027, m, d, 12, tzinfo=D.timezone.utc) for m in range(1, 13) for d in (5, 20)]
memo, files = {}, {}
def same(a, b):   # two names of one zone
    for z in (a, b):
        if z not in files: files[z] = open("/usr/share/zoneinfo/" + z, "rb").read()
    return files[a] == files[b]
def rules(z):
    if z not in memo: memo[z] = tuple(t.astimezone(ZoneInfo(z)).utcoffset() for t in when)
    return memo[z]
tf, cells = TimezoneFinder(in_memory=True), collections.defaultdict(collections.Counter)
for r in csv.DictReader(open(src)):
    lat, lon = float(r["lat"]), float(r["lon"])
    if lat < -60: continue   # Antarctica: no official time, the zones of the stations stay
    z = tf.timezone_at(lat=lat, lng=min(lon, 179.9999)); z = OLDER.get(z, z)
    cells[int((lat + 90) * 10 + 1e-6) * 3600 + int((lon + 180) * 10 + 1e-6) % 3600, r["tz"]][z] += 1
pairs, by = [], collections.defaultdict(list)
for (cell, was), n in sorted(cells.items()):
    z = n.most_common(1)[0][0]
    if rules(z) != rules(was) or not (same(z, was) or z.startswith("Etc")): by[was, z].append(cell)
fix = [[a, b, [c - p for c, p in zip(v, [0] + v)]] for (a, b), v in sorted(by.items())]
open(out, "w").write("// Made by tools/zones.py: [zone in the data file, right zone, cells of 0.1 degrees (each as the step from the one before)]\n'use strict';\nconst ZONE_FIXES = " + json.dumps(fix, separators=(",", ":")) + ";\n"
  "let zoneFix = null;\n// the right time zone at a point, given the one in the data file\nfunction zoneAt(lat, lon, tz) {\n"
  "  if (!zoneFix) { zoneFix = new Map(); for (const [a, b, v] of ZONE_FIXES) { let c = 0; for (const d of v) zoneFix.set((c += d) + a, b); } }\n"
  "  return zoneFix.get(Math.floor((lat + 90) * 10 + 1e-6) * 3600 + Math.floor((((lon + 180) % 360 + 360) % 360) * 10 + 1e-6) % 3600 + tz) || tz;\n}\n")
print(len(fix), "pairs", sum(len(v) for v in by.values()), "cells")
