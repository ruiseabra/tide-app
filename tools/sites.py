"""The list of CCTBON sites as a small file for the app (Site, Settings, CCTBON sites, Update), without a new tides.ctd.
   python3 tools/sites.py cctbon_sites.csv out.json
   cctbon_sites.csv: from the package tidescape (data-raw/cctbon_sites.R, from cctbon.org)."""
import sys, csv, json, datetime
src, out = sys.argv[1:3]
sites = [dict(r, lat=float(r["lat"]), lon=float(r["lon"])) for r in csv.DictReader(open(src, encoding="utf8"))]
json.dump(dict(type="cctbon-sites", date=str(datetime.date.today()), sites=sites), open(out, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
print(out, len(sites), "sites")
