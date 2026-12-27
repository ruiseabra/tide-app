// Turns a piece of the page into a one-page PDF, as text and lines (not a picture), without internet.
'use strict';
const PT = 0.72;   // points per pixel: 390 pixels are 3.9 inches, the width of the phone plot
const WIN = { '\u20ac': 128, '\u2026': 133, '\u2018': 145, '\u2019': 146, '\u201c': 147, '\u201d': 148, '\u2022': 149, '\u2013': 150, '\u2014': 151, '\u2212': 150, '\u0160': 138, '\u0161': 154, '\u017d': 142, '\u017e': 158, '\u0152': 140, '\u0153': 156, '\u0178': 159 };
// letters outside the PDF's own set, without marks that can be taken off
const NEAR = { '\u0142': 'l', '\u0141': 'L', '\u0111': 'd', '\u0110': 'D', '\u0131': 'i', '\u0127': 'h', '\u0126': 'H', '\u0259': 'e', '\u018f': 'E', '\u014b': 'n', '\u014a': 'N', '\u0167': 't', '\u02bb': "'", '\u02bc': "'", '\u02b9': "'", '\u2032': "'" };
const n2 = v => (Math.round(v * 100) / 100).toString();

class Pdf {
  constructor() { this.ops = []; this.alphas = new Map(); this.images = []; this.pen = document.createElement('canvas').getContext('2d'); }
  add(...s) { this.ops.push(s.join(' ')); }
  // [r, g, b, a] of a computed colour, or null when nothing would show
  colour(c, opacity = 1) {
    if (!c || c === 'none' || c === 'transparent') return null; const m = c.match(/-?[\d.]+(?:e-?\d+)?/g); if (!m) return null; const k = c.startsWith('color(') ? 1 : 255;
    const v = m.slice(0, 3).map(x => Math.max(0, Math.min(1, x / k))), a = (m[3] === undefined ? 1 : +m[3]) * opacity; return a < 0.004 ? null : [...v, a];
  }
  alpha(a) { const k = a.toFixed(2); if (!this.alphas.has(k)) this.alphas.set(k, 'A' + this.alphas.size); return '/' + this.alphas.get(k) + ' gs'; }
  round(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2); if (r < 0.3) return this.add(n2(x), n2(y), n2(w), n2(h), 're'); const k = r * 0.4477, X = x + w, Y = y + h, p = (...v) => v.map(n2).join(' ');
    this.add(p(x + r, y), 'm', p(X - r, y), 'l', p(X - k, y, X, y + k, X, y + r), 'c', p(X, Y - r), 'l', p(X, Y - k, X - k, Y, X - r, Y), 'c', p(x + r, Y), 'l', p(x + k, Y, x, Y - k, x, Y - r), 'c', p(x, y + r), 'l', p(x, y + k, x + k, y, x + r, y), 'c h');
  }
  font(bold, size) { return `${bold ? 'bold' : 'normal'} ${size}px Helvetica, Arial, sans-serif`; }
  // s at (x, y: baseline); width: what it takes on the page (the text is fitted to it)
  text(s, x, y, size, bold, c, { width, anchor = 'start', halo } = {}) {
    s = s.normalize('NFC'); if (!s.trim() || !c) return; this.pen.font = this.font(bold, size); const own = this.pen.measureText(s).width || 1, w = width ?? own; if (anchor !== 'start') x -= anchor === 'end' ? w : w / 2;
    const code = [...s].flatMap(q => { q = NEAR[q] || q; let v = q.codePointAt(0); if (WIN[q]) return [WIN[q]]; if (v < 256) return [v]; q = q.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); v = q.codePointAt(0); return [v < 256 ? v : 63]; });
    const hex = '<' + code.map(v => v.toString(16).padStart(2, '0')).join('') + '>', put = m => this.add('BT', bold ? '/F2' : '/F1', n2(size), 'Tf', n2(100 * w / own), 'Tz', m, 'Tr', '1 0 0 -1', n2(x), n2(y), 'Tm', hex, 'Tj ET');
    this.add('q'); if (halo) { this.add(this.alpha(halo.c[3]), halo.c.slice(0, 3).map(n2).join(' '), 'RG', n2(halo.w), 'w 1 j'); put(1); }
    this.add(this.alpha(c[3]), c.slice(0, 3).map(n2).join(' '), 'rg'); put(0); this.add('Q');
  }
  // ---- the page
  page(root) { this.o = root.getBoundingClientRect(); this.w = this.o.width; this.h = root.scrollHeight; this.walk(root, 1); }
  walk(el, opacity) {
    const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return; opacity *= +s.opacity;
    const r = el.getBoundingClientRect(), x = r.left - this.o.left, y = r.top - this.o.top; if (el.tagName.toLowerCase() === 'svg') return this.svg(el, x, y, r, s, opacity);
    const bg = this.colour(s.backgroundColor, opacity); if (bg && r.width && r.height) { const rad = s.borderTopLeftRadius; this.add('q', this.alpha(bg[3]), bg.slice(0, 3).map(n2).join(' '), 'rg'); this.round(x, y, r.width, r.height, rad.endsWith('%') ? r.width * parseFloat(rad) / 100 : parseFloat(rad)); this.add('f Q'); }
    for (const [side, at] of [['Top', y], ['Bottom', y + r.height]]) { const w = parseFloat(s[`border${side}Width`]), c = this.colour(s[`border${side}Color`], opacity); if (w && c && s[`border${side}Style`] !== 'none') this.add('q', this.alpha(c[3]), c.slice(0, 3).map(n2).join(' '), 'RG', n2(w), 'w', n2(x), n2(at), 'm', n2(x + r.width), n2(at), 'l S Q'); }
    if (el.tagName === 'CANVAS') { const i = this.images.push({ data: el.toDataURL('image/jpeg', 0.9), w: el.width, h: el.height }) - 1; return this.add('q', n2(r.width), '0 0', n2(-r.height), n2(x), n2(y + r.height), `cm /I${i} Do Q`); }
    for (const c of el.childNodes) if (c.nodeType === 1) this.walk(c, opacity); else if (c.nodeType === 3 && c.data.trim()) this.lines(c, s, opacity);
  }
  lines(node, s, opacity) {
    const size = parseFloat(s.fontSize), bold = +s.fontWeight >= 600, c = this.colour(s.color, opacity), R = document.createRange(), L = []; this.pen.font = this.font(bold, size); const up = this.pen.measureText('x').fontBoundingBoxAscent;
    for (const m of node.data.matchAll(/\S+/g)) { R.setStart(node, m.index); R.setEnd(node, m.index + m[0].length); const r = R.getClientRects()[0]; if (!r) continue; const l = L[L.length - 1]; if (l && Math.abs(l.top - r.top) < 3) { l.t += ' ' + m[0]; l.right = r.right; } else L.push({ t: m[0], top: r.top, left: r.left, right: r.right }); }
    for (const l of L) this.text(l.t, l.left - this.o.left, l.top - this.o.top + up, size, bold, c, { width: l.right - l.left });
  }
  // ---- drawings
  path(d) {
    let x = 0, y = 0, x0 = 0, y0 = 0, cmd = ''; const t = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) || []; let i = 0; const out = [], num = () => +t[i++];
    while (i < t.length) {
      if (/[a-zA-Z]/.test(t[i])) cmd = t[i++];
      if (cmd === 'Z' || cmd === 'z') { out.push('h'); x = x0; y = y0; continue; }
      const rel = cmd === cmd.toLowerCase(), k = cmd.toUpperCase(), bx = rel ? x : 0, by = rel ? y : 0;
      if (k === 'H') x = bx + num(); else if (k === 'V') y = by + num(); else { x = bx + num(); y = by + num(); }
      if (k === 'M') { out.push(n2(x), n2(y), 'm'); x0 = x; y0 = y; cmd = rel ? 'l' : 'L'; } else out.push(n2(x), n2(y), 'l');
    }
    return out.join(' ');
  }
  svg(el, x, y, r, s, opacity) {
    const bg = this.colour(s.backgroundColor, opacity); if (bg) { this.add('q', this.alpha(bg[3]), bg.slice(0, 3).map(n2).join(' '), 'rg'); this.round(x, y, r.width, r.height, parseFloat(s.borderTopLeftRadius) || 0); this.add('f Q'); }
    const vb = el.viewBox.baseVal, k = r.width / vb.width; this.add('q', n2(k), '0 0', n2(k), n2(x), n2(y), 'cm');
    if (s.overflow === 'hidden') { this.round(0, 0, vb.width, vb.height, parseFloat(s.borderTopLeftRadius) || 0); this.add('W n'); }
    this.shapes(el, opacity); this.add('Q');
  }
  shapes(el, opacity) {
    for (const e of el.children) {
      const tag = e.tagName.toLowerCase(); if (tag === 'defs') continue; const s = getComputedStyle(e), a = opacity * s.opacity, at = q => +e.getAttribute(q);
      if (tag === 'g') { this.add('q'); const c = (e.getAttribute('clip-path') || '').match(/#([^)]+)/); if (c) this.add(this.path(e.ownerSVGElement.querySelector('#' + c[1] + ' path').getAttribute('d')), 'W n'); this.shapes(e, a); this.add('Q'); continue; }
      const fill = this.colour(s.fill, a * s.fillOpacity), sw = parseFloat(s.strokeWidth), stroke = sw ? this.colour(s.stroke, a * s.strokeOpacity) : null;
      if (tag === 'text') { this.text(e.textContent, at('x'), at('y'), parseFloat(s.fontSize), +s.fontWeight >= 600, fill, { anchor: e.getAttribute('text-anchor') || 'start', halo: stroke && { c: stroke, w: sw } }); continue; }
      if (!fill && !stroke) continue; this.add('q', this.alpha((fill || stroke)[3]));
      if (fill) this.add(fill.slice(0, 3).map(n2).join(' '), 'rg'); if (stroke) { this.add(stroke.slice(0, 3).map(n2).join(' '), 'RG', n2(sw), 'w', s.strokeLinecap === 'round' ? '1 J' : '0 J', s.strokeLinejoin === 'round' ? '1 j' : '0 j'); if (s.strokeDasharray !== 'none') this.add('[' + s.strokeDasharray.split(/[ ,]+/).map(v => n2(parseFloat(v))).join(' ') + '] 0 d'); }
      if (tag === 'path') this.add(this.path(e.getAttribute('d'))); else if (tag === 'rect') this.round(at('x'), at('y'), at('width'), at('height'), at('rx')); else if (tag === 'circle') this.round(at('cx') - at('r'), at('cy') - at('r'), 2 * at('r'), 2 * at('r'), at('r'));
      this.add(fill && stroke ? 'B' : fill ? 'f' : 'S', 'Q');
    }
  }
  // ---- the file
  async blob(title) {
    const enc = new TextEncoder(), parts = [], at = []; let pos = 0; const put = b => { b = typeof b === 'string' ? enc.encode(b) : b; parts.push(b); pos += b.length; };
    const obj = (i, head, stream) => { at[i] = pos; put(`${i} 0 obj\n${stream ? head.replace('>>', `/Length ${stream.length}>>`) : head}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
    const W = n2(this.w * PT), H = n2(this.h * PT), body = `q ${PT} 0 0 ${-PT} 0 ${H} cm\n${this.ops.join('\n')}\nQ`, packed = new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    const utf = 'FEFF' + [...Array(title.length).keys()].map(i => title.charCodeAt(i).toString(16).padStart(4, '0')).join(''), first = 8;
    put('%PDF-1.4\n%'); put(new Uint8Array([226, 227, 207, 211, 10]));
    obj(1, '<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</DisplayDocTitle true>> >>'); obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>');
    obj(3, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R/F2 6 0 R>>/ExtGState<<${[...this.alphas].map(([a, k]) => `/${k}<</ca ${a}/CA ${a}>>`).join('')}>>/XObject<<${this.images.map((_, i) => `/I${i} ${first + i} 0 R`).join('')}>> >> >>`);
    obj(4, '<</Filter/FlateDecode>>', packed); obj(5, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'); obj(6, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>'); obj(7, `<</Title<${utf}>/Creator(Field Tides)>>`);
    this.images.forEach((m, i) => obj(first + i, `<</Type/XObject/Subtype/Image/Width ${m.w}/Height ${m.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode>>`, Uint8Array.from(atob(m.data.split(',')[1]), c => c.charCodeAt(0))));
    const x = pos, n = first + this.images.length; put(`xref\n0 ${n}\n0000000000 65535 f \n` + at.slice(1).map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${n}/Root 1 0 R/Info 7 0 R>>\nstartxref\n${x}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
}
