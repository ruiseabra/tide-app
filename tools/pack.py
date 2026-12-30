"""Packs everything the app needs into one private file (tides.ctd).
Layout: "CTD1", uint32 length of the header, JSON header, then the sections. Never publish the result:
it holds FES2022b constants and unpublished tide types."""
import sys, json, zlib, struct, numpy as np, os, datetime
lay, basis, coast, const, out = sys.argv[1:6]
meta = json.load(open(f"{lay}/meta.json"))
if len(sys.argv) > 6: l = json.load(open(sys.argv[6])); meta.update(sites=l["sites"], sitesDate=l["date"])   # docs/sites.json, newer than the package's list
b = json.load(open(f"{basis}/basis.json"))
ids = np.fromfile(f"{lay}/id", "<i4"); n = len(ids)
cj = json.load(open(f"{const}/constants.json")); names = cj.get("constituents") or cj["names"]; K = len(names)
cid = np.fromfile(f"{const}/ids.bin", "<i4"); assert np.array_equal(cid, ids), "constants for other pixels"
C = np.fromfile(f"{const}/constants.bin", "<i2").reshape(K, 2, n)
order = [names.index(k) for k in b["names"]]
C = C[order].transpose(2, 0, 1)                       # by pixel, so that one place is one short read
b["scale"] = [cj["scale"][i] for i in order]
S = []
def add(name, data, packed=True):
    data = data if isinstance(data, bytes) else data.tobytes()
    S.append((name, zlib.compress(data, 9) if packed else data, packed))
add("ids", np.diff(ids, prepend=0).astype("<i4"))
for v in ["code", "tz", "flag"] + list(meta["scale"]): add(v, open(f"{lay}/{v}", "rb").read())
add("wkey", open(f"{lay}/wkey", "rb").read())
add("weather", b"".join(open(f"{lay}/w_{k}", "rb").read() for k in meta["weather"]))
for v in "RFE": add("basis" + v, open(f"{basis}/basis{v}.bin", "rb").read())
add("const", C.astype("<i2"), False)
if os.path.exists(f"{coast}/names.bin"): add("names", open(f"{coast}/names.bin", "rb").read(), False); meta["names"] = json.load(open(f"{coast}/names.json"))
add("coast", open(f"{coast}/coast.bin", "rb").read(), False)
sec, pos = {}, 0
for k, d, p in S: sec[k] = [pos, len(d), int(p)]; pos += len(d)
# (tide: the ocean tide alone, relative to the shore, which moves with the load tide; earlier files have ocean + load and no such word)
head = json.dumps(dict(version=1, tide="ocean", built=str(datetime.date.today()), test=cj.get("test", False), n=n, sections=sec, size=pos, basis=b, coast=json.load(open(f"{coast}/coast.json")), **meta), separators=(",", ":")).encode()
with open(out, "wb") as f:
    f.write(b"CTD1" + struct.pack("<I", len(head)) + head)
    for _, d, _ in S: f.write(d)
print(out, round(os.path.getsize(out) / 1e6, 1), "MB; header", round(len(head) / 1e3), "kB")
