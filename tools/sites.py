"""The list of CCTBON sites as a small file for the app (Site, Settings, CCTBON sites, Update), without a new tides.ctd.
   python3 tools/sites.py cctbon_sites.csv out.json [planned.csv]
   cctbon_sites.csv: from the package tidescape (data-raw/cctbon_sites.R, from cctbon.org). planned.csv (optional): columns
   site,code with the codes set aside for planned sites (site: as in cctbon_sites.csv, or the site's name). Private: not for this repo."""
import sys, csv, json, datetime, re
src, out = sys.argv[1:3]
sites = [dict(r, lat=float(r["lat"]), lon=float(r["lon"])) for r in csv.DictReader(open(src, encoding="utf8"))]
if len(sys.argv) > 3:
    plan = {k: s for s in sites if s["status"] == "planned" for k in (s["site"], s["label"])}
    for r in csv.DictReader(open(sys.argv[3], encoding="utf-8-sig")):
        c = r["code"].strip().lower(); s = plan.get(r["site"].strip())
        if s is None: print("not a planned site:", r["site"]); continue
        if not re.fullmatch(r"[a-z]{2}[a-z0-9]{3}", c): print("not a code:", r["site"], c); continue
        s["hold"] = c
json.dump(dict(type="cctbon-sites", date=str(datetime.date.today()), sites=sites), open(out, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
print(out, len(sites), "sites,", sum("hold" in s for s in sites), "planned with a code")
