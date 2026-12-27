"""The list of CCTBON sites that the app gets with Settings (the gear), CCTBON sites, Update: a copy of the public registry of
   cctbon.org, with the installation date and the last download from the public page of each installed site.
   python3 tools/sites.py sites.json   (brings the file up to date; run by .github/workflows/sites.yml)
   It only reads public pages: the registry once, and the page of a site only when the site is new or was visited again."""
import sys, re, json, time, datetime, urllib.request
URL, out = "https://www.cctbon.org/", sys.argv[1]
def get(path):
    for k in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(URL + path, headers={"User-Agent": "Mozilla/5.0 (compatible; field-tides-site-list)"}), timeout=30) as r: return r.read().decode("utf8")
        except OSError as e: err = e; time.sleep(3 * (k + 1))
    sys.exit(f"No answer from {URL}{path}: {err}")
def zone(lat, lon):
    from timezonefinder import TimezoneFinder
    z = TimezoneFinder().timezone_at(lat=lat, lng=lon); return {"America/Coyhaique": "America/Punta_Arenas", "America/Nuuk": "America/Godthab"}.get(z, z)   # (names that older phones know)
try: old = json.load(open(out, encoding="utf8"))
except FileNotFoundError: old = {"sites": []}
before = {s["site"]: s for s in old["sites"]}
h = get("registry").replace('"])</script><script>self.__next_f.push([1,"', "").replace('\\"', '"').replace('\\\\"', '\\"')   # the data come in pieces
sites, slugs = {}, {}
for m in re.finditer(r'\{(?:"id":"[^"]*",)?"slug":"', h):
    try: r, _ = json.JSONDecoder().raw_decode(h, m.start())
    except ValueError: continue
    if not (r.get("name") and r.get("status") and isinstance(r.get("lat"), (int, float)) and isinstance(r.get("lon"), (int, float))): continue
    if r["status"] != "installed" or not r.get("code"): continue
    c = r["code"]; slugs[c] = r["slug"]
    sites.setdefault(c, dict(site=c, label=r["name"], country=r.get("country") or "", status=r["status"], lat=r["lat"], lon=r["lon"], **({"visited": r["lastVisitedOn"]} if r.get("lastVisitedOn") else {})))
n = len(sites); had = sum(s["status"] == "installed" for s in before.values())
if n < 250 or n < 0.95 * had: sys.exit(f"The registry looks incomplete ({n} installed sites, before {had}). Nothing was changed.")
read = 0
for c, s in sites.items():
    b = before.get(c, {}); s["tz"] = b["tz"] if b and (b["lat"], b["lon"]) == (s["lat"], s["lon"]) else zone(s["lat"], s["lon"])
    if b.get("since") and b.get("visited") == s.get("visited"): s.update({k: b[k] for k in ("since", "last") if k in b}); continue
    t = re.sub(r"<script.*?</script>|<style.*?</style>", "", get("sites/" + slugs[c]), flags=re.S); t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t)); read += 1; time.sleep(0.2)
    for k, name in (("since", "Installation"), ("last", "Last download")):
        d = re.search(name + r" (\d{4}-\d\d-\d\d)", t)
        if d: s[k] = d[1]
# the plain registry page has the installed sites only: the planned ones stay as they were, until they are installed
sites.update({c: s for c, s in before.items() if s["status"] != "installed" and c not in slugs.values()})
new = dict(type="cctbon-sites", date=str(datetime.datetime.now(datetime.timezone.utc).date()), sites=[sites[c] for c in sorted(sites)])
json.dump(new, open(out, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
print(len(sites), "sites,", n, "installed;", read, "site pages read; new:", [c for c in sites if c not in before], "gone:", [c for c in before if c not in sites])
