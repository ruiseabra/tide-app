"""Since when CCTBON sites are monitored: python3 tools/since.py since.csv   (then tools/sites.py puts it in docs/sites.json)
   From the public page of each installed site on cctbon.org: the installation date and the last download of its loggers."""
import sys, re, csv, subprocess, time, concurrent.futures
URL = "https://www.cctbon.org/"
def get(path):
    for _ in range(3):
        h = subprocess.run(["curl", "-sL", "--max-time", "20", "-w", "\n%{http_code}", URL + path], capture_output=True, text=True).stdout
        if h.endswith("200"): return h
        time.sleep(2)
    sys.exit("No answer from " + URL + path)
r = get("registry").replace('"])</script><script>self.__next_f.push([1,"', "").replace('\\"', '"')
slug = {c: s for s, c, st in re.findall(r'"slug":"([^"]+)","code":"([^"]+)","name":"[^"]*","subsets":\[[^\]]*\],"status":"([^"]+)"', r) if st == "installed"}
def one(c):
    t = re.sub(r"<script.*?</script>|<style.*?</style>", "", get("sites/" + slug[c]), flags=re.S); t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t))
    if f" {c} " not in t: sys.exit("Not the page of " + c)
    day = lambda k: (re.search(k + r" (\d{4}-\d\d-\d\d)", t) or ["", ""])[1]
    return c, day("Installation"), day("Last download")
with concurrent.futures.ThreadPoolExecutor(5) as e: rows = sorted(e.map(one, slug))
if len(rows) < 250 or sum(1 for x in rows if x[1]) < 0.9 * len(rows): sys.exit(f"Too few dates: have the pages changed? ({len(rows)} sites)")
csv.writer(open(sys.argv[1], "w", newline="")).writerows([("site", "since", "last"), *rows])
print(sys.argv[1], len(rows), "sites, no date:", [x[0] for x in rows if not x[1]])
