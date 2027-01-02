// Keeps the data file (in the app's private storage) and does the calculations, away from the page.
'use strict';
importScripts('zones.js', 'calc.js', 'data.js', 'names.js', 'widget.js');
const FILE = 'tides.ctd', LIST = 'sites.json',   // the list: CCTBON sites newer than those in the data file
  LIVE = 'https://raw.githubusercontent.com/ruiseabra/tide-app/sites/sites.json';   // the copy of cctbon.org's list, renewed every 6 hours (.github/workflows/sites.yml)
let data = null, now = null;   // now: the place in use, with its long-term numbers
const root = () => navigator.storage.getDirectory();

const jobs = {
  async open() {
    let f; try { f = await (await (await root()).getFileHandle(FILE)).getFile(); } catch (e) { return null; }
    if (!f.size) return null;
    data = await Data.open(f); now = null; await newTypes(); await ghosts(); data.listed = data.head.sitesDate || data.head.built;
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
    const { c, ...show } = p; show.fetch = await fetchAt(p.i); show.season = await seasonAt(p.plat, p.plon); const { sorted, dayLows, ...long } = L;
    show.tz = clock.tz; return { place: show, long, today: Math.floor(clock.local(Date.now() / 1000) / 86400) };
  },
  // the place in use as a text for the Home Screen widget, which counts daytime as the sun down to 5 degrees below the horizon
  widget({ code, name }) {
    if (!data.head.tide) throw new Error('Load the newest data file first, in Settings.');
    const { p, clock, below, kept } = now, L = below === 5 && kept[false] || Calc.longTerm(data.tides, p, clock, 5, data.head.years, false);
    return widgetText({ ...p, tz: clock.tz }, L, data.tides.b, p.code, code, name);
  },
  day({ day, shift, hours }) { return Calc.fieldDay(data.tides, now.p, now.clock, now.L, day, now.below, shift, hours); },
  // the lowest low of each day, some days either side of one, for the calendars
  lows({ day, reach = 17, level }) { return Calc.fieldDay(data.tides, now.p, now.clock, now.L, day, now.below, 0, null, reach, reach, level).days; },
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
    const real = i => !data.ghost.has(i); return { ids: data.ids.filter((_, i) => real(i)), group: group.filter((_, i) => real(i)) };   // (types() leaves out the same ones: its codes go with these)
  },
  // length of coast by tide type, 5 degrees of latitude and continent, for the guide. Points get narrower towards the poles: each counts as the coast expected in it
  async types() {
    const g = await guide(), n = data.ids.length, L = data.head.levels.length, k = LANDS.length, w = new Float64Array(L), band = new Float64Array(L * 36), bands = new Float64Array(36), cont = g && new Float64Array(L * k), conts = new Float64Array(k); let all = 0, doubtful = 0;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(data.ids[i] / 10800), lat = row / 30 - 90, v = coastIn(row), l = data.code[i], b = Math.min(35, Math.floor((lat + 90) / 5 + 1e-9));
      w[l] += v; band[l * 36 + b] += v; bands[b] += v; all += v; if (g) { cont[l * k + g.land[i]] += v; conts[g.land[i]] += v; } if (data.flag[i] & 2) doubtful++;
    }
    return { levels: data.head.levels, codes: data.code.filter((_, i) => !data.ghost.has(i)), w: [...w], band, bands, cont, conts, lands: LANDS, all, doubtful, guide: g && g.text };
  },
  // a coastal point of this group, anywhere, with its numbers
  async guess({ group }) {
    const is = data.head.levels.map(l => l[0] === group), n = data.ids.length; let i; for (let k = 0; k < 1e6; k++) { i = Math.floor(Math.random() * n); if (is[data.code[i]] && !(data.flag[i] & 2) && !data.ghost.has(i)) break; }
    const [lat, lon] = data.pos(i), v = {}; for (const k in data.values) v[k] = data.value(k, i); const p = (await data.places(lat, lon, 40))[0]; return { lat, lon, v, group, code: data.head.levels[data.code[i]], name: p ? `${p.km < 2 ? '' : 'Near '}${p.name}` : '' };
  }
};
// the texts of the guide and the continent of each point (guide.bin, made by tools/guide.py), locked with a key made from the data file; null when it was made for another one
const LANDS = ['Africa', 'Antarctica', 'Asia', 'Europe', 'North America', 'Oceania', 'South America'];
let locked = null;
async function guide() {
  if (locked && locked.of === data) return locked;
  try {
    const r = await fetch('guide.bin'); if (!r.ok) return null; const b = new Uint8Array(await r.arrayBuffer()), key = await lock(data), o = await inflate(new Blob([await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12))])), n = new DataView(o).getUint32(0, true);
    const N = data.ids.length; return locked = { of: data, text: JSON.parse(new TextDecoder().decode(new Uint8Array(o, 4, n))), land: new Uint8Array(o, 4 + n, N), code: new Uint8Array(o, 4 + n + N) };
  } catch (e) { return null; }
}
// the fetch of each coastal point (fetch.bin, made by tools/fetch.py), locked in the same way
let reach = null;
function fetches() {
  if (reach && reach.of === data) return reach.got; const d = data;
  const got = (async () => {
    try {
      const r = await fetch('fetch.bin'); if (!r.ok) throw 0; const b = await r.arrayBuffer(), n = d.ids.length, o = await inflate(new Blob([await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await lock(d), b.slice(12))]));
      return { sector: new Uint8Array(o, 0, 36 * n), mean: new Uint16Array(o, 36 * n, n) };
    } catch (e) { if (reach && reach.of === d) reach = null; return null; }
  })(); reach = { of: d, got }; return got;
}
// points of the tide model around land that isn't there (a reef drawn too large, open ocean, ice long gone): in these places, [south, north, west, east], those without land within 8 km in any direction, by their fetch. They are left out of the map and of the search for the nearest shore
const NOWHERE = [[5.8, 6.8, -163, -162], [-70, -68.5, -20, -18], [-68.5, -67.2, 70, 72], [-50.3, -49.3, 122.7, 123.7], [-67.3, -66.5, 145.6, 146.3]];
async function ghosts() {
  data.ghost = new Set(); const f = await fetches(); if (!f) return; const n = data.ids.length, far = 1 + Math.ceil(254 * Math.log(40) / Math.log(1000));
  for (const [s, e, w, o] of NOWHERE) for (let i = data.first(Math.floor((s + 90) * 30) * 10800); i < n; i++) { const [lat, lon] = data.pos(i); if (lat > e) break; if (lon < w || lon > o) continue; let k = 0; while (k < 36 && f.sector[k * n + i] >= far) k++; if (k === 36) data.ghost.add(i); }
}
// at a point: km by sector of 10 degrees, clockwise from north (200: no land that near), their mean, and the share of the world's coast with a shorter one. {} where there is none, null without the file
async function fetchAt(i) {
  const f = await fetches(); if (!f) return null; const n = data.ids.length, m = f.mean[i]; if (m === 65535) return {}; let less = 0, all = 0, row = -1, w = 0;
  for (let k = 0; k < n; k++) { if (f.mean[k] === 65535) continue; const r = Math.floor(data.ids[k] / 10800); if (r !== row) { row = r; w = coastIn(r); } all += w; if (f.mean[k] < m) less += w; }
  return { km: Array.from({ length: 36 }, (_, s) => { const v = f.sector[s * n + i]; return v === 255 ? 200 : 0.2 * 1000 ** ((v - 1) / 254); }), mean: m / 100, rank: less / all };
}
// the coast expected in a point of this row: points get narrower towards the poles
const coastIn = row => { const c = Math.cos((row / 30 - 90) * Math.PI / 180); return 2 * c / (1 + c); };
// the key made from the header of the data file
const lock = async d => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', await d.blob.slice(8, d.head.start).arrayBuffer()), 'AES-GCM', false, ['decrypt']);
// the usual days of each month at the nearest cells of ERA5 and WAVERYS (season.bin, made by tools/season.py): percent of days with less wind or lower waves than usual there, of days with rain and with sea ice; the usual wind (m/s) and waves (m)
let year = null;
async function seasonAt(lat, lon) {
  if (!year) try { const r = await fetch('season.bin'); if (!r.ok) throw 0; year = await inflate(await r.blob()); } catch (e) { return null; }
  const v = new DataView(year), n = [v.getUint32(0, true), v.getUint32(4, true)], out = {}; let o = 8;
  for (const [k, names] of [[0, ['windCalm', 'wind', 'rain']], [1, ['waveCalm', 'waves', 'ice']]]) {
    const N = n[k], la = new Int16Array(year.slice(o, o + 2 * N)), lo = new Int16Array(year.slice(o + 2 * N, o + 4 * N)), b = new Uint8Array(year, o + 4 * N, 36 * N); let best = 60, j = -1; o += 40 * N;
    for (let i = 0; i < N; i++) { if (Math.abs(la[i] / 100 - lat) > 0.6) continue; const d = kmBetween(lat, lon, la[i] / 100, lo[i] / 100); if (d < best) { best = d; j = i; } }
    names.forEach((q, i) => { out[q] = j < 0 ? null : Array.from({ length: 12 }, (_, m) => { const x = b[(12 * i + m) * N + j]; return x === 255 ? null : i === 1 ? x / 10 : x; }); });
  }
  return out;
}
function useSites(l) { if (l.date >= (data.head.sitesDate || data.head.built)) { data.head.sites = l.sites; data.listed = l.date; } }
function info() { const h = data.head; return { built: h.built, tide: h.tide, listed: data.listed, years: h.years, test: h.test, sites: data.sites(), legend: h.legend, limits: h.limits, colours: h.colours, n: h.n, names: !!h.names, coast: h.coast.map(c => ({ size: c.size, keys: Object.keys(c.tiles) })), mb: Math.round(data.blob.size / 1e6), source: h.source }; }

// tide types newer than those of the data file, when the guide brings them
async function newTypes() { const g = await guide(), t = g && g.text.types; if (!t) return; Object.assign(data.head, { levels: t.levels, legend: t.legend, limits: t.limits }); data.code = Int16Array.from(g.code); }

onmessage = async ({ data: m }) => {
  try { const r = await jobs[m.job](m.arg || {}, x => postMessage({ id: m.id, progress: x })); postMessage({ id: m.id, result: r }); }
  catch (e) { postMessage({ id: m.id, error: String(e && e.message || e) }); }
};
