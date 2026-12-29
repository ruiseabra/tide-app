// The map: an offline coastline, coloured by tide type, with the CCTBON sites. Drag, pinch, double tap, tap.
'use strict';
const merc = lat => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const unmerc = y => 90 - 360 * Math.atan(Math.exp((y - 0.5) * 2 * Math.PI)) / Math.PI;

class TideMap {
  constructor(canvas, ask, onTap) {
    Object.assign(this, { canvas, ask, onTap, g: canvas.getContext('2d'), x: 0.47, y: 0.36, z: 1.4, tiles: new Map(), pins: [], sites: [], pointers: new Map(), pick: null, me: null, atlas: null, places: false, sat: false, pictures: new Map() });
    this.gestures();
  }
  setup(info, pixels) {
    this.coast = info.coast.map(c => ({ size: c.size, keys: new Set(c.keys) })); this.colours = info.colours; this.sites = info.sites; this.tiles.clear();
    this.ids = pixels.ids; const n = this.ids.length; this.px = new Float32Array(n); this.py = new Float32Array(n); this.group = pixels.group;
    const rowY = new Map();
    for (let i = 0; i < n; i++) { const id = this.ids[i], r = Math.floor(id / 10800); let y = rowY.get(r); if (y === undefined) rowY.set(r, y = merc(r / 30 - 90)); this.py[i] = y; this.px[i] = ((id % 10800) / 30 / 360 + 0.5) % 1; }
    this.draw();
  }
  resize() { const r = this.canvas.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); this.w = r.width; this.h = r.height; this.d = d; this.canvas.width = r.width * d; this.canvas.height = r.height * d; this.z = Math.max(this.z, this.minZ()); this.draw(); }
  minZ() { return Math.log2(Math.max(this.w, 300) / 256) - 0.3; }
  get scale() { return 256 * 2 ** this.z; }
  screen(lon, lat) { let dx = lon / 360 + 0.5 - this.x; dx -= Math.round(dx); return [dx * this.scale + this.w / 2, (merc(lat) - this.y) * this.scale + this.h / 2]; }
  world(sx, sy) { return [((this.x + (sx - this.w / 2) / this.scale - 0.5 + 10.5) % 1) * 360 - 180, unmerc(this.y + (sy - this.h / 2) / this.scale)]; }
  go(lat, lon, z) { this.x = lon / 360 + 0.5; this.y = merc(lat); if (z) this.z = z; this.draw(); }
  draw() { if (!this.queued) { this.queued = true; requestAnimationFrame(() => { this.queued = false; this.paint(); }); } }
  tile(level, key) {
    const k = level + '/' + key; let t = this.tiles.get(k);
    if (t) { this.tiles.delete(k); this.tiles.set(k, t); return t; }
    t = { path: null }; this.tiles.set(k, t);
    this.ask('tile', { level, key }).then(r => {
      if (!r) return; const p = new Path2D(); let i = 0;
      for (const n of r.len) { p.moveTo(r.xy[2 * i], r.xy[2 * i + 1]); for (let j = 1; j < n; j++) p.lineTo(r.xy[2 * (i + j)], r.xy[2 * (i + j) + 1]); p.closePath(); i += n; }
      t.path = p; t.x0 = r.x0; t.y0 = r.y0; this.draw();
    }, () => this.tiles.delete(k));
    if (this.tiles.size > 260) this.tiles.delete(this.tiles.keys().next().value);
    return t;
  }
  // borders, countries and cities (atlas.bin, made by tools/atlas.py), read when first shown
  async setPlaces(on) {
    this.places = on; this.draw(); if (!on || this.atlas || this.reading) return; this.reading = true;
    try {
      const r = await fetch('atlas.bin'); if (!r.ok) throw 0; const a = await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).json(), n = a.cities.length;
      const borders = a.borders.map(l => {
        const p = new Float64Array(l.length - 1); let x = 0, y = 0, x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        for (let i = 1; i < l.length; i += 2) { x += l[i]; y += l[i + 1]; const X = p[i - 1] = x / 360000 + 0.5, Y = p[i] = merc(y / 1000); if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
        return { p, x0, x1, y0, y1, open: l[0] === 1 };
      });
      const X = new Float64Array(n), Y = new Float64Array(n), from = new Float32Array(n); a.cities.forEach((c, i) => { X[i] = c[1] / 360 + 0.5; Y[i] = merc(c[2]); from[i] = c[3]; });
      this.atlas = { borders, countries: a.countries, cities: a.cities, X, Y, from }; this.draw();
    } catch (e) { if (this.onFail) this.onFail('places'); } finally { this.reading = false; }
  }
  borders(colour, halo) {
    const g = this.g, s = this.scale, w = this.w / s / 2, h = this.h / s / 2;
    for (const open of [false, true]) {   // (disputed or not settled: dashed)
      g.beginPath(); for (const b of this.atlas.borders) {
        if (b.open !== open || b.y1 < this.y - h || b.y0 > this.y + h) continue;
        for (const turn of [-1, 0, 1]) {
          const o = turn - this.x; if (b.x1 + o < -w || b.x0 + o > w) continue; const p = b.p, n = p.length; let u = -1e9, v = -1e9;
          for (let i = 0; i < n; i += 2) { const x = (p[i] + o) * s + this.w / 2, y = (p[i + 1] - this.y) * s + this.h / 2; if (!i) g.moveTo(x, y); else if (i < n - 2 && Math.abs(x - u) + Math.abs(y - v) < 1.5) continue; else g.lineTo(x, y); u = x; v = y; }
        }
      }
      g.setLineDash(open ? [4, 4] : []); g.lineJoin = 'round'; if (halo) { g.lineWidth = 3; g.strokeStyle = halo; g.stroke(); } g.lineWidth = 1.2; g.strokeStyle = colour; g.stroke();
    }
    g.setLineDash([]);
  }
  // names of countries and cities where they cover neither a site nor each other
  labels(used, ink, soft, halo) {
    const g = this.g, z = this.z, s = this.scale, free = b => used.every(u => b[2] < u[0] || b[0] > u[2] || b[3] < u[1] || b[1] > u[3]), write = (t, x, y, colour) => { g.lineWidth = 3; g.strokeStyle = halo; g.strokeText(t, x, y); g.fillStyle = colour; g.fillText(t, x, y); };
    g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = '700 12px -apple-system, system-ui, sans-serif'; if ('letterSpacing' in g) g.letterSpacing = '0.6px';
    for (const [name, lon, lat, from, to] of this.atlas.countries) {
      if (z < from - 0.4 || z > to + 1) continue; const [x, y] = this.screen(lon, lat); if (x < -60 || y < -10 || x > this.w + 60 || y > this.h + 10) continue;
      const t = name.toUpperCase(), w = g.measureText(t).width, down = [0, 16, -16, 30, -30].find(o => free([x - w / 2 - 3, y + o - 9, x + w / 2 + 3, y + o + 9])); if (down === undefined) continue; used.push([x - w / 2 - 3, y + down - 9, x + w / 2 + 3, y + down + 9]); write(t, x - w / 2, y + down, soft);
    }
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    const { cities, X, Y, from } = this.atlas, h = (this.h / 2 + 10) / s, side = (this.w / 2 + 80) / s;
    for (let i = 0; i < from.length; i++) {
      if (from[i] > z || Math.abs(Y[i] - this.y) > h) continue; let dx = X[i] - this.x; dx -= Math.round(dx); if (Math.abs(dx) > side) continue;
      const x = dx * s + this.w / 2, y = (Y[i] - this.y) * s + this.h / 2, capital = cities[i][4]; g.font = `${capital ? 700 : 500} 12px -apple-system, system-ui, sans-serif`;
      const w = g.measureText(cities[i][0]).width, at = [[6, 0], [-6 - w, 0], [-w / 2, 13], [-w / 2, -13]].find(([a, b]) => free([x + a - 2, y + b - 8, x + a + w + 2, y + b + 8])); if (!at || !free([x - 3, y - 3, x + 3, y + 3])) continue;   // (its name to the right, or else to the left, below or above)
      used.push([x - 3, y - 3, x + 3, y + 3], [x + at[0] - 2, y + at[1] - 8, x + at[0] + w + 2, y + at[1] + 8]);
      g.beginPath(); g.arc(x, y, capital ? 3 : 2.2, 0, 7); g.fillStyle = ink; g.fill(); g.lineWidth = 1.5; g.strokeStyle = halo; g.stroke(); write(cities[i][0], x + at[0], y + at[1], ink);
    }
  }
  // satellite pictures under everything else (Esri, needs internet); the drawn land shows where there are none
  setSatellite(on) { this.sat = on; this.missed = this.came = 0; for (const [k, t] of this.pictures) if (t.bad) this.pictures.delete(k); if (!on) { this.pictures.clear(); if (this.z > this.maxZ()) this.z = this.maxZ(); } this.draw(); }
  maxZ() { return this.sat ? 17 : 13.5; }
  picture(z, x, y, load) {
    const k = z + '/' + x + '/' + y; let t = this.pictures.get(k); if (t && t.bad && performance.now() - t.bad > 20000) { this.pictures.delete(k); t = null; }
    if (t) { this.pictures.delete(k); this.pictures.set(k, t); return t; } if (!load) return null;
    const img = new Image(); t = { img, ok: false, bad: 0 }; this.pictures.set(k, t); img.referrerPolicy = 'no-referrer';
    img.onload = () => { t.ok = true; this.came++; this.draw(); }; img.onerror = () => { t.bad = performance.now(); if (++this.missed === 4 && !this.came && this.sat && this.onFail) this.onFail('satellite'); this.draw(); };
    img.src = ESRI(z, x, y); if (this.pictures.size > 220) this.pictures.delete(this.pictures.keys().next().value); return t;
  }
  pictured() {
    const g = this.g, s = this.scale, d = this.d, z = Math.max(1, Math.min(19, Math.round(this.z + (d > 1.5 ? 1 : 0)))), n = 2 ** z, now = performance.now();
    if (this.z !== this.zWas) { this.zWas = this.z; this.zAt = now; clearTimeout(this.later); this.later = setTimeout(() => this.draw(), 170); } const load = now - this.zAt > 150;   // (nothing is fetched while zooming)
    const left = this.x * n - this.w / 2 / s * n, top = this.y * n - this.h / 2 / s * n, k = s / n * d, X = x => Math.round((x - left) * k), Y = y => Math.round((y - top) * k); g.setTransform(1, 0, 0, 1, 0, 0);
    for (let y = Math.max(0, Math.floor(top)); y <= Math.min(n - 1, Math.floor(top + this.h * d / k)); y++) for (let x = Math.floor(left); x <= Math.floor(left + this.w * d / k); x++) {
      const tx = ((x % n) + n) % n; let ask = load;
      for (let up = 0; up < Math.min(z, 8); up++) {   // the picture, or the part of a coarser one
        const f = 2 ** up, t = this.picture(z - up, Math.floor(tx / f), Math.floor(y / f), ask); if (t && t.ok) { const a = 256 / f; g.drawImage(t.img, (tx % f) * a, (y % f) * a, a, a, X(x), Y(y), X(x + 1) - X(x), Y(y + 1) - Y(y)); break; }
        ask = load && !!(t && t.bad) && up < 6;
      }
    }
    g.setTransform(d, 0, 0, d, 0, 0);
  }
  // tiles of a level in view, as [key, copy of the world]
  inView(level) {
    const { size, keys } = this.coast[level], s = this.scale, x0 = this.x - this.w / 2 / s, x1 = this.x + this.w / 2 / s, a = unmerc(this.y + this.h / 2 / s), b = unmerc(this.y - this.h / 2 / s), out = [], n = 360 / size;
    for (let i = Math.floor(x0 * n); i <= Math.floor(x1 * n); i++) for (let j = Math.floor((a + 90) / size); j <= Math.floor((b + 90) / size); j++) { const k = ((i % n) + n) % n + ',' + j; if (keys.has(k)) out.push([k, Math.floor(i / n)]); }
    return out;
  }
  layer(level) {
    const g = this.g, s = this.scale, d = this.d, wait = [];
    for (const [k, turn] of this.inView(level)) {
      const t = this.tile(level, k); if (!t.path) { wait.push(k); continue; }
      const m = s * d / 1e4; g.setTransform(m, 0, 0, m, ((t.x0 + turn - this.x) * s + this.w / 2) * d, ((t.y0 - this.y) * s + this.h / 2) * d); g.fill(t.path);
    }
    g.setTransform(d, 0, 0, d, 0, 0); return !wait.length;
  }
  paint() {
    if (!this.w || !this.coast) return;
    const g = this.g, css = getComputedStyle(this.look || document.documentElement), c = v => css.getPropertyValue(v).trim(), s = this.scale;
    g.setTransform(this.d, 0, 0, this.d, 0, 0); g.fillStyle = c('--sea'); g.fillRect(0, 0, this.w, this.h); g.fillStyle = c('--land');
    const want = this.z < 4.3 ? 0 : this.z < 7.3 ? 1 : 2, loaded = l => this.inView(l).every(([k]) => { const t = this.tiles.get(l + '/' + k); return t && t.path; });
    if (want && !loaded(want)) this.layer(want === 2 && loaded(1) ? 1 : 0);   // (a coarser coast until the finer one is read)
    this.layer(want); if (this.sat) this.pictured(); const places = this.places && this.atlas; if (places) this.borders(this.sat ? '#ffffffd9' : c('--soft'), this.sat ? '#0006' : '');
    // coastal pixels by tide type
    const size = Math.max(1.6, Math.min(9, s / 10800 * 0.42 + 0.8)), step = this.z < 2.2 ? 9 : this.z < 3.2 ? 5 : this.z < 4.2 ? 2 : 1;
    const y0 = this.y - this.h / 2 / s, y1 = this.y + this.h / 2 / s, find = y => { let a = 0, b = this.py.length; while (a < b) { const m = (a + b) >> 1; if (this.py[m] > y) a = m + 1; else b = m; } return a; };
    const a = find(y1 + 0.001), b = find(y0 - 0.001), by = {}; g.globalAlpha = this.z > 8 ? 0.8 : 1;
    for (let i = a; i < b; i += step) { let dx = this.px[i] - this.x; dx -= Math.round(dx); const x = dx * s + this.w / 2; if (x < -5 || x > this.w + 5) continue; (by[this.on ? 0 : this.group[i]] ||= []).push(x, (this.py[i] - this.y) * s + this.h / 2); }
    if (this.on) {   // (the guide: only some types in colour, over the others in grey; rare ones are all drawn)
      const every = this.z < 3.2 && this.count() > 40000 ? Math.round(this.count() / 40000) + 1 : 1; for (let i = Math.ceil(a / every) * every; i < b; i += every) { if (!this.on[this.codes[i]]) continue; let dx = this.px[i] - this.x; dx -= Math.round(dx); const x = dx * s + this.w / 2; if (x < -5 || x > this.w + 5) continue; (by[this.group[i]] ||= []).push(x, (this.py[i] - this.y) * s + this.h / 2); }
    }
    for (const k in by) { g.fillStyle = k === '0' ? c('--rest') : this.colours[String.fromCharCode(k)] || '#888'; const v = by[k]; if (size < 3) for (let i = 0; i < v.length; i += 2) g.fillRect(v[i] - size / 2, v[i + 1] - size / 2, size, size); else { g.beginPath(); for (let i = 0; i < v.length; i += 2) { g.moveTo(v[i] + size / 2, v[i + 1]); g.arc(v[i], v[i + 1], size / 2, 0, 7); } g.fill(); } }
    g.globalAlpha = 1;
    // CCTBON sites, named once there is room
    const r = this.z < 3 ? 2.6 : this.z < 6 ? 4 : 5.5, used = [];
    g.font = '600 12px -apple-system, system-ui, sans-serif'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const q of this.sites) {
      const [x, y] = this.screen(q.lon, q.lat); if (x < -20 || y < -20 || x > this.w + 20 || y > this.h + 20) continue;
      const inst = q.status === 'installed'; if (!inst && this.z < 3.4) continue;
      g.beginPath(); g.arc(x, y, inst ? r : r * 0.8, 0, 7); g.fillStyle = inst ? c('--ink') : c('--card'); g.fill(); g.lineWidth = 1.5; g.strokeStyle = inst ? c('--card') : c('--ink'); g.stroke();
      if (!this.named && this.z > 5.6) {   // (on a tag, dark for installed sites and light for planned ones, so that they stand out from the names of towns; to the right, or else to the left)
        g.font = '700 13px -apple-system, system-ui, sans-serif'; const w = g.measureText(q.label).width + 12, box = [x + r + 3, x - r - 3 - w].map(a => [a, y - 10, a + w, y + 10]).find(b => used.every(u => b[2] < u[0] || b[0] > u[2] || b[3] < u[1] || b[1] > u[3])); if (!box) continue; used.push(box);
        g.beginPath(); if (g.roundRect) g.roundRect(box[0], box[1], w, 20, 6); else g.rect(box[0], box[1], w, 20); g.fillStyle = inst ? c('--ink') : c('--card'); g.fill(); g.lineWidth = 1.2; g.strokeStyle = inst ? c('--card') : c('--ink'); g.stroke(); g.fillStyle = inst ? c('--card') : c('--ink'); g.fillText(q.label, box[0] + 6, y + 0.5);
      }
      if (this.named) { const w = g.measureText(q.label).width, k = this.pick && this.named ? this.screen(this.pick.lon, this.pick.lat) : [-99, -99], o = Math.hypot(x - k[0], y - k[1]) < 14 ? 15 : r + 4, left = this.named && x + o + 4 + w > this.w ? Math.max(4, x - o - w) : x + o, box = [left, y - 8, left + w, y + 8]; if (used.every(u => box[2] < u[0] || box[0] > u[2] || box[3] < u[1] || box[1] > u[3])) { used.push(box); g.lineWidth = 3.5; g.strokeStyle = c('--card'); g.strokeText(q.label, box[0], y); g.fillStyle = c('--ink'); g.fillText(q.label, box[0], y); } }
    }
    if (places) { for (const q of this.sites) { if (q.status !== 'installed' && this.z < 3.4) continue; const [x, y] = this.screen(q.lon, q.lat); used.push([x - r, y - r, x + r, y + r]); } if (this.pick) { const [x, y] = this.screen(this.pick.lon, this.pick.lat); used.push([x - 12, y - 12, x + 12, y + 12]); } if (this.sat) this.labels(used, '#fff', '#fff', '#000b'); else this.labels(used, c('--soft'), c('--soft'), c('--land')); }
    if (this.me) { const [x, y] = this.screen(this.me.lon, this.me.lat); g.beginPath(); g.arc(x, y, 7, 0, 7); g.fillStyle = '#0a7cff'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
    if (this.pick) { const [x, y] = this.screen(this.pick.lon, this.pick.lat); g.beginPath(); g.arc(x, y, 10, 0, 7); g.fillStyle = '#f0e68c'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#111'; g.stroke(); }
  }
  count() { if (this.counted !== this.on) { this.counted = this.on; this.many = 0; for (const c of this.codes) this.many += this.on[c]; } return this.many; }
  zoomAt(sx, sy, z) { z = Math.max(this.minZ(), Math.min(this.maxZ(), z)); const a = this.scale, b = 256 * 2 ** z, f = 1 / a - 1 / b; this.x += (sx - this.w / 2) * f; this.y += (sy - this.h / 2) * f; this.z = z; this.keep(); }
  keep() { this.x = ((this.x % 1) + 1) % 1; const m = Math.min(0.5, this.h / 2 / this.scale); this.y = Math.max(Math.min(this.y, 1.02 - m), m - 0.02); this.draw(); }
  gestures() {
    const c = this.canvas, P = this.pointers; let start = null, last = 0, lastAt = null, v = [0, 0], moved = false;
    const at = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, at(e)); this.glide = null; v = [0, 0]; if (P.size === 1) { start = at(e); moved = false; } else moved = true; });
    c.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; const p = at(e), o = P.get(e.pointerId);
      if (P.size === 1) { if (!moved && Math.hypot(p[0] - start[0], p[1] - start[1]) < 7) return; moved = true; const dx = p[0] - o[0], dy = p[1] - o[1]; v = [0.6 * v[0] + 0.4 * dx, 0.6 * v[1] + 0.4 * dy]; this.x -= dx / this.scale; this.y -= dy / this.scale; this.keep(); }
      else if (P.size === 2) { const q = [...P].find(([k]) => k !== e.pointerId)[1], d0 = Math.hypot(o[0] - q[0], o[1] - q[1]), d1 = Math.hypot(p[0] - q[0], p[1] - q[1]); this.x -= (p[0] - o[0]) / 2 / this.scale; this.y -= (p[1] - o[1]) / 2 / this.scale; if (d0 > 10) this.zoomAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, this.z + Math.log2(d1 / d0)); }
      P.set(e.pointerId, p);
    });
    const end = e => {
      if (!P.delete(e.pointerId) || P.size) return; const now = performance.now(), p = at(e);
      if (moved) { if (Math.hypot(...v) > 2) { const go = this.glide = () => { if (this.glide !== go) return; v = [v[0] * 0.94, v[1] * 0.94]; this.x -= v[0] / this.scale; this.y -= v[1] / this.scale; this.keep(); if (Math.hypot(...v) > 0.4) requestAnimationFrame(go); }; requestAnimationFrame(go); } return; }
      if (e.type === 'pointercancel') return;
      if (now - last < 300 && lastAt && Math.hypot(p[0] - lastAt[0], p[1] - lastAt[1]) < 30) { clearTimeout(this.tapping); last = 0; this.zoomAt(p[0], p[1], this.z + 1.5); return; }
      last = now; lastAt = p; clearTimeout(this.tapping); this.tapping = setTimeout(() => this.tap(p), 260);
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(...at(e), this.z - e.deltaY / 300); }, { passive: false });
  }
  // a still picture of these places, w x h: resolves once its coast is drawn
  static async still(from, look, w, h, sites, pick) {
    const c = document.createElement('canvas'), m = new TideMap(c, from.ask, () => { }); for (const k of ['coast', 'colours', 'ids', 'px', 'py', 'group']) m[k] = from[k];
    Object.assign(m, { look, w, h, d: 3, sites, pick, named: true }); c.width = 3 * w; c.height = 3 * h; c.style.cssText = `width:${w}px;height:${h}px;display:block`;
    const X = [], Y = []; for (const s of [pick, ...sites]) { let x = (s.lon - pick.lon) / 360; x -= Math.round(x); X.push(x); Y.push(merc(s.lat)); }
    const lo = a => Math.min(...a), hi = a => Math.max(...a); m.x = pick.lon / 360 + 0.5 + (lo(X) + hi(X)) / 2; m.y = (lo(Y) + hi(Y)) / 2; m.z = Math.max(0, Math.min(9.5, Math.log2(Math.min((w - 150) / (hi(X) - lo(X) + 1e-9), (h - 70) / (hi(Y) - lo(Y) + 1e-9)) / 256)));
    const level = m.z < 4.3 ? 0 : m.z < 7.3 ? 1 : 2; for (let i = 0; i < 60; i++) { m.paint(); if (m.inView(level).every(([k]) => { const t = m.tiles.get(level + '/' + k); return t && t.path; })) break; await new Promise(r => setTimeout(r, 50)); }
    m.paint(); m.paint = () => { }; return c;
  }
  tap(p) {
    let best = null, d = 24;
    for (const q of this.sites) { if (q.status !== 'installed' && this.z < 3.4) continue; const s = this.screen(q.lon, q.lat), k = Math.hypot(s[0] - p[0], s[1] - p[1]); if (k < d) { d = k; best = q; } }
    if (best) return this.onTap({ site: best });
    const [lon, lat] = this.world(...p); this.onTap({ lat, lon });
  }
}
