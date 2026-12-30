"""tools/guide.py tides.ctd guide.json continents.bin app/guide.bin [world_shore_code.csv.gz shore_legend.csv shore_limits.csv]

The texts and rules of the guide to the tide types, with the continent of each coastal point (tools/continents.py), locked with
a key made from the header of the data file: only a phone with that same data file can read them. The tide types are unpublished,
so guide.json stays with the data file, out of this repository. Run again whenever the data file or the texts change.
With the last three (the table of the paper's repository and the tables of tidescape), the tide types themselves are renewed too:
the app takes these instead of those of the data file, which stays as it is (a new one would have to be loaded by hand).
Layout: 12 bytes of nonce, then AES-256-GCM of the deflated: uint32 length of the text, the text (JSON), the continents
(one byte each) and, with new types, the type of each point (uint8, from the list "types.levels" in the text).
"""
import csv, gzip, hashlib, json, os, struct, sys, zlib
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

data, guide, continents, out = sys.argv[1:5]
with open(data, 'rb') as f:
    assert f.read(4) == b'CTD1'; n = struct.unpack('<I', f.read(4))[0]; head = f.read(n)
head_, text, cont, codes = json.loads(head), json.load(open(guide)), open(continents, 'rb').read(), b''
assert len(cont) == head_['n'], 'continents of another data file'
if len(sys.argv) > 5:
    table, legend, limits = sys.argv[5:8]; rows = lambda f: list(csv.DictReader(f))
    with open(data, 'rb') as f:
        o, l, z = head_['sections']['ids']; f.seek(8 + n + o); ids, i = [], 0
        for d in struct.unpack(f'<{head_["n"]}i', zlib.decompress(f.read(l))): i += d; ids.append(i)
    with gzip.open(table, 'rt') as f: at = {int(r['pixel'][1:6]) * 10800 + int(r['pixel'][7:12]): r['code_full'] for r in rows(f)}
    assert set(at) <= set(ids), 'types of other points'
    lost = [i for i in ids if i not in at]; print(len(lost), 'points without a new type keep that of the data file')
    if lost:
        with open(data, 'rb') as f: o, l, z = head_['sections']['code']; f.seek(8 + n + o); own = struct.unpack(f'<{head_["n"]}h', zlib.decompress(f.read(l)))
        own = dict(zip(ids, own)); at.update({i: head_['levels'][own[i]] for i in lost})
    levels = sorted(set(at.values())); assert len(levels) < 256; k = {c: i for i, c in enumerate(levels)}; codes = bytes(k[at[i]] for i in ids)
    text['types'] = dict(levels=levels, legend=rows(open(legend)), limits=[{**r, 'limit': float(r['limit'])} for r in rows(open(limits))])
    known = {(r['trait'], r['letter']) for r in text['types']['legend']}
    for c in levels: assert ('group', c[0]) in known and all(('range', x) in known or ('waves', x) in known for x in c.split('-')[0][1:]), c
text = json.dumps(text, separators=(',', ':'), ensure_ascii=False).encode()
nonce = os.urandom(12)
with open(out, 'wb') as f:
    f.write(nonce + AESGCM(hashlib.sha256(head).digest()).encrypt(nonce, zlib.compress(struct.pack('<I', len(text)) + text + cont + codes, 9), None))
print(os.path.getsize(out), 'bytes')
