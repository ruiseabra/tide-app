"""tools/fetch.py tides.ctd world_fetch.csv.gz world_fetch_36.bin.xz app/fetch.bin

The fetch of each coastal point (distance over water to the nearest land, up to 200 km), from the paper's repository
(scripts/18_fetch.R there): 36 sectors of 10 degrees, each the mean of 10 rays, against OpenStreetMap's land (ODbL). Locked with
the same key as the guide (tools/guide.py), as it is unpublished too, and in the order of the points of the data file.
Layout: 12 bytes of nonce, then AES-256-GCM of the deflated: the sectors (36 x n bytes, sector by sector from north, clockwise:
0 none, else 0.2 km x 1000^((v-1)/254), 255: 200 km, no land met), the means (n uint16, in 10 m, 65535: none).
"""
import csv, gzip, hashlib, json, lzma, os, struct, sys, zlib
import numpy as np
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

data, table, sectors, out = sys.argv[1:5]
with open(data, 'rb') as f:
    assert f.read(4) == b'CTD1'; k = struct.unpack('<I', f.read(4))[0]; head = f.read(k); h = json.loads(head)
    o, l, _ = h['sections']['ids']; f.seek(8 + k + o); ids = np.cumsum(np.frombuffer(zlib.decompress(f.read(l)), '<i4'))
rows = list(csv.DictReader(gzip.open(table, 'rt'))); n = len(rows); num = lambda k: np.array([float(r[k]) if r[k] != 'NA' else np.nan for r in rows])
pix = np.array([int(r['pixel'][1:6]) * 10800 + int(r['pixel'][7:12]) for r in rows]); order = np.argsort(pix); at = order[np.minimum(np.searchsorted(pix[order], ids), n - 1)]
gone = pix[at] != ids; print(gone.sum(), 'points without a row: no fetch'); assert gone.sum() < 100
q = np.frombuffer(lzma.open(sectors).read(), 'u1').reshape(36, n); mean, open_, lo, hi, wide = (num('fetch_' + k) if k != 'wide' else num('open_sector_deg') for k in ('mean', 'open_share', 'min', 'max', 'wide'))
# the two files have to tell the same
km = np.where(q == 0, np.nan, 0.2 * 1000 ** ((q.astype(float) - 1) / 254)); ok = ~np.isnan(mean)
assert np.array_equal(ok, (q > 0).all(0)) and np.array_equal(~ok, (q == 0).all(0)), 'gaps differ'
km = km[:, ok]; print(n, 'points,', (~ok).sum(), 'without fetch'); assert np.abs((q == 255).sum(0)[ok] / 36 - open_[ok]).max() < 6e-4, 'open sectors differ'
for a, b, s in ((km.mean(0), mean, 'mean'), (km.min(0), lo, 'min'), (km.max(0), hi, 'max')): e = np.abs(a / np.maximum(b[ok], 0.2) - 1).max(); print(s, 'largest difference', round(100 * e, 2), '%'); assert e < 0.028, s   # (over 197 km but not open: stored as 194)
m = np.where(ok, np.round(np.nan_to_num(mean) * 100), 65535).astype('<u2')
q, m = q[:, at], m[at]; q[:, gone] = 0; m[gone] = 65535
body = zlib.compress(q.tobytes() + m.tobytes(), 9); nonce = os.urandom(12)
with open(out, 'wb') as f: f.write(nonce + AESGCM(hashlib.sha256(head).digest()).encrypt(nonce, body, None))
print(os.path.getsize(out), 'bytes')
