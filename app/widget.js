// One place as a short text for the "Tide today" widget: its name, then tide type, clock, position, long-term tides and tide
// constants as 14 bits a character (Chinese characters, so that it fits in the 100 that a widget's setting takes). The widget reads it back.
'use strict';
function widgetText(p, L, b, type, code, name) {
  const bits = [], put = (v, n) => { v = Math.max(0, Math.min(2 ** n - 1, Math.round(v))); for (let i = n - 1; i >= 0; i--) bits.push(v >> i & 1); };
  const [main, suf = ''] = type.split('-'), has = s => 1 + [...s].findIndex(c => main.slice(1).includes(c));
  put('NAMVDWI'.indexOf(main[0]), 3); put(has('nlmhy'), 3); put(has('wxtq'), 3); put(suf.includes('r'), 1); put(suf.includes('s'), 1);
  put(p.tz.length, 5); for (const c of p.tz) put(c.charCodeAt(0), 7);
  put((p.lat + 90) / 180 * 65535, 16); put((p.lon + 180) / 360 * 65535, 16); put((L.lowest + 16) * 1000, 15); put((L.highest + 16) * 1000, 15);
  const w = L.highest - L.lowest || 1, H = L.rangeHist, all = H.n.reduce((x, y) => x + y, 0), S = [...Array(11).keys()];
  const range = f => { let c = 0, i = 0; const t = f * all; while (i < 39 && c + H.n[i] < t) c += H.n[i++]; while (!f && i < 39 && !H.n[i]) i++; return H.lo + (H.hi - H.lo) / 40 * (i + (H.n[i] ? (t - c) / H.n[i] : 0)); };
  for (const i of S) put(range(i / 10) / w * 127, 7);
  put(L.sorted.length > 20, 1); if (L.sorted.length > 20) for (const i of S) put((L.sorted[Math.round(i / 10 * (L.sorted.length - 1))] - L.lowest) / w * 127, 7);
  for (let k = 0; k < b.names.length; k++) {   // amplitude in mm in as few bits as it takes, and the phase to match
    const A = p.c[2 * k] * 10, B = p.c[2 * k + 1] * 10, a = Math.round(Math.hypot(A, B)), n = a ? Math.floor(Math.log2(a)) + 1 : 0; put(n, 4); if (!n) continue;
    const m = Math.min(13, n + 2); put(a, n); put(((Math.atan2(B, A) / (2 * Math.PI)) % 1 + 1) % 1 * 2 ** m % (2 ** m - 0.5), m);
  }
  while (bits.length % 14) bits.push(0); let sum = 7, s = '';
  for (let i = 0; i < bits.length; i += 14) { const v = parseInt(bits.slice(i, i + 14).join(''), 2); sum = (sum * 31 + v) % 16381; s += String.fromCharCode(0x4e00 + v); }
  s += String.fromCharCode(0x4e00 + sum);   // (so that a text cut short is noticed)
  const clean = name.replace(/ \(.*\)/, '').replace(/[\u3400-\u9fff]/g, '').replace(/\s+/g, ' ').trim(), head = code ? code + ' ' : '';
  return head + clean.slice(0, Math.min(24, 98 - s.length - head.length)).trim() + ' ' + s;
}
if (typeof module !== 'undefined') module.exports = { widgetText };
