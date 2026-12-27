"""tools/guide.py tides.ctd guide.json continents.bin app/guide.bin

The texts and rules of the guide to the tide types, with the continent of each coastal point (tools/continents.py), locked with
a key made from the header of the data file: only a phone with that same data file can read them. The tide types are unpublished,
so guide.json stays with the data file, out of this repository. Run again whenever the data file or the texts change.
Layout: 12 bytes of nonce, then AES-256-GCM of the deflated: uint32 length of the text, the text (JSON), the continents.
"""
import hashlib, json, os, struct, sys, zlib
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

data, guide, continents, out = sys.argv[1:5]
with open(data, 'rb') as f:
    assert f.read(4) == b'CTD1'; n = struct.unpack('<I', f.read(4))[0]; head = f.read(n)
text = json.dumps(json.load(open(guide)), separators=(',', ':'), ensure_ascii=False).encode(); cont = open(continents, 'rb').read()
assert len(cont) == json.loads(head)['n'], 'continents of another data file'
nonce = os.urandom(12)
with open(out, 'wb') as f:
    f.write(nonce + AESGCM(hashlib.sha256(head).digest()).encrypt(nonce, zlib.compress(struct.pack('<I', len(text)) + text + cont, 9), None))
print(os.path.getsize(out), 'bytes')
