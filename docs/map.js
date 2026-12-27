// The map: an offline coastline, coloured by tide type, with the CCTBON sites. Drag, pinch, double tap, tap.
'use strict';
const merc = lat => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const unmerc = y => 90 - 360 * Math.atan(Math.exp((y - 0.5) * 2 * Math.PI)) / Math.PI;

class TideMap {
  constructor(canvas, ask, onTap) {
    Object.assign(this, { canvas, ask, onTap, g: canvas.getContext('2d'), x: 0.47, y: 0.36, z: 1.4, tiles: new Map(), pins: [], sites: [], pointers: new Map(), pick: null, me: null });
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
    this.layer(want);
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
      if (this.z > 5.6 || this.named) { const w = g.measureText(q.label).width, k = this.pick && this.named ? this.screen(this.pick.lon, this.pick.lat) : [-99, -99], o = Math.hypot(x - k[0], y - k[1]) < 14 ? 15 : r + 4, left = this.named && x + o + 4 + w > this.w ? Math.max(4, x - o - w) : x + o, box = [left, y - 8, left + w, y + 8]; if (used.every(u => box[2] < u[0] || box[0] > u[2] || box[3] < u[1] || box[1] > u[3])) { used.push(box); g.lineWidth = 3.5; g.strokeStyle = c('--card'); g.strokeText(q.label, box[0], y); g.fillStyle = c('--ink'); g.fillText(q.label, box[0], y); } }
    }
    if (this.me) { const [x, y] = this.screen(this.me.lon, this.me.lat); g.beginPath(); g.arc(x, y, 7, 0, 7); g.fillStyle = '#0a7cff'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
    if (this.pick) { const [x, y] = this.screen(this.pick.lon, this.pick.lat); g.beginPath(); g.arc(x, y, 10, 0, 7); g.fillStyle = '#f0e68c'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#111'; g.stroke(); }
  }
  count() { if (this.counted !== this.on) { this.counted = this.on; this.many = 0; for (const c of this.codes) this.many += this.on[c]; } return this.many; }
  zoomAt(sx, sy, z) { z = Math.max(this.minZ(), Math.min(13.5, z)); const a = this.scale, b = 256 * 2 ** z, f = 1 / a - 1 / b; this.x += (sx - this.w / 2) * f; this.y += (sy - this.h / 2) * f; this.z = z; this.keep(); }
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
