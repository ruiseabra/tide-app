// The data file (tides.ctd, made by tools/pack.py): one header and compressed sections, read when needed.
'use strict';
const inflate = async (blob) => new Response(blob.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
const kmBetween = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(x))); };

async function readHeader(blob) {
  const a = await blob.slice(0, 8).arrayBuffer(), v = new DataView(a);
  if (a.byteLength < 8 || String.fromCharCode(...new Uint8Array(a, 0, 4)) !== 'CTD1') throw new Error('This is not the data file of this app (tides.ctd).');
  const n = v.getUint32(4, true), head = JSON.parse(await blob.slice(8, 8 + n).text());
  head.start = 8 + n;
  if (blob.size !== head.start + head.size) throw new Error('The data file is incomplete. Download it again.');
  return head;
}

class Data {
  static async open(blob) {
    const d = new Data(); d.blob = blob; d.head = await readHeader(blob);
    const h = d.head, vals = Object.keys(h.scale), names = ['ids', 'code', 'tz', 'flag', 'wkey', 'weather', 'basisR', 'basisF', 'basisE', ...vals];
    const raw = Object.fromEntries(await Promise.all(names.map(async k => [k, await d.section(k)])));
    const ids = new Int32Array(raw.ids); for (let i = 1; i < ids.length; i++) ids[i] += ids[i - 1];
    Object.assign(d, { ids, code: new Int16Array(raw.code), tz: new Int16Array(raw.tz), flag: new Uint8Array(raw.flag), wkey: new Int32Array(raw.wkey), weather: new Int16Array(raw.weather), values: {} });
    for (const k of vals) d.values[k] = new Int16Array(raw[k]);
    d.tides = new Calc.Tides(h.basis, new Float32Array(raw.basisR), new Float32Array(raw.basisF), new Int16Array(raw.basisE));
    return d;
  }
  async section(k) { const [o, n, z] = this.head.sections[k], b = this.blob.slice(this.head.start + o, this.head.start + o + n); return z ? inflate(b) : b.arrayBuffer(); }
  pos(i) { const id = this.ids[i], lon = (id % 10800) / 30; return [Math.floor(id / 10800) / 30 - 90, lon > 180 ? lon - 360 : lon]; }
  first(id) { let a = 0, b = this.ids.length; while (a < b) { const m = (a + b) >> 1; if (this.ids[m] < id) a = m + 1; else b = m; } return a; }
  // the nearest coastal pixels to a point, nearest first
  near(lat, lon, km, n = 8) {
    const d = km / 111 + 0.04, a = this.first(Math.floor((lat - d + 90) * 30) * 10800), b = this.first(Math.ceil((lat + d + 90) * 30) * 10800), out = [];
    for (let i = a; i < b; i++) { if (this.ghost && this.ghost.has(i)) continue; const p = this.pos(i), k = kmBetween(lat, lon, p[0], p[1]); if (k <= km) out.push([k, i]); }
    return out.sort((x, y) => x[0] - y[0]).slice(0, n);
  }
  value(k, i) { const v = this.values[k][i]; return v === -32768 ? null : v / this.head.scale[k]; }
  async constants(i) {
    const K = this.head.basis.names.length, o = this.head.start + this.head.sections.const[0] + i * K * 4;
    const v = new Int16Array(await this.blob.slice(o, o + K * 4).arrayBuffer()); if (v[0] === -32768) return null;
    return Float64Array.from(v, (x, j) => x === -32768 ? 0 : x * this.head.basis.scale[j >> 1]);
  }
  // everything about the coast at a point: its pixel, tide constants, tide type and usual weather
  async place(q) {
    for (const [km, i] of this.near(q.lat, q.lon, 60)) {
      const c = await this.constants(i); if (!c) continue;
      const [plat, plon] = this.pos(i), code = this.head.levels[this.code[i]], v = {}; for (const k in this.values) v[k] = this.value(k, i);
      return { ...q, i, km, plat, plon, c, code, v, doubtful: (this.flag[i] & 2) > 0, tz: zoneAt(plat, plon, q.tz || this.head.tz[this.tz[i]]), weather: this.weatherAt(plat, plon) };
    }
    return null;
  }
  weatherAt(lat, lon) {
    let best = 60, j = -1; const n = this.wkey.length;
    for (let i = 0; i < n; i++) { const la = Math.floor(this.wkey[i] / 1440) / 4 - 90; if (Math.abs(la - lat) > 0.6) continue; const lo = (this.wkey[i] % 1440) / 4, k = kmBetween(lat, lon, la, lo); if (k < best) { best = k; j = i; } }
    if (j < 0) return null;
    const f = k => { const v = this.weather[this.head.weather.indexOf(k) * n + j]; return v === -32768 ? null : v / 10; };
    return { air: Array.from({ length: 12 }, (_, m) => f('t' + String(m + 1).padStart(2, '0'))), wind: f('wind_p50'), windy: f('wind_p90'), waves: f('hs'), calm: f('hs_min'), rough: f('hs_max') };
  }
  // CCTBON sites with their tide types
  sites() {
    return this.head.sites.map(s => { const p = this.near(s.lat, s.lon, 10, 1)[0]; return { ...s, code: p ? this.head.levels[this.code[p[1]]] : null, range: p ? this.value('range', p[1]) : null }; });
  }
  // names of places within some km of a point (GeoNames), nearest first
  async places(lat, lon, km = 15) {
    const N = this.head.names, out = []; if (!N) return out; const d = km / 111, e = Math.min(180, d / Math.max(0.05, Math.cos(lat * Math.PI / 180)));
    for (let y = Math.floor(lat - d + 90); y <= Math.floor(lat + d + 90); y++) for (let x = Math.floor(lon - e + 180); x <= Math.floor(lon + e + 180); x++) {
      const X = (x + 360) % 360, t = N.tiles[X + ',' + y]; if (!t) continue; const o = this.head.start + this.head.sections.names[0] + t[0], b = await inflate(this.blob.slice(o, o + t[1]));
      const m = new DataView(b).getUint32(0, true), la = new Uint16Array(b.slice(4, 4 + 2 * m)), lo = new Uint16Array(b.slice(4 + 2 * m, 4 + 4 * m)), kc = new Uint8Array(b, 4 + 4 * m, 2 * m), name = new TextDecoder().decode(new Uint8Array(b, 4 + 6 * m)).split('\n');
      for (let i = 0; i < m; i++) { const k = kmBetween(lat, lon, y - 90 + la[i] / 65535, X - 180 + lo[i] / 65535); if (k <= km) out.push({ name: name[i], km: k, kind: kc[i], country: N.countries[kc[m + i]] }); }
    }
    return out.sort((a, b) => a.km - b.km);
  }
  // a tile of the coastline: rings as map coordinates (0-1, from the top left of the world), from the tile's corner
  async tile(level, key) {
    const r = await this.rings(level, key); if (!r) return null; const { len, q, size } = r, xy = new Float32Array(q.length);
    const [ix, iy] = key.split(',').map(Number), x0 = ix * size / 360, y0 = mercY(Math.min(85, (iy + 1) * size - 90));
    for (let i = 0; i < q.length; i += 2) { xy[i] = ((q[i] + 30000) / 60000 * size / 360) * 1e4; xy[i + 1] = (mercY((q[i + 1] + 30000) / 60000 * size + iy * size - 90) - y0) * 1e4; }
    return { len, xy, x0, y0 };
  }
  // the same, as stored: -30000 to 30000 across the tile
  async rings(level, key) {
    const { size, tiles } = this.head.coast[level], e = tiles[key]; if (!e) return null;
    const o = this.head.start + this.head.sections.coast[0] + e[0], b = await inflate(this.blob.slice(o, o + e[1]));
    const n = new DataView(b).getUint32(0, true), len = new Uint32Array(b.slice(4, 4 + 4 * n)), N = len.reduce((p, v) => p + v, 0);
    const dx = new Int16Array(b.slice(4 + 4 * n, 4 + 4 * n + 2 * N)), dy = new Int16Array(b.slice(4 + 4 * n + 2 * N)), q = new Int16Array(2 * N); let i = 0;
    for (const m of len) { let x = 0, y = 0; for (let k = 0; k < m; k++, i++) { x = (x + dx[i]) << 16 >> 16; y = (y + dy[i]) << 16 >> 16; q[2 * i] = x; q[2 * i + 1] = y; } }
    return { len, q, size };
  }
  // the nearest point of the coastline within some km: { lat, lon, km }, or null
  async shore(lat, lon, km) {
    const { size } = this.head.coast[2], cos = Math.max(0.02, Math.cos(lat * Math.PI / 180)), K = 111.195, d = km / K, e = Math.min(180, d / cos), n = 360 / size; let best = km, at = null;
    for (let iy = Math.floor((lat - d + 90) / size); iy <= Math.floor((lat + d + 90) / size); iy++) for (let ix = Math.floor((lon - e + 180) / size); ix <= Math.floor((lon + e + 180) / size); ix++) {
      const r = await this.rings(2, ((ix % n) + n) % n + ',' + iy); if (!r) continue; const { len, q } = r, u = size / 60000, X = i => (((q[i] + 30000) * u + ix * size - 180) - lon) * cos * K, Y = i => (((q[i + 1] + 30000) * u + iy * size - 90) - lat) * K; let o = 0;
      for (const m of len) {
        for (let j = 0; j < m; j++) {
          const a = 2 * (o + j), b = 2 * (o + (j + 1) % m); if ((Math.abs(q[a]) > 30050 && q[a] === q[b]) || (Math.abs(q[a + 1]) > 30050 && q[a + 1] === q[b + 1])) continue;   // (where the tile was cut, not a coast)
          const ax = X(a), ay = Y(a), bx = X(b) - ax, by = Y(b) - ay, l = bx * bx + by * by, t = l ? Math.max(0, Math.min(1, -(ax * bx + ay * by) / l)) : 0, x = ax + t * bx, y = ay + t * by, k = Math.hypot(x, y);
          if (k < best) { best = k; at = { lat: lat + y / K, lon: ((lon + x / K / cos + 540) % 360) - 180, km: k }; }
        }
        o += m;
      }
    }
    return at;
  }
}
const mercY = lat => { const s = Math.sin(Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
if (typeof module !== 'undefined') { module.exports = { Data, kmBetween, mercY }; }
