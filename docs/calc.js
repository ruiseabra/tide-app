// Tides and everything derived from them. No page code here: it runs in the worker (worker.js) and in node (tests).
// Times are seconds since 1970-01-01 UTC, heights are metres from mean sea level. "local" times are
// clock times written as if they were UTC. The rules are those of the R package tidescape.
'use strict';
const DAY = 86400, RAD = Math.PI / 180;
const M_PER_HPA = 100 / (1025 * 9.81);   // still water goes down as air pressure rises

// ---------------------------------------------------------------- tides
// basis: slow part of each constituent (R; F for the few that need short steps), its speed, and the
// equilibrium tides at the equator and the pole (E), all from pyfes (tools/basis.py)
class Tides {
  constructor(b, R, F, E) { Object.assign(this, { b, R, F, E, K: b.names.length }); }
  slow(k, t, out) {
    const { b } = this, q = b.fine.indexOf(k);
    const A = q < 0 ? this.R : this.F, n = q < 0 ? b.nR : b.nF, step = q < 0 ? b.stepR : b.stepF, o = (q < 0 ? k : q) * 2 * n;
    let x = (t - b.t0R) / step; x = Math.min(Math.max(x, 0), n - 1.001);
    const i = Math.floor(x), f = x - i;
    out[0] = A[o + i] * (1 - f) + A[o + i + 1] * f; out[1] = A[o + n + i] * (1 - f) + A[o + n + i + 1] * f;
  }
  // c: constants of one place (cm), [A cos G, A sin G] by constituent; n heights from t0, every step s
  series(c, lat, t0, step, n) {
    const h = new Float32Array(n), { b, K } = this, z = [0, 0], block = Math.max(1, Math.round(43200 / step));
    for (let k = 0; k < K; k++) {
      const a = c[2 * k], s = c[2 * k + 1]; if (!a && !s) continue;
      const w = b.speed[k] / 3600, cw = Math.cos(w * step), sw = Math.sin(w * step);
      for (let i0 = 0; i0 < n; i0 += block) {
        const i1 = Math.min(n, i0 + block), ta = t0 + i0 * step;
        this.slow(k, ta, z); const r0 = z[0], q0 = z[1]; this.slow(k, t0 + i1 * step, z);
        const dr = (z[0] - r0) / (i1 - i0), dq = (z[1] - q0) / (i1 - i0);
        const p = w * (ta - b.t0); let x = Math.cos(p), y = Math.sin(p), r = r0, q = q0;
        for (let i = i0; i < i1; i++) {
          h[i] += (a * (r * x - q * y) + s * (r * y + q * x)) * 0.01;
          const v = x * cw - y * sw; y = x * sw + y * cw; x = v; r += dr; q += dq;
        }
      }
    }
    const l = Math.min(Math.max(lat + 90, 0), 179.999), li = Math.floor(l), lf = l - li;
    const ea = b.eqlat[li][0] * (1 - lf) + b.eqlat[li + 1][0] * lf, eb = b.eqlat[li][1] * (1 - lf) + b.eqlat[li + 1][1] * lf;
    const E = this.E, m = b.nE, k = b.scaleE * 0.01;
    for (let i = 0; i < n; i++) {
      const x = Math.min(Math.max((t0 + i * step - b.t0E) / b.stepE, 0), m - 1.001), j = Math.floor(x), f = x - j;
      h[i] += k * (ea * (E[j] * (1 - f) + E[j + 1] * f) + eb * (E[m + j] * (1 - f) + E[m + j + 1] * f));
    }
    return h;
  }
}

// ---------------------------------------------------------------- sun (NOAA approximations)
function sun(t) {
  const d = new Date(t * 1000), y0 = Date.UTC(d.getUTCFullYear(), 0, 1) / 1000, hours = (t - y0) / 3600;
  const g = 2 * Math.PI / 365 * ((hours - 12) / 24);
  return {
    eot: 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)),
    dec: 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
  };
}
const mod = (a, n) => ((a % n) + n) % n;
const solarMinutes = (t, lon, eot) => t / 60 + eot + 4 * lon;
function elevation(sm, dec, lat) {
  const ha = (mod(sm, 1440) / 4 - 180) * RAD, s = Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(ha);
  return Math.asin(Math.min(1, Math.max(-1, s))) / RAD;
}
function sunAt(t, lat, lon) { const e = sun(t), sm = solarMinutes(t, lon, e.eot); return { elev: elevation(sm, e.dec, lat), hour: mod(sm, 1440) / 60 }; }
// start and end of the time around t0 with the sun above -below degrees (up to 12 h either side), or null
function lightWindow(t0, lat, lon, below) {
  const up = m => sunAt(t0 + m * 60, lat, lon).elev > -below;
  if (!up(0)) return null;
  let a = 0, b = 0; while (a > -720 && up(a - 1)) a--; while (b < 720 && up(b + 1)) b++;
  return [t0 + a * 60, t0 + b * 60];
}

// ---------------------------------------------------------------- clock
class Clock {
  constructor(tz) {
    this.tz = tz; this.cache = new Map();
    try { this.f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); }
    catch (e) { this.tz = 'UTC'; this.f = null; }
  }
  exact(t) {
    if (!this.f) return 0;
    const p = {}; for (const x of this.f.formatToParts(new Date(t * 1000))) p[x.type] = +x.value;
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000 - Math.floor(t);
  }
  // offsets are looked up by week, and exactly in the weeks when the clock changes
  offset(t) {
    const w = Math.floor(t / (7 * DAY)); let v = this.cache.get(w);
    if (v === undefined) { const a = this.exact(w * 7 * DAY), b = this.exact((w + 1) * 7 * DAY - 1); v = a === b ? a : null; this.cache.set(w, v); }
    if (v !== null) return v;
    const h = 'h' + Math.floor(t / 900); let e = this.cache.get(h);
    if (e === undefined) { e = this.exact(Math.floor(t / 900) * 900); this.cache.set(h, e); }
    return e;
  }
  local(t) { return t + this.offset(t); }
  // the instant of a local clock time
  instant(l) { let t = l - this.offset(l); return l - this.offset(t); }
}
const dayOf = local => Math.floor(local / DAY);

// ---------------------------------------------------------------- lows and highs
// a low: the lowest point within 3 h either way, at least prom below the highest point within 6 h; refined with a parabola
function extrema(h, t0, step, sign, prom, from = 0, to = h.length) {
  const w3 = Math.max(1, Math.round(10800 / step)), w6 = Math.max(1, Math.round(21600 / step)), out = [];
  const at = i => sign * h[i < from ? from : i >= to ? to - 1 : i];
  for (let i = from + 1; i < to - 1; i++) {
    const x = sign * h[i];
    if (!(x < sign * h[i - 1] && x <= sign * h[i + 1])) continue;
    let ok = true;
    for (let k = 2; k <= w3 && ok; k++) ok = x < at(i - k) && x <= at(i + k);
    if (!ok) continue;
    let top = x; for (let k = 1; k <= w6; k++) { const a = at(i - k), b = at(i + k); if (a > top) top = a; if (b > top) top = b; }
    if (top - x < prom) continue;
    const m = at(i - 1), p = at(i + 1), den = m - 2 * x + p; let off = den > 0 ? 0.5 * (m - p) / den : 0; off = Math.max(-0.5, Math.min(0.5, off));
    out.push({ t: t0 + (i + off) * step, h: sign * (x - 0.25 * (m - p) * off) });
  }
  return out;
}
function quantile(sorted, q) { const x = (sorted.length - 1) * q, i = Math.floor(x); return i + 1 < sorted.length ? sorted[i] + (x - i) * (sorted[i + 1] - sorted[i]) : sorted[i]; }
function histogram(v, bins, lo, hi) {
  const n = new Array(bins).fill(0), w = (hi - lo) / bins || 1;
  for (const x of v) n[Math.min(bins - 1, Math.max(0, Math.floor((x - lo) / w)))]++;
  return { lo, hi, n };
}
// the time around t0 with the water below a level: [start, end], or null when it's above it at t0
function dryWindow(h, ta, step, t0, level) {
  const i = Math.round((t0 - ta) / step); if (!(h[i] < level)) return null;
  let a = i, b = i; while (a >= 0 && h[a] < level) a--; while (b < h.length && h[b] < level) b++;
  const cross = (j, k) => ta + (j + (level - h[j]) / (h[k] - h[j]) * (k - j)) * step;
  return [a < 0 ? ta : cross(a, a + 1), b >= h.length ? ta + (h.length - 1) * step : cross(b - 1, b)];
}
const both = (a, b) => { if (!a || !b) return null; const x = [Math.max(a[0], b[0]), Math.min(a[1], b[1])]; return x[1] > x[0] ? x : null; };
const interp = (h, ta, step, t) => { const x = (t - ta) / step, i = Math.floor(x); return h[i] + (x - i) * (h[Math.min(i + 1, h.length - 1)] - h[i]); };
const median = v => { const s = [...v].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };

// ---------------------------------------------------------------- one place, over the long-term years
function monthOfDay(d) { return new Date(d * DAY * 1000).getUTCMonth(); }
function doyLeap(d) { const x = new Date(d * DAY * 1000); return Math.round((Date.UTC(2024, x.getUTCMonth(), x.getUTCDate()) - Date.UTC(2024, 0, 1)) / 864e5) + 1; }

function longTerm(tides, place, clock, below, years, any = false) {
  const step = 600, t0 = Date.UTC(years[0], 0, 1) / 1000, t1 = Date.UTC(years[1] + 1, 0, 1) / 1000, n = Math.round((t1 - t0) / step);
  const h = tides.series(place.c, place.plat, t0, step, n);
  let lowest = Infinity, highest = -Infinity; for (let i = 0; i < n; i++) { if (h[i] < lowest) lowest = h[i]; if (h[i] > highest) highest = h[i]; }
  const lower = lowest + (highest - lowest) / 3, upper = lowest + (highest - lowest) * 2 / 3, mid = (lower + upper) / 2;
  const some = new Float32Array(Math.ceil(n / 7)); for (let i = 0, j = 0; i < n; i += 7) some[j++] = h[i]; some.sort();
  const prom = Math.max(0.02, 0.05 * (quantile(some, 0.99) - quantile(some, 0.01)));
  const { lat, lon } = place;
  // the lows that count: those of daytime, or any
  const lows = [], perDay = new Map();
  for (const e of extrema(h, t0, step, 1, prom)) {
    const s = sunAt(e.t, lat, lon); if (!any && s.elev <= -below) continue;
    const day = dayOf(clock.local(e.t)); lows.push({ h: e.h, hour: s.hour, doy: doyLeap(day) });
    const m = perDay.get(day); if (m === undefined || e.h < m) perDay.set(day, e.h);
  }
  const sorted = Float32Array.from(lows, l => l.h).sort(), dayLows = Float32Array.from(perDay.values()).sort();
  // by solar day: hours to work and in the sun, by month; ranges by local day; extremes by year
  const lev = [lower, mid, upper], sunH = lev.map(() => new Array(12).fill(0)), nMonth = new Array(12).fill(0), good = new Array(12).fill(0), nDays = new Array(12).fill(0);
  const byYear = [], ranges = []; let y = -1, ld = -1, a = 0, b = 0, cnt = 0, sd = -1, work = 0, sc = 0;
  const endDay = () => { if (cnt >= DAY / step - 1) ranges.push(b - a); }, endSolar = () => { if (sc >= DAY / step - 1) { const m = monthOfDay(sd); nDays[m]++; if (work * step >= 10800) good[m]++; } };
  let eph, sinA, cosA, yEnd = t0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i * step, v = h[i];
    if (i % 36 === 0) { eph = sun(t + 10800); sinA = Math.sin(lat * RAD) * Math.sin(eph.dec); cosA = Math.cos(lat * RAD) * Math.cos(eph.dec); }
    const sm = t / 60 + eph.eot + 4 * lon, s = sinA + cosA * Math.cos((mod(sm, 1440) / 4 - 180) * RAD);
    const d = Math.floor(sm / 1440); if (d !== sd) { endSolar(); sd = d; work = 0; sc = 0; } sc++;
    const m = d === longTerm.d ? longTerm.m : (longTerm.d = d, longTerm.m = monthOfDay(d)); nMonth[m]++;
    if (s > 0) for (let k = 0; k < 3; k++) if (v < lev[k]) sunH[k][m]++;
    if (v < mid && (any || s > -Math.sin(below * RAD))) work++;
    if (t >= yEnd) { y++; byYear.push({ year: years[0] + y, low: v, high: v }); yEnd = Date.UTC(years[0] + y + 1, 0, 1) / 1000; }
    const Y = byYear[y]; if (v < Y.low) Y.low = v; if (v > Y.high) Y.high = v;
    if (i % 3 === 0 || ld < 0) { const q = dayOf(t + clock.offset(t)); if (q !== ld) { endDay(); ld = q; a = b = v; cnt = 0; } }
    if (v < a) a = v; if (v > b) b = v; cnt++;
  }
  endDay(); endSolar();
  // what a logger goes through at each height: 41 heights from the lowest to the highest tide
  const logger = [], yStart = years.length && byYear.map(o => Math.round((Date.UTC(o.year, 0, 1) / 1000 - t0) / step)).concat(n);
  for (let j = 0; j <= 40; j++) {
    const L = lowest + (highest - lowest) * j / 40; let wet = 0, nDry = 0, nWet = 0; const dry = [], under = [];
    for (let q = 0; q < byYear.length; q++) {
      let run = 0, was = null, D = 0, W = 0;
      for (let i = yStart[q]; i < yStart[q + 1]; i++) { const u = h[i] > L; if (u) wet++; if (u === was) run++; else { run = 1; was = u; if (u) nWet++; else nDry++; } if (u) { if (run > W) W = run; } else if (run > D) D = run; }
      dry.push(D * step / 3600); under.push(W * step / 3600);
    }
    logger.push({ level: L, wet: wet / n, dry: median(dry), under: median(under), dryMean: nDry ? (n - wet) * step / 3600 / nDry : 0, underMean: nWet ? wet * step / 3600 / nWet : 0 });
  }
  let top = 0, bins = 44, levels = new Array(bins).fill(0), bw = (highest - lowest) / bins;
  for (let i = 0; i < n; i++) levels[Math.min(bins - 1, Math.floor((h[i] - lowest) / bw))]++;
  top = Math.max(Math.abs(lowest), Math.abs(highest));
  // edges of the clouds of lows (lowest and highest around each hour, and time of the year), smoothed
  const edges = (key, lo, hi, nb, wrap) => {
    const mn = new Array(nb).fill(Infinity), mx = new Array(nb).fill(-Infinity), w = (hi - lo) / nb;
    for (const l of lows) { const i = Math.min(nb - 1, Math.max(0, Math.floor((l[key] - lo) / w))); if (l.h < mn[i]) mn[i] = l.h; if (l.h > mx[i]) mx[i] = l.h; }
    const out = [];
    for (let i = 0; i < nb; i++) {
      if (mn[i] === Infinity) continue;
      let a = 0, b = 0, sw = 0;
      for (let k = -4; k <= 4; k++) { let j = i + k; if (wrap) j = mod(j, nb); if (j < 0 || j >= nb || mn[j] === Infinity) continue; const g = Math.exp(-k * k / 8); a += g * mn[j]; b += g * mx[j]; sw += g; }
      out.push([lo + (i + 0.5) * w, a / sw, b / sw]);
    }
    return out;
  };
  const pick = lows.length > 2600 ? lows.filter((_, i) => i % Math.ceil(lows.length / 2600) === 0) : lows;
  return {
    any, years, lowest, highest, lower, upper, mid, prom, top, sorted, dayLows, nDays: Math.round((t1 - t0) / DAY), tenth: sorted.length ? quantile(sorted, 0.1) : NaN,
    lowHist: sorted.length ? histogram(sorted, 40, sorted[0], sorted[sorted.length - 1]) : null, rangeHist: histogram(ranges, 40, 0, ranges.reduce((p, v) => Math.max(p, v), 0)),
    cloud: pick, hourEdges: edges('hour', 0, 24, 96), yearEdges: edges('doy', 1, 367, 61, true),
    levels, logger, byYear, sunHours: sunH.map(v => v.map((x, m) => 24 * x / nMonth[m])), chance: good.map((g, m) => nDays[m] ? g / nDays[m] : NaN)
  };
}
const lowerThan = (L, h) => { const s = L.sorted; if (!s.length) return NaN; let a = 0, b = s.length; while (a < b) { const m = (a + b) >> 1; if (s[m] <= h) a = m + 1; else b = m; } return 1 - a / s.length; };
const daysAYear = (L, h) => { const s = L.dayLows; let a = 0, b = s.length; while (a < b) { const m = (a + b) >> 1; if (s[m] <= h) a = m + 1; else b = m; } return a / L.nDays * 365.25; };

// ---------------------------------------------------------------- the hours someone can be on the shore
// from, to: minutes of the local day (to before from: past midnight). water(t): height of the water; lows: the low tides around;
// up(t): height of the sun, degrees; ok(elev): light enough to work
function visit(d, from, to, water, clock, L, lows, up, ok) {
  const l0 = d * DAY + from * 60, len = (to > from ? to - from : to + 1440 - from) * 60, a = clock.instant(l0), b = a + len, n = len / 60, w = Float64Array.from({ length: n + 1 }, (_, i) => water(a + i * 60)), at = i => clock.local(a + i * 60);
  let lo = 0, hi = 0, rise = 0, riseAt = 0; for (let i = 0; i <= n; i++) { if (w[i] < w[lo]) lo = i; if (w[i] > w[hi]) hi = i; const v = water(a + i * 60 + 600) - w[i]; if (i + 10 <= n && v > rise) { rise = v; riseAt = i; } }
  // when each level is out of the water during the visit: [start, end] of each time
  const dry = [L.lower, L.mid, L.upper].map(v => { const out = []; let s = -1; for (let i = 0; i <= n + 1; i++) { const u = i <= n && w[i] < v; if (u && s < 0) s = i; if (!u && s >= 0) { if (i - 1 > s) out.push([at(s), at(i - 1)]); s = -1; } } return out; });
  const trend = i => Math.sign(water(a + i * 60 + 300) - water(a + i * 60 - 300)), sun = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => up(a + len * k / 8)); let dark = 0; for (let i = 0; i < n; i += 5) if (!ok(up(a + (i + 2.5) * 60))) dark += Math.min(5, n - i) * 60;
  let back = null; if (w[n] < L.mid) for (let i = 1; i <= 1440 && back === null; i++) if (water(b + i * 60) >= L.mid) back = clock.local(b + i * 60);
  const inside = lows.filter(e => e.t >= a && e.t <= b), near = lows.reduce((p, e) => { const k = Math.max(a - e.t, e.t - b); return !p || k < p.k ? { k, e } : p; }, null);
  return { from: at(0), to: at(n), arrive: { h: w[0], trend: trend(0) }, leave: { h: w[n], trend: trend(n) }, lowest: { h: w[lo], local: at(lo) }, highest: { h: w[hi], local: at(hi) }, dry, rise, riseAt: at(riseAt), back, dark, sun: [Math.min(...sun), Math.max(...sun)],
    lows: inside.map(e => ({ local: e.local, h: e.h })), near: near && near.k > 0 ? { local: near.e.local, h: near.e.h, before: near.e.t < a, gap: near.k } : null };
}
// the start of the same number of hours, that day, with the middle dry the longest and then the water lowest on average; or null
function bestStart(d, len, water, clock, mid, up, ok) {
  const a = clock.instant(d * DAY), step = 300, n = Math.round(len / step), m = 288 + n, w = new Float64Array(m + 1), dry = new Float64Array(m + 2), sum = new Float64Array(m + 2), dark = new Float64Array(m + 2);
  for (let i = 0; i <= m; i++) { w[i] = water(a + i * step); dry[i + 1] = dry[i] + (w[i] < mid); sum[i + 1] = sum[i] + w[i]; dark[i + 1] = dark[i] + !ok(up(a + i * step)); }
  let best = null; for (let i = 0; i < 288; i += 3) { const j = i + n + 1; if (dark[j] - dark[i] > 0) continue; const v = dry[j] - dry[i], s = sum[j] - sum[i]; if (!best || v > best.v || v === best.v && s < best.s) best = { i, v, s }; }
  return best && { local: clock.local(a + best.i * step), dry: Math.min(len, Math.max(0, best.v - (best.v > n ? 1 : 0)) * step) };
}

// ---------------------------------------------------------------- one day at a place
// day: local day number; below: degrees the sun may be under the horizon; shift: how much air pressure
// lowers the water (m), used for the heights above the water and the working hours, not for the predicted tides
function fieldDay(tides, place, clock, L, day, below, shift, hours = null, reach = 30, worked = 7, level = L.mid) {   // reach, worked: days either side with their low, and with the hours that level is dry (as a rule the middle of the mid-shore)

  const step = 300, ta = Math.floor((clock.instant(day * DAY) - (reach + 1.5) * DAY) / step) * step, n = Math.round((2 * reach + 4) * DAY / step);
  const h = tides.series(place.c, place.plat, ta, step, n), { lat, lon } = place;
  const mark = (e, kind) => { const local = clock.local(e.t), s = sunAt(e.t, lat, lon); return { ...e, kind, local, day: dayOf(local), elev: s.elev, hour: s.hour, light: s.elev > -below }; };
  const lo = extrema(h, ta, step, 1, L.prom).map(e => mark(e, 'low')), hi = extrema(h, ta, step, -1, L.prom).map(e => mark(e, 'high'));
  const any = L.any, use = lo.filter(e => any || e.light), best = d => use.filter(e => e.day === d).reduce((p, e) => !p || e.h < p.h ? e : p, null);
  const mid = L.mid + shift;   // (a level the tide without the pressure effect reaches when the real water is at L.mid)
  const work = (e, level) => { const dry = dryWindow(h, ta, step, e.t, level + shift); return any ? dry : both(dry, lightWindow(e.t, lat, lon, below)); };
  const span = w => w && w.map(t => clock.local(t));
  const days = [];
  for (let d = day - reach; d <= day + reach; d++) { const e = best(d); days.push(e ? { day: d, local: e.local, h: e.h, light: e.light, lowerThan: lowerThan(L, e.h), work: Math.abs(d - day) <= worked ? span(work(e, level)) : undefined } : { day: d }); }
  const low = best(day), out = { day, any, days, low: null, utc: [0, 1].map(k => clock.offset(clock.instant((day + k) * DAY)) / 3600) };   // utc: hours ahead of UTC as the day starts and ends
  // the water through the day, by its local clock
  const cut = (d0, d1, every) => { const v = []; for (let l = d0 * DAY; l <= d1 * DAY; l += every) { const t = clock.instant(l); v.push([l, interp(h, ta, step, t)]); } return v; };
  out.curve = cut(day, day + 1, 300);
  out.around = cut(day - 3, day + 5, 1200);
  out.aroundLows = use.filter(e => e.day >= day - 3 && e.day < day + 5);
  out.tides = lo.concat(hi).filter(e => Math.abs(e.day - day) <= 1).sort((a, b) => a.t - b.t);
  out.month = use.filter(e => Math.abs(e.day - day) <= 14);
  out.range = out.curve.reduce((p, v) => Math.max(p, v[1]), -9e9) - out.curve.reduce((p, v) => Math.min(p, v[1]), 9e9);
  const noon = clock.instant(day * DAY + 43200), sm = mod(solarMinutes(noon, lon, sun(noon).eot), 1440), t12 = noon + (720 - sm) * 60;   // solar noon
  out.sun = span(lightWindow(t12, lat, lon, 0.833)); out.light = span(lightWindow(t12, lat, lon, below));
  if (hours) {
    const water = t => interp(h, ta, step, t) - shift, up = t => sunAt(t, lat, lon).elev, ok = e => any || e > -below, [f, to] = hours, one = d => visit(d, f, to, water, clock, L, lo, up, ok), V = out.visit = one(day);
    V.best = bestStart(day, V.to - V.from, water, clock, L.mid, up, ok);
    V.days = []; for (let d = day - 5; d <= day + 5; d++) { const v = d === day ? V : one(d); V.days.push({ day: d, lowest: v.lowest, dry: v.dry[1].reduce((s, x) => s + x[1] - x[0], 0) }); }
  }
  if (!low) return out;
  const near = out.month.reduce((p, e) => !p || e.h < p.h ? e : p, null);
  Object.assign(out, {
    low: { ...low, lowerThan: lowerThan(L, low.h), daysAYear: daysAYear(L, low.h) }, best: near,
    hours: [L.lower, L.mid, L.upper].map(v => ({ dry: span(dryWindow(h, ta, step, low.t, v + shift)), work: span(work(low, v)) })),
    other: lo.filter(e => e.day === day && e.t !== low.t).reduce((p, e) => !p || e.h < p.h ? e : p, null),
    rise: interp(h, ta, step, low.t + 7200) - low.h
  });
  // when each height above the water at the low is out of the water
  const water = low.h - shift, H = L.highest - water, st = H / 12 >= 0.5 ? 1 : H / 12 >= 0.2 ? 0.5 : H / 12 >= 0.1 ? 0.2 : 0.1;
  out.heights = [];
  for (let k = 0; k * st < H + st / 2; k++) { const v = water + k * st; out.heights.push({ above: k * st, mid: v >= L.lower - 1e-9 && v <= L.upper + 1e-9, dry: k ? span(dryWindow(h, ta, step, low.t, v + shift)) : null }); }
  // the water every half hour for 3 h either side, and at the low itself
  out.table = [{ local: low.local, water, low: true }];
  for (let l = Math.ceil((low.local - 10800) / 1800) * 1800; l <= low.local + 10800; l += 1800) if (Math.abs(l - low.local) > 240) out.table.push({ local: l, water: interp(h, ta, step, clock.instant(l)) - shift });
  out.table.sort((a, b) => a.local - b.local);
  return out;
}

const api = { Tides, Clock, longTerm, fieldDay, lowerThan, daysAYear, sunAt, lightWindow, M_PER_HPA, DAY };
if (typeof module !== 'undefined') module.exports = api; else self.Calc = api;
