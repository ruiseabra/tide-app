// Keeps the data file (in the app's private storage) and does the calculations, away from the page.
'use strict';
importScripts('zones.js', 'calc.js', 'data.js', 'names.js');
const FILE = 'tides.ctd', LIST = 'sites.json',   // the list: CCTBON sites newer than those in the data file
  LIVE = 'https://raw.githubusercontent.com/ruiseabra/tide-app/sites/sites.json';   // the copy of cctbon.org's list, renewed every 6 hours (.github/workflows/sites.yml)
let data = null, now = null;   // now: the place in use, with its long-term numbers
const root = () => navigator.storage.getDirectory();

const jobs = {
  async open() {
    let f; try { f = await (await (await root()).getFileHandle(FILE)).getFile(); } catch (e) { return null; }
    if (!f.size) return null;
    data = await Data.open(f); now = null; data.listed = data.head.built;
    try { useSites(JSON.parse(await (await (await (await root()).getFileHandle(LIST)).getFile()).text())); } catch (e) { /* no newer list */ }
    return info();
  },
  async load({ file }, tell) {
    const head = await readHeader(file), dir = await root(), tmp = await dir.getFileHandle(FILE, { create: true });
    const w = await tmp.createSyncAccessHandle();
    try {
      w.truncate(0); const part = 4 << 20;
      for (let o = 0; o < file.size; o += part) {   // (the first 4 bytes last: a copy cut short is never taken for good)
        const b = new Uint8Array(await file.slice(o, o + part).arrayBuffer()); if (!o) b.fill(0, 0, 4);
        w.write(b, { at: o }); tell(Math.min(1, (o + part) / file.size));
      }
      w.write(new Uint8Array(await file.slice(0, 4).arrayBuffer()), { at: 0 }); w.flush();
    } catch (e) { w.truncate(0); throw e; } finally { w.close(); }
    return jobs.open();
  },
  // the newest list of CCTBON sites (cctbon.org's public registry; its pages can't be read from another web app, so a copy is kept: the live one, or the one beside the app)
  async sites() {
    let t, l; const get = async (u, more) => { const r = await fetch(u, { cache: 'no-store', ...more }); if (!r.ok) throw 0; return r.text(); };
    try { t = await get(LIVE, { signal: AbortSignal.timeout(8000) }).catch(() => get(LIST)); } catch (e) { throw new Error('Couldn\u2019t get the list of sites. It needs internet.'); }
    try { l = JSON.parse(t); } catch (e) { l = null; }
    if (!l || l.type !== 'cctbon-sites' || !Array.isArray(l.sites) || l.sites.length < 100 || !l.sites.every(s => s.site && s.label && Number.isFinite(s.lat) && Number.isFinite(s.lon))) throw new Error('The list of sites came damaged. Nothing was changed.');
    if (l.date < data.listed) return { info: info(), fresh: [] };
    const had = new Set(data.head.sites.filter(s => s.status === 'installed').map(s => s.site)), w = await (await (await root()).getFileHandle(LIST, { create: true })).createSyncAccessHandle(); try { w.truncate(0); w.write(new TextEncoder().encode(t), { at: 0 }); w.flush(); } finally { w.close(); }
    useSites(l); return { info: info(), fresh: l.sites.filter(s => s.status === 'installed' && !had.has(s.site)).map(s => s.label) };
  },
  // any: all low tides count, not only those of daytime; what was calculated for the same place is kept
  async place({ q, below, any }) {
    const p = await data.place(q); if (!p) return null;
    const key = [p.lat, p.lon, p.tz, below].join(), kept = now && now.key === key ? now.kept : {}, clock = new Calc.Clock(p.tz), L = kept[any] ||= Calc.longTerm(data.tides, p, clock, below, data.head.years, any);
    now = { p, clock, L, below, key, kept };
    const { c, ...show } = p, { sorted, dayLows, ...long } = L;
    show.tz = clock.tz; return { place: show, long, today: Math.floor(clock.local(Date.now() / 1000) / 86400) };
  },
  day({ day, shift, hours }) { return Calc.fieldDay(data.tides, now.p, now.clock, now.L, day, now.below, shift, hours); },
  near({ lat, lon }) {
    const r = data.near(lat, lon, 60, 1)[0]; if (!r) return null;
    const [plat, plon] = data.pos(r[1]); return { km: r[0], lat: plat, lon: plon, code: data.head.levels[data.code[r[1]]] };
  },
  // where a tap on the map goes: the shore nearest to it (reach: km), and the tide data there
  async shore({ lat, lon, reach = 60 }) {
    const n = data.near(lat, lon, Math.max(reach, 5), 1)[0]; if (!n) return null; let s = null;
    if (n[0] <= 60) s = await data.shore(lat, lon, n[0] + 8); else { const [a, o] = data.pos(n[1]); s = await data.shore(a, o, 12); }
    if (!s) { const [a, o] = data.pos(n[1]); s = { lat: a, lon: o }; } return { lat: s.lat, lon: s.lon, km: kmBetween(lat, lon, s.lat, s.lon) };
  },
  async names({ lat, lon, label, taken }) {
    let p = await data.places(lat, lon); if (!p.length) p = await data.places(lat, lon, 60);
    return suggestNames(p, data.head.sites.filter(s => s.status === 'installed').map(s => s.site).concat(taken), label);
  },
  tile({ level, key }) { return data.tile(level, key); },
  // coastal pixels with the letter of their main tide type, for the map
  pixels() {
    const n = data.ids.length, g = data.head.levels.map(l => l.charCodeAt(0)), group = new Uint8Array(n); for (let i = 0; i < n; i++) group[i] = g[data.code[i]];
    return { ids: data.ids.slice(), group };
  }
};
function useSites(l) { if (l.date >= data.head.built) { data.head.sites = l.sites; data.listed = l.date; } }
function info() { const h = data.head; return { built: h.built, listed: data.listed, years: h.years, test: h.test, sites: data.sites(), legend: h.legend, limits: h.limits, colours: h.colours, n: h.n, names: !!h.names, coast: h.coast.map(c => ({ size: c.size, keys: Object.keys(c.tiles) })), mb: Math.round(data.blob.size / 1e6), source: h.source }; }

onmessage = async ({ data: m }) => {
  try { const r = await jobs[m.job](m.arg || {}, x => postMessage({ id: m.id, progress: x })); postMessage({ id: m.id, result: r }); }
  catch (e) { postMessage({ id: m.id, error: String(e && e.message || e) }); }
};
