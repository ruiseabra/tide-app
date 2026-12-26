"""The list of CCTBON sites that the app gets with Settings (the gear), CCTBON sites, Update: docs/sites.json, a copy of the
   public registry on cctbon.org. python3 tools/sites.py cctbon_sites.csv docs/sites.json
   (cctbon_sites.csv: from the package tidescape, data-raw/cctbon_sites.R)"""
import sys, csv, json, datetime
src, out = sys.argv[1:3]
sites = [dict(r, lat=float(r["lat"]), lon=float(r["lon"])) for r in csv.DictReader(open(src, encoding="utf8"))]
json.dump(dict(type="cctbon-sites", date=str(datetime.date.today()), sites=sites), open(out, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
print(out, len(sites), "sites")
