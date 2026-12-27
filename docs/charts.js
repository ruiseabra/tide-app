// Drawings, as SVG text. Colours come from the style sheet (site colour: --tint), so they follow light and dark.
'use strict';
const f1 = v => (Math.round(v * 10) / 10).toString(), num = (v, d = 2) => (v < 0 && +v.toFixed(d) !== 0 ? '\u2212' : '') + Math.abs(v).toFixed(d);
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dt = l => new Date(Math.round(l) * 1000), hm = l => { const d = dt(Math.floor((l + 0.5) / 60) * 60); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
const dm = day => { const d = dt(day * 86400); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()].slice(0, 3); }, wd = day => DAYS[dt(day * 86400).getUTCDay()];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// the low tides that count, by the user's choice
const lowsOf = o => o.any ? 'low tides' : 'daytime lows', LowsOf = o => lowsOf(o)[0].toUpperCase() + lowsOf(o).slice(1);

function ticks(a, b, n = 4) { const r = (b - a) / n, p = 10 ** Math.floor(Math.log10(r)), s = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= r * 0.999), out = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + 1e-9 * s; v += s) out.push(Math.abs(v) < 1e-9 ? 0 : +v.toFixed(6)); return out; }
const path = p => p.length ? 'M' + p.map(v => f1(v[0]) + ' ' + f1(v[1])).join('L') : '';

// a plot: x and y are ranges; xt: ticks of x, [value, label]; draw(X, Y, box) returns what goes in it
function plot({ w = 350, h = 170, x, y, xt = [], yt, label = '', unit = '', left = 34, right = 10, id = '' }, draw) {
  const t = 10, b = h - 22, X = v => left + (v - x[0]) / (x[1] - x[0]) * (w - left - right), Y = v => b - (v - y[0]) / (y[1] - y[0]) * (b - t);
  yt = yt || ticks(y[0], y[1]);
  const st = yt.length > 1 ? Math.abs(yt[1] - yt[0]) : 0.1, dec = [0, 1, 2].find(k => Math.abs(st * 10 ** k - Math.round(st * 10 ** k)) < 1e-6) ?? 2;
  return `<svg class="plot" ${id && `id="${id}"`} viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">` +
    yt.map(v => `<path class="grid" d="M${left} ${f1(Y(v))}H${w - right}"/><text class="ax" x="${left - 5}" y="${f1(Y(v) + 3.5)}" text-anchor="end">${num(v, dec)}${unit}</text>`).join('') +
    xt.map(([v, l]) => `<text class="ax" x="${f1(X(v))}" y="${h - 6}" text-anchor="middle">${esc(l)}</text>`).join('') + draw(X, Y, { l: left, r: w - right, t, b }) + '</svg>';
}
const rect = (x0, y0, x1, y1, c, more = '') => `<rect class="${c}" x="${f1(Math.min(x0, x1))}" y="${f1(Math.min(y0, y1))}" width="${f1(Math.abs(x1 - x0))}" height="${f1(Math.abs(y1 - y0))}" ${more}/>`;
const line = (p, c = 'line') => `<path class="${c}" d="${path(p)}"/>`, dot = (x, y, c = 'field', r = 5) => `<circle class="${c}" cx="${f1(x)}" cy="${f1(y)}" r="${r}"/>`;
const text = (x, y, s, c = '', a = 'start') => `<text class="${c}" x="${f1(x)}" y="${f1(y)}" text-anchor="${a}">${esc(s)}</text>`;
const pad = (v, k = 0.08) => { const a = Math.min(...v), b = Math.max(...v), d = (b - a || 1) * k; return [a - d, b + d]; };
const monthX = MONTHS.map((m, i) => [i + 1, m[0]]);

const WINDS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], windOf = a => WINDS[Math.round(a / 45) % 8];
const LOWNESS = [[0.9, 'Very low'], [0.7, 'Good'], [0.4, 'Average'], [-1, 'Poor']];   // how low a low tide is for its site: the share of the others it is lower than
const Charts = {
  // the water through the day, with the night, the mid-shore and the time the middle is dry; at: the time looked at
  day(D, L, shift, at) {
    const x0 = D.day * 86400, x = [x0, x0 + 86400], y = pad(D.curve.map(v => v[1] - shift).concat(L.lower, L.upper), 0.1), W = D.hours && D.hours[1].work;
    return plot({ h: 180, x, y, xt: [0, 4, 8, 12, 16, 20, 24].map(k => [x0 + k * 3600, String(k).padStart(2, '0')]), label: 'Water level through the day', id: 'dayPlot' }, (X, Y, b) => {
      const night = D.light ? [[x[0], D.light[0]], [D.light[1], x[1]]].filter(v => v[1] > v[0]).map(v => rect(X(Math.max(v[0], x[0])), b.t, X(Math.min(v[1], x[1])), b.b, 'night')).join('') : D.low ? '' : rect(b.l, b.t, b.r, b.b, 'night');
      let s = night + (W ? rect(X(Math.max(W[0], x[0])), b.t, X(Math.min(W[1], x[1])), b.b, 'dry') : '') + rect(b.l, Y(L.lower), b.r, Y(L.upper), 'mid') + `<path class="dash" d="M${b.l} ${f1(Y(L.mid))}H${b.r}"/>` + line(D.curve.map(v => [X(v[0]), Y(v[1] - shift)]));
      if (D.visit) { const v = [Math.max(D.visit.from, x[0]), Math.min(D.visit.to, x[1])]; s += `<path class="visit" d="M${f1(X(v[0]))} ${b.b}V${b.t}H${f1(X(v[1]))}V${b.b}Z"/>`; }
      if (at !== undefined) { const h = waterAt(D, at) - shift; s += `<path class="cursor" d="M${f1(X(at))} ${b.t}V${b.b}"/>` + dot(X(at), Y(h), 'field', 7); } else if (D.low) s += dot(X(D.low.local), Y(D.low.h - shift));
      return s;
    });
  },
  // the shore from the side, to scale, with the water at a level and a person at its edge
  shore(L, water, person, name) {
    const w = 350, h = 270, room = 22, tall = person ? person / 100 : 0, top = Math.max(L.highest, water + tall), low = Math.min(L.lowest, water), k = (h - 2 * room) / (top - low), Y = m => h - room - (m - low) * k;
    const land = 26, sea = 132, right = person ? 172 : 200, yt = Y(L.highest), yb = Y(low), rock = [], wig = Math.min(1, (yb - yt) / (h - 2 * room));
    for (let x = 0; x <= w; x += 2) rock.push([x, Math.max(0, Math.min(h, yt + (x - land) * (yb - yt) / (sea - land) - wig * (3.6 * Math.sin(x / 8) + 1.8 * Math.sin(x / 3.1))))]);
    const on = y => (rock.find(p => p[1] > y) || [0])[0], yw = Y(water), y1 = Y(L.lower), y2 = Y(L.upper), ry = path(rock);
    const lab = [['highest tide', L.highest, 'far'], ['upper edge', L.upper, 'edge'], ['middle', L.mid, 'mid2'], ['lower edge', L.lower, 'edge'], [name, water, 'now'], ['lowest tide', L.lowest, 'far']].sort((a, b) => b[1] - a[1]).map(v => ({ n: v[0], m: v[1], c: v[2], y: Y(v[1]), at: Y(v[1]) }));
    for (let r = 0; r < 120; r++) { for (let i = 0; i < lab.length - 1; i++) { const e = 15 - (lab[i + 1].at - lab[i].at); if (e > 0.01) { lab[i].at -= e / 2; lab[i + 1].at += e / 2; } } for (const l of lab) l.at = Math.min(h - 8, Math.max(8, l.at)); }
    const level = l => `<path class="lv ${l.c}" d="M${f1(on(l.y))} ${f1(l.y)}H${right}${person ? `M${w - 44} ${f1(l.y)}H${w}` : ''}"/>` + (l.c === 'now' ? `<path class="lv now2" d="M${f1(on(l.y))} ${f1(l.y)}H${right}${person ? `M${w - 44} ${f1(l.y)}H${w}` : ''}"/>` : '');
    return `<svg class="shore" viewBox="0 0 ${w} ${h}" role="img" aria-label="The shore from the side, heights to scale"><defs><clipPath id="rk"><path d="${ry}L${w} ${h}L0 ${h}Z"/></clipPath></defs>` +
      rect(0, yt, w, h, 'wet') + rect(0, yw, w, h, 'water') + rect(0, y1, w, y2, 'mid3') + (person ? `<path class="person" d="${path(halfPerson(w, yw, tall * k))}Z"/>` : '') +
      `<path class="rock" d="${ry}L${w} ${h}L0 ${h}Z"/><g clip-path="url(#rk)">${rect(0, y1, w, y2, 'midrock')}</g><path class="edgeline" d="${ry}"/>` +
      (y1 - y2 > 15 ? text(6, (y1 + y2) / 2 + 4, 'Mid-shore', 'onTint') : '') + lab.map(level).join('') +
      lab.map(l => `<path class="lead" d="M${right} ${f1(l.y)}L${right + 5} ${f1(l.at)}"/>` + text(right + 42, l.at + 4, l.c === 'now' ? '0' : num(l.m - water), 'lb ' + l.c, 'end') + text(right + 46, l.at + 4, l.n, 'ln ' + l.c)).join('') + '</svg>';
  },
  around(D, L) {
    const x = [(D.day - 3) * 86400, (D.day + 5) * 86400], y = pad(D.around.map(v => v[1]), 0.06), d = [-3, -2, -1, 0, 1, 2, 3, 4].map(k => [(D.day + k + 0.5) * 86400, dt((D.day + k) * 86400).getUTCDate() + '']);
    return plot({ h: 170, x, y, xt: d, label: 'Water level over these days' }, (X, Y, b) => rect(X(D.day * 86400), b.t, X((D.day + 1) * 86400), b.b, 'dry') + rect(b.l, Y(L.lower), b.r, Y(L.upper), 'mid') + line(D.around.map(v => [X(v[0]), Y(v[1])]), 'line thin') +
      D.aroundLows.map(e => dot(X(e.local), Y(e.h), 'low', 3)).join('') + (D.low ? dot(X(D.low.local), Y(D.low.h)) : ''));
  },
  month(D, L) {
    if (!D.month.length) return ''; const v = D.month.map(e => e.h), x = [(D.day - 14.5) * 86400, (D.day + 15.5) * 86400], a = Math.min(...v, L.tenth), y = [a - (Math.max(0, ...v) - a) * 0.16, Math.max(0, ...v) + 0.03];
    return plot({ h: 180, x, y, xt: [-14, -7, 0, 7, 14].map(k => [(D.day + k + 0.5) * 86400, dm(D.day + k)]), label: LowsOf(D) + ' two weeks either side' }, (X, Y, b) => D.month.map(e => `<path class="line thin" d="M${f1(X(e.local))} ${f1(Y(0))}V${f1(Y(e.h))}"/>` + dot(X(e.local), Y(e.h), 'solid', 2.6)).join('') +
      `<path class="dash" d="M${b.l} ${f1(Y(L.tenth))}H${b.r}"/>` + (D.best && D.low && D.best.day !== D.day ? dot(X(D.best.local), Y(D.best.h), 'low', 4.5) + text(Math.min(b.r - 24, Math.max(b.l + 24, X(D.best.local))), Y(D.best.h) + 17, dm(D.best.day), 'strong', 'middle') : '') + (D.low ? dot(X(D.low.local), Y(D.low.h)) : ''));
  },
  hist(H, at, label, zero) {
    const n = H.n.length, w = (H.hi - H.lo) / n, m = Math.max(...H.n), x = [zero ? 0 : H.lo - w, H.hi + w];
    return plot({ h: 130, x, y: [0, m * 1.12], yt: [], left: 10, xt: ticks(x[0], x[1], 5).map(v => [v, num(v, 1)]), label }, (X, Y, b) => H.n.map((c, i) => c ? rect(X(H.lo + i * w), Y(c), X(H.lo + (i + 1) * w), b.b, 'bar') : '').join('') + `<path class="base" d="M${b.l} ${b.b}H${b.r}"/>` +
      (at !== undefined && at !== null ? `<path class="mark1" d="M${f1(X(at))} ${b.t}V${b.b}"/><path class="mark2" d="M${f1(X(at))} ${b.t}V${b.b}"/>` : ''));
  },
  cloud(L, D, key, usual) {
    const E = key === 'hour' ? L.hourEdges : L.yearEdges, hour = key === 'hour'; if (!E.length) return '';
    const x = hour ? [Math.min(...E.map(v => v[0])) - 0.4, Math.max(...E.map(v => v[0])) + 0.4] : [1, 367], y = pad(L.cloud.map(v => v.h), 0.05);
    const xt = hour ? [3, 6, 9, 12, 15, 18, 21].filter(v => v >= x[0] && v <= x[1]).map(v => [v, v === 12 ? 'noon' : num(v - 12, 0).replace(/^(\d)/, '+$1')]) : MONTHS.map((m, i) => [15 + i * 30.5, m[0]]);
    const now = D.low && (hour ? D.low.hour : Math.floor((Date.UTC(2024, dt(D.day * 86400).getUTCMonth(), dt(D.day * 86400).getUTCDate()) - Date.UTC(2024, 0, 1)) / 864e5) + 1);
    return plot({ h: 180, x, y, xt, label: hour ? 'Hour of ' + lowsOf(L) : LowsOf(L) + ' through the year' }, (X, Y, b) => `<path class="cloud" d="${L.cloud.map(v => 'M' + f1(X(v[key])) + ' ' + f1(Y(v.h)) + 'h0').join('')}"/>` +
      (hour ? `<path class="dash" d="M${f1(X(12))} ${b.t}V${b.b}"/>` : '') + line(E.map(v => [X(v[0]), Y(v[1])]), 'line thin') + line(E.map(v => [X(v[0]), Y(v[2])]), 'line thin') + (usual ? `<path class="usual" d="M${f1(X(usual))} ${b.t}V${b.b}"/>` : '') + (D.low ? dot(X(now), Y(D.low.h)) : ''));
  },
  years(L) {
    const v = L.byYear, x = [v[0].year, v[v.length - 1].year], y = pad([L.lowest, L.highest], 0.05);
    return plot({ h: 160, x, y, right: 16, xt: v.filter((_, i) => i % 5 === 0 || i === v.length - 1).filter((o, i, a) => i === a.length - 1 || a[a.length - 1].year - o.year > 2).map(o => [o.year, o.year]), label: 'Lowest and highest tide of each year' }, (X, Y, b) => rect(X(x[0]), Y(L.lower), X(x[1]), Y(L.upper), 'mid') +
      `<path class="area" d="${path(v.map(o => [X(o.year), Y(o.high)]).concat([...v].reverse().map(o => [X(o.year), Y(o.low)])))}Z"/>` + line(v.map(o => [X(o.year), Y(o.high)])) + line(v.map(o => [X(o.year), Y(o.low)])));
  },
  bars(v, m) {
    return plot({ h: 150, x: [0.5, 12.5], y: [0, 118], yt: [0, 50, 100], unit: '%', xt: monthX, left: 38, label: 'Chance of a workable day by month' }, (X, Y) => v.map((c, i) => isNaN(c) ? '' : rect(X(i + 0.62), Y(100 * c), X(i + 1.38), Y(0), i === m ? 'bar on' : 'bar', 'rx="3"') + text(X(i + 1), Y(100 * c) - 4, Math.round(100 * c), 'ax', 'middle')).join(''));
  },
  months(v, m, unit) {
    const y = pad(v, 0.16);
    return plot({ h: 150, x: [0.5, 12.5], y, unit, xt: monthX, label: 'By month' }, (X, Y) => line(v.map((c, i) => [X(i + 1), Y(c)])) + dot(X(m + 1), Y(v[m])) + v.map((c, i) => text(X(i + 1), Y(c) - 9, Math.round(c), 'ax', 'middle')).join(''));
  },
  sunHours(L, m) {
    const S = L.sunHours, top = Math.max(...S[2]) * 1.08 || 1, names = ['lower edge', 'middle', 'upper edge'], at = S.map((v, i) => ({ i, y: v[11] })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < 3; i++) at[i].l = Math.max(at[i].y, (at[i - 1].l ?? at[i - 1].y) + top * 0.1);
    return plot({ h: 180, x: [1, 15.4], y: [0, top], xt: monthX, label: 'Hours a day in the sun, by month' }, (X, Y, b) => `<path class="dash" d="M${f1(X(m + 1))} ${b.t}V${b.b}"/>` + S.map((v, i) => line(v.map((c, j) => [X(j + 1), Y(c)]), 'line s' + i)).join('') + at.map(a => text(X(12.25), Y(a.l ?? a.y) + 4, names[a.i], 'ax strong')).join(''));
  },
  levels(L, D, shift) {
    const n = L.levels.length, m = Math.max(...L.levels), dy = (L.highest - L.lowest) / n, y = pad([L.lowest, L.highest], 0.05);
    let lab = [[L.highest, 'highest tide'], [L.upper, 'mid-shore, upper edge'], [L.lower, 'mid-shore, lower edge'], [L.lowest, 'lowest tide']]; if (D.low) lab.push([D.low.h - shift, "this day's low", 1]); lab.sort((a, b) => a[0] - b[0]); const at = lab.map(v => v[0]), gap = (y[1] - y[0]) / 13;
    for (let r = 0; r < 100; r++) for (let i = 0; i < at.length - 1; i++) { const e = gap - (at[i + 1] - at[i]); if (e > 1e-6) { at[i] -= e / 2; at[i + 1] += e / 2; } }
    return plot({ h: 220, x: [0, 2.5], y, label: 'How often the water is at each level' }, (X, Y, b) => rect(X(0), Y(L.lower), X(1.05), Y(L.upper), 'mid') + L.levels.map((c, i) => rect(X(0), Y(L.lowest + i * dy), X(c / m), Y(L.lowest + (i + 1) * dy), 'bar')).join('') +
      lab.map((v, i) => (v[2] ? `<path class="mark1" d="M${b.l} ${f1(Y(v[0]))}H${f1(X(1.05))}"/><path class="mark2" d="M${b.l} ${f1(Y(v[0]))}H${f1(X(1.05))}"/>` : `<path class="thinline" d="M${b.l} ${f1(Y(v[0]))}H${f1(X(1.05))}"/>`) + `<path class="lead" d="M${f1(X(1.05))} ${f1(Y(v[0]))}L${f1(X(1.13))} ${f1(Y(at[i]))}"/>` + text(X(1.16), Y(at[i]) + 4, num(v[0]) + '  ' + v[1], 'ax' + (v[2] ? ' strong' : ''))).join(''));
  },
  // heights on the shore, to pick one with the finger
  picker(L, j) {
    const h = 250, w = 350, y = [L.lowest, L.highest], Y = v => 12 + (y[1] - v) / (y[1] - y[0]) * (h - 24), P = L.logger[j], dy = (y[1] - y[0]) / 40;
    return `<svg id="picker" class="plot" viewBox="0 0 ${w} ${h}" role="img" aria-label="Height on the shore">` + rect(0, Y(L.lower), 210, Y(L.upper), 'mid') + L.logger.map((o, i) => rect(0, Y(o.level + dy / 2) + 0.6, 6 + 200 * o.wet, Y(o.level - dy / 2) - 0.6, i === j ? 'bar on' : 'bar')).join('') +
      `<path class="cursor" d="M0 ${f1(Y(P.level))}H232"/>` + dot(232, Y(P.level), 'field', 12) + `<path class="grip" d="M228 ${f1(Y(P.level) - 2)}l4 -4l4 4M228 ${f1(Y(P.level) + 2)}l4 4l4 -4"/>` +
      text(252, Y(L.highest) + 6, 'highest tide', 'ax') + text(252, Y(L.upper) + 4, 'upper edge', 'ax') + text(252, Y(L.mid) + 4, 'middle', 'ax strong') + text(252, Y(L.lower) + 4, 'lower edge', 'ax') + text(252, Y(L.lowest) + 1, 'lowest tide', 'ax') + '</svg>';
  },
  // fetch by direction: 36 sectors, the length of each its km; tap: with areas to touch
  rose(km, top, tap) {
    const x = 175, y = 150, R = 122, at = (a, r) => [x + r * Math.sin(a * Math.PI / 180), y - r * Math.cos(a * Math.PI / 180)], wedge = (i, r, g = 0.6) => path([[x, y], ...[-5 + g, 0, 5 - g].map(d => at(10 * i + d, r))]) + 'Z', ring = r => `<circle class="ring" cx="${x}" cy="${y}" r="${f1(r)}"/>`;
    return `<svg class="plot rose" viewBox="0 0 350 300" role="img" aria-label="Fetch by direction">` + ring(R / 2) + ring(R) + [0, 45, 90, 135].map(a => line([at(a, R), at(a + 180, R)], 'grid')).join('') +
      km.map((v, i) => `<path class="reach ${v >= 200 ? 'open' : ''}" data-s="${i}" d="${wedge(i, Math.max(1.5, v / top * R))}"/>`).join('') + WINDS.map((w, i) => { const [a, b] = at(45 * i, R + 14); return text(a, b + 4.5, w, i % 2 ? 'ax' : 'strong', 'middle'); }).join('') +
      [[R / 2, top / 2], [R, top]].map(([r, v]) => { const [a, b] = at(22.5, r); return text(a, b + 4, v + ' km', 'ax', 'middle'); }).join('') + (tap ? km.map((v, i) => `<path class="hit" data-dir="${i}" d="${wedge(i, R + 24, 0)}"/>`).join('') : '') + '</svg>';
  },
  // a year, one month per row: the darker, the lower the low of the day. days: { day, lowerThan }, from January
  year(y, days, sel, today) {
    const at = new Map(days.map(d => [d.day, d])), w = 10.3, h = 23, X = i => 30 + i * w, Y = m => 16 + m * h; let s = [1, 5, 10, 15, 20, 25, 30].map(d => text(X(d - 0.5), 10, d, 'ax', 'middle')).join(''), over = '';
    for (let m = 0; m < 12; m++) {
      const a = Date.UTC(y, m, 1) / 864e5, n = Date.UTC(y, m + 1, 1) / 864e5 - a; s += text(0, Y(m) + 15, MONTHS[m].slice(0, 3), 'ax');
      for (let i = 0; i < n; i++) { const d = at.get(a + i), x = X(i), t = Y(m); if (d) s += d.h === undefined ? `<circle class="none" cx="${f1(x + w / 2)}" cy="${t + h / 2 - 1}" r="1.3"/>` : rect(x + 0.5, t, x + w - 0.5, t + h - 2, 'q' + LOWNESS.findIndex(q => d.lowerThan >= q[0])); if (a + i === sel) over += rect(x, t - 0.5, x + w, t + h - 1.5, 'here'); else if (a + i === today) over += rect(x, t - 0.5, x + w, t + h - 1.5, 'now'); }
    }
    return `<svg class="plot year" viewBox="0 0 350 292" role="img" aria-label="How low the low tide of each day of ${y} is">${s}${over}<rect class="mark" width="${w}" height="${h - 1}" x="-99" y="0"/></svg>`;
  },
  coverage(sites, place) {
    const v = sites.filter(s => s.status === 'installed' && s.range !== null), y = [0, Math.max(...v.map(s => s.range), place.v.range || 0) * 1.06];
    return plot({ h: 170, x: [-80, 85], y, xt: [-60, -30, 0, 30, 60].map(k => [k, Math.abs(k) + '\u00b0' + (k < 0 ? 'S' : k > 0 ? 'N' : '')]), label: 'Tidal range of the CCTBON sites by latitude' }, (X, Y) => v.map(s => dot(X(s.lat), Y(s.range), 'pt', 2.6)).join('') + (place.v.range ? dot(X(place.lat), Y(place.v.range), 'field', 6) : ''));
  }
};
const waterAt = (D, l) => { const c = D.curve, x = (l - c[0][0]) / 300, i = Math.max(0, Math.min(c.length - 2, Math.floor(x))); return c[i][1] + (x - i) * (c[i + 1][1] - c[i][1]); };

// the left half of a person seen from the front, standing at (x, foot): an outline with rounded corners
function halfPerson(x, foot, height) {
  const s = [0, .022, .043, .049, .043, .029, .026, .05, .1, .122, .132, .137, .142, .15, .156, .163, .16, .148, .138, .134, .122, .114, .106, .098, .088, .08, .088, .097, .096, .086, .072, .074, .062, .05, .066, .07, .022, .02, .018, .022, .018, .02, .01, 0];
  const u = [1, .997, .975, .94, .90, .872, .85, .832, .82, .80, .76, .70, .63, .56, .49, .45, .41, .395, .42, .48, .56, .63, .70, .75, .70, .62, .56, .52, .45, .36, .285, .22, .12, .05, .02, 0, 0, .05, .15, .24, .29, .36, .45, .47];
  const n = s.length; let p = s.map((v, i) => [v, u[i]]).concat(s.slice(1, n - 1).map((v, i) => [-v, u[i + 1]]).reverse());
  for (let k = 0; k < 3; k++) p = p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return [[0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]]; });
  const lo = Math.min(...p.map(v => v[1])), hi = Math.max(...p.map(v => v[1]));
  return p.map(v => [x + Math.min(v[0], 0) * height, foot - (v[1] - lo) / (hi - lo) * height]);
}
