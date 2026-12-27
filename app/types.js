// The guide to the tide types, over the tab in use: how they are read and decided, where they occur, and a few things to try.
// Letters, names, limits and colours come from the data file, and the texts and rules from guide.bin, which only that file opens.
'use strict';
const Guide = (() => {
  const TRAITS = ['group', 'range', 'waves', 'suffix'], NONE = '\u2013';
  let T = null, G = null, base = null, codes = null, m2 = null, canvas = null;   // T: counts by type; G: texts; base: the big map, for its coast
  const st = { pick: { group: new Set(), range: new Set(), waves: new Set(), suffix: new Set() }, code: null, own: false, look: 'group', sim: null, quiz: null, score: [0, 0], band: null };

  const letters = t => S.info.legend.filter(x => x.trait === t).map(x => x.letter), nameOf = (t, l) => legend(t, l)?.name || l;
  const split = c => { const [m, s = ''] = c.split('-'), r = [...m.slice(1)]; return { group: m[0], range: r.find(l => legend('range', l)) || '', waves: r.find(l => legend('waves', l)) || '', suffix: s }; };
  const pc = x => x === 0 ? '0%' : x < 0.001 ? 'under 0.1%' : x < 0.0995 ? (100 * x).toFixed(1) + '%' : x > 0.9999 ? '100%' : x > 0.995 ? 'over 99%' : Math.round(100 * x) + '%';
  const limits = k => S.info.limits.filter(x => x.column === k).map(x => x.limit), years = () => S.info.years.join('\u2013');
  const fill = s => s.replace(/\{(\w+)\}/g, (_, k) => k === 'years' ? years() : k === 'n' ? S.info.n.toLocaleString('en') : k === 'doubtful' ? T.doubtful.toLocaleString('en') : limits(k)[0]);
  const sq = (l, c, more = '') => `<b class="lt" style="background:${c};color:${lum(c) < 0.3 ? '#fff' : '#1a1a1a'}" ${more}>${esc(l)}</b>`, plain = 'color-mix(in srgb,var(--mid) 30%,var(--card))', soft = l => `<b class="lt" style="background:${plain}">${esc(l)}</b>`;
  const face = (t, l) => t === 'group' ? sq(l, colour(l)) : soft(t === 'suffix' && l !== NONE ? '-' + l : l);
  const words = c => { const p = split(c); return [nameOf('group', p.group), p.range && nameOf('range', p.range), p.waves && nameOf('waves', p.waves), ...[...p.suffix].map(l => nameOf('suffix', l))].filter(Boolean).map((x, i) => i ? x[0].toLowerCase() + x.slice(1) : x).join(', '); };
  const section = (n, title, sub, body) => `<section class="card" id="g${n}"><h2><i class="no">${n}</i>${esc(title)}</h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}${body}</section>`;

  // ---------------------------------------------------------------- the choice of types
  const fits = (p, t, set) => !set.size || (t === 'suffix' ? [...set].some(l => l === NONE ? !p.suffix : p.suffix.includes(l)) : set.has(p[t]));
  const chosen = (skip) => T.levels.map((c, i) => st.code && !skip ? c === st.code : TRAITS.every(t => t === skip || fits(T.parts[i], t, st.pick[t])));
  const sum = (a, f) => a.reduce((s, x, i) => s + (f[i] ? x : 0), 0);
  const all = () => !st.code && TRAITS.every(t => !st.pick[t].size);
  const label = () => all() ? 'All tide types' : st.code || TRAITS.filter(t => st.pick[t].size).map(t => [...st.pick[t]].map(l => t === 'suffix' ? (l === NONE ? 'no ending' : '-' + l) : l).join(' or ')).join(', ');
  function pickOnly(o) { for (const t of TRAITS) st.pick[t] = new Set(o[t] || []); st.code = o.code || null; if (st.code) { const p = split(st.code); for (const t of TRAITS) st.pick[t] = new Set(t === 'suffix' ? p.suffix ? [...p.suffix] : [NONE] : p[t] ? [p[t]] : []); } }
  function toggle(t, l) { st.code = null; const s = st.pick[t]; s.has(l) ? s.delete(l) : s.add(l); }

  const chips = () => TRAITS.map((t, k) => {
    const f = chosen(t), sets = [...letters(t), ...(t === 'suffix' ? [NONE] : [])];
    return `<div class="pickrow"><span>${G ? esc(G.order[k][1]) : ''}</span><div>${sets.map(l => { const w = T.levels.reduce((s, c, i) => s + (f[i] && fits(T.parts[i], t, new Set([l])) ? T.w[i] : 0), 0), on = st.pick[t].has(l); return `<button data-pick="${t}" data-l="${esc(l)}" class="${on ? 'on' : ''} ${w || on ? '' : 'none'}" aria-pressed="${on}" aria-label="${esc(l === NONE ? 'No ending' : nameOf(t, l))}">${face(t, l)}<small>${esc(l === NONE ? 'None' : nameOf(t, l))}</small></button>`; }).join('')}</div></div>`;
  }).join('');
  function result() {
    const f = chosen(), w = sum(T.w, f), k = f.filter(Boolean).length, one = k === 1 ? T.levels[f.indexOf(true)] : null;
    if (!k) return '<p class="big"><small>No coast like this</small></p><p class="lead2">These letters never come together. The faded ones have no coast with the others you chose.</p>';
    return `<p class="big">${pc(w / T.all)}<small> of the world\u2019s coast</small></p><p class="lead2">${one ? `${one}: ${esc(words(one))}` : `${k} types${all() ? ' in all' : ' have these letters'}`}</p>`;
  }

  // ---------------------------------------------------------------- where they are
  const stack = (by, total) => { let x = 0; return letters('group').map(g => { const v = by[g] || 0, r = v ? `<i style="left:${(100 * x / total).toFixed(2)}%;width:${(100 * v / total).toFixed(2)}%;background:${colour(g)}"></i>` : ''; x += v; return r; }).join(''); };
  // weight of the chosen types in each place (a: types by places), by main letter
  const parts = (a, k, j, f) => { const by = {}; let s = 0; for (let i = 0; i < T.levels.length; i++) if (f[i]) { const v = a[i * k + j]; if (v) { by[T.parts[i].group] = (by[T.parts[i].group] || 0) + v; s += v; } } return { by, s }; };
  const key = () => { const f = chosen(), l = new Set(T.parts.filter((p, i) => f[i]).map(p => p.group)); return `<div class="key">${letters('group').filter(g => l.has(g)).map(g => `<span><i style="background:${colour(g)}"></i>${g}</span>`).join('')}</div>`; };
  const howBar = () => all() ? '' : `<div class="seg" role="group" aria-label="What the bars show">${[[false, 'Of the coast there'], [true, 'Of these types']].map(([k, n]) => `<button data-own="${k}" class="${st.own === k ? 'on' : ''}" aria-pressed="${st.own === k}">${n}</button>`).join('')}</div>`;
  function latitudes() {
    const f = chosen(), total = sum(T.w, f), rows = []; for (let j = 35; j >= 0; j--) { const p = parts(T.band, 36, j, f); rows.push({ j, ...p, all: T.bands[j] }); }
    while (rows.length && !rows[0].all) rows.shift(); while (rows.length && !rows[rows.length - 1].all) rows.pop();
    const v = r => st.own && !all() ? (total ? r.s / total : 0) : r.all ? r.s / r.all : 0, top = Math.max(...rows.map(v), 1e-9), x = ticks(0, top, 3), hi = Math.max(top, x[x.length - 1]), H = 11, X = u => 46 + u / hi * 292, h = rows.length * H, edge = j => { const d = j * 5 - 90; return d ? Math.abs(d) + '\u00b0' + (d > 0 ? 'N' : 'S') : '0\u00b0'; };
    const dec = x.length > 1 && x[1] - x[0] < 0.0099 ? 1 : 0;
    return `<p class="lead2" id="gBand" role="status">${band(rows)}</p><svg class="plot" id="gLat" viewBox="0 0 350 ${h + 26}" role="img" aria-label="Share by latitude">` + x.map(t => `<path class="grid" d="M${f1(X(t))} 4V${h + 6}"/><text class="ax" x="${f1(X(t))}" y="${h + 20}" text-anchor="middle">${(100 * t).toFixed(dec)}%</text>`).join('') +
      rows.map((r, i) => { const y = 5 + i * H; let a = 0; return `<g data-band="${r.j}">` + rect(0, y, 350, y + H, st.band === r.j ? 'bandon' : 'hit') + letters('group').map(g => { const u = r.by[g]; if (!u) return ''; const q = u / r.s * v(r), s = `<rect x="${f1(X(a))}" y="${y + 1}" width="${Math.max(0.6, X(a + q) - X(a)).toFixed(1)}" height="${H - 2}" fill="${colour(g)}"/>`; a += q; return s; }).join('') + '</g>'; }).join('') +
      rows.map((r, i) => (r.j * 5 - 90 + 5) % 20 === 0 ? `<text class="ax" x="40" y="${5 + i * H + 4}" text-anchor="end">${edge(r.j + 1)}</text>` : '').join('') + '<path class="base" d="M46 4V' + (h + 6) + '"/></svg>';
  }
  function band(rows) {
    const r = rows.find(r => r.j === st.band), f = chosen(), total = sum(T.w, f); if (!r) return 'Tap a bar to read it';
    const a = r.j * 5 - 90, n = a >= 0 ? `${a} to ${a + 5}\u00b0N` : `${-a - 5} to ${-a}\u00b0S`; if (!r.all) return `${n}: no coast`;
    if (all()) { const g = Object.entries(r.by).sort((p, q) => q[1] - p[1]).slice(0, 3).map(([l, v]) => `${l} ${pc(v / r.s)}`).join(', '); return `${n}: ${g}`; } return `${n}: ${pc(r.s / r.all)} of the coast there, ${pc(total ? r.s / total : 0)} of these types`;
  }
  function continents() {
    if (!T.cont) return '<p class="lead2">Needs the newest data file.</p>'; const f = chosen(), total = sum(T.w, f), k = T.lands.length;
    const v = T.lands.map((n, j) => { const p = parts(T.cont, k, j, f); return { n, ...p, v: st.own ? (total ? p.s / total : 0) : p.s / T.conts[j] }; }), top = Math.max(...v.map(x => x.v), 1e-9);
    if (all()) return '<p class="lead2">Bars: the types of each continent. Numbers: its share of the world\u2019s coast</p>' + v.sort((a, b) => b.s - a.s).map(c => `<div class="hbar"><span>${c.n}</span><div><div>${stack(c.by, c.s)}</div></div><em>${pc(c.s / T.all)}</em></div>`).join('');
    return v.sort((a, b) => b.v - a.v || a.n.localeCompare(b.n)).map(c => `<div class="hbar"><span>${c.n}</span><div>${c.s ? `<div style="width:${(100 * c.v / top).toFixed(1)}%">${stack(c.by, c.s)}</div>` : ''}</div><em>${pc(c.v)}</em></div>`).join('');
  }
  function commonest() {
    const f = chosen(), total = sum(T.w, f), l = T.levels.map((c, i) => [c, T.w[i], i]).filter(x => f[x[2]]).sort((a, b) => b[1] - a[1]), top = l.slice(0, 12); if (!l.length) return '<p class="lead2">None</p>';
    return top.map(([c, w]) => `<button class="hbar code1" data-code="${c}"><span>${c}</span><div><div style="width:${(100 * w / top[0][1]).toFixed(1)}%"><i style="left:0;width:100%;background:${colour(c)}"></i></div></div><em>${pc(w / T.all)}</em></button>`).join('') + (l.length > 12 ? `<p class="lead2" style="margin-top:8px">And ${l.length - 12} rarer types, ${pc(l.slice(12).reduce((s, x) => s + x[1], 0) / T.all)} of the coast together</p>` : '');
  }
  function sites() {
    const ok = new Set(T.levels.filter((c, i) => chosen()[i])), typed = S.info.sites.filter(s => inst(s) && s.code), l = typed.filter(s => ok.has(s.code)).map(s => ({ ...s, km: kmB(S.place, s) })).sort((a, b) => a.km - b.km);
    return `<p class="lead2">${l.length} of ${typed.length} installed sites${l.length ? '. Nearest to ' + esc(title(S.place)) + ':' : ''}</p>` + l.slice(0, 5).map(s => placeRow(s, km(s.km))).join('');
  }
  const FOLLOW = { g7: () => howBar() + key() + latitudes(), g8: () => howBar() + key() + continents(), g9: commonest, g10: sites };
  const strip = () => `<div class="chose"><span>${esc(label())}</span><button data-to="g6">Change</button></div>`;
  function follow() {
    $('gChips').innerHTML = chips(); $('gOut').innerHTML = result(); $('gAll').disabled = all();
    for (const k in FOLLOW) $(k).querySelector('.body').innerHTML = strip() + FOLLOW[k](); if (m2) { m2.on = Uint8Array.from(chosen(), Number); m2.draw(); }
  }

  // ---------------------------------------------------------------- the map: it moves sideways and with two fingers in the page, freely over the whole screen
  function mapBox() {
    if (!canvas) {
      canvas = document.createElement('canvas'); m2 = new TideMap(canvas, base.ask, tapped); for (const k of ['coast', 'colours', 'ids', 'px', 'py', 'group']) m2[k] = base[k];
      m2.codes = codes; m2.x = 0.5; m2.y = 0.44; m2.z = 0;
    }
    $('gMap').replaceChildren(canvas); m2.on = Uint8Array.from(chosen(), Number); m2.resize();
  }
  async function tapped(t) {
    const say = h => { for (const i of ['gHere', 'gHere2']) if ($(i)) $(i).innerHTML = h; }, reach = Math.min(500, Math.max(10, 30 * 40075 * Math.cos(t.lat * Math.PI / 180) / m2.scale)), s = await ask('shore', { lat: t.lat, lon: t.lon, reach });
    if (!s) { m2.pick = null; m2.draw(); return say('<span>No coast here</span>'); }
    const n = await ask('near', s); if (!n) return; m2.pick = { lat: s.lat, lon: s.lon }; m2.draw();
    say(`<span><b>${n.code}</b> ${esc(words(n.code))}</span><button data-code="${n.code}">Only this type</button>`);
  }
  function whole(open) {
    if (!open) { const w = $('gWhole'); if (w) { w.remove(); if ($('gMap')) mapBox(); } return; }
    const w = document.createElement('div'); w.id = 'gWhole'; w.innerHTML = `<div class="pic"></div><div class="top"><button class="btn" id="gLess">Done</button></div><div class="under"><p>${esc(label())}</p><div id="gHere2" class="here2">${$('gHere').innerHTML}</div></div>`; document.body.append(w); w.querySelector('.pic').append(canvas); m2.resize();
    on(w, 'click', e => { if (e.target.id === 'gLess') whole(false); const c = e.target.closest('[data-code]'); if (c) { pickOnly({ code: c.dataset.code }); follow(); w.querySelector('.under p').textContent = label(); } });
  }

  // ---------------------------------------------------------------- how a type is decided
  const SHOW = { m: v => v.toFixed(1) + ' m', cm: v => Math.round(100 * v) + ' cm', pct: v => Math.round(100 * v) + '%', hour: v => clockOf(Math.round(60 * v)), n: v => v.toFixed(2) };
  // G.sliders: { what: [name, least, most, step, unit, (words for 0)] }; G.rules with op 'yes' are asked, not measured
  const slid = (k, v) => !v && G.sliders[k][5] || SHOW[G.sliders[k][4]](v), asked = () => G.rules.find(r => r.op === 'yes');
  const holds = (r, x) => !r.k ? true : r.op === 'yes' ? !!x : x === null || x === undefined ? false : (t => r.op === '>=' ? x >= t : r.op === '>' ? x > t : x < t)(r.limit ?? limits(r.k)[0]);
  // the type of a shore with these values: { code, by: the rule that gave the first letter }
  function decide(v) {
    const by = G.rules.findIndex(r => holds(r, v[r.k])), g = G.rules[by].letter, drop = G.drop[g] || [], cut = q => { const x = v[q.k]; return x === null || x === undefined ? q.none || '' : q.letters[limits(q.k).filter(t => x >= t).length]; };
    const suf = letters('suffix').filter(l => v[l] && !drop.includes(l)).join(''); return { by, code: g + ['range', 'waves'].filter(t => !drop.includes(t)).map(t => cut(G.cuts[t])).join('') + (suf && '-' + suf) };
  }
  const near = (x, a, b, s) => Math.max(a, Math.min(b, Math.round(x / s) * s));
  function here() {   // the open place, as positions of the sliders
    const { v, code } = S.place, p = split(code), o = { range: v.range, hs: v.rtr ? v.range / v.rtr : 0, air: (v.weather_ratio || 0) * v.range, form_factor: v.form_factor ?? 0, extreme_hour_r: v.extreme_hour_r ?? 1, noon_share: v.noon_share ?? 0, extreme_hour: v.extreme_hour ?? 12 };
    for (const k in G.sliders) { const [, a, b, s] = G.sliders[k]; o[k] = near(o[k], a, b, s); } o[asked().k] = p.group === asked().letter; for (const l of letters('suffix')) o[l] = p.suffix.includes(l); return o;
  }
  const values = o => ({ ...o, rtr: o.hs ? o.range / o.hs : null, weather_ratio: o.range ? o.air / o.range : 99 });
  const shown = (r, x) => r.op === 'yes' ? (x ? 'Yes' : 'No') : x > 98 ? 'very high' : r.pct ? Math.round(100 * x) + '%' : r.hour ? clockOf(Math.round(60 * x)) : x.toFixed(2);
  const big = c => { const p = split(c); return `<div class="code2">${sq(p.group, colour(c))}${[p.range, p.waves].filter(Boolean).map(soft).join('')}${p.suffix ? `<b class="dash">-</b>${[...p.suffix].map(soft).join('')}` : ''}</div><p class="lead2">${esc(words(c))}</p>`; };
  function steps(v, by) {
    return '<ol class="steps">' + G.rules.map((r, i) => `<li class="${i < by ? 'no1' : i === by ? 'yes' : 'off'}">${i === by ? sq(r.letter, colour(r.letter)) : soft(r.letter)}<div><h3>${esc(r.ask)}</h3><p>${esc(fill(r.how))}</p>${r.k ? i <= by ? `<p class="here">${i === by ? 'Yes' : 'No'}${r.op === 'yes' ? '' : `: ${shown(r, v[r.k])}`}</p>` : '<p class="here">Not asked</p>' : i === by ? '<p class="here">Yes</p>' : '<p class="here">Not asked</p>'}</div></li>`).join('') + '</ol>';
  }
  function simOut() {
    const v = values(st.sim), d = decide(v), w = T.levels.indexOf(d.code), h = here(), same = Object.keys(h).every(k => h[k] === st.sim[k]);
    $('gSim').innerHTML = big(d.code) + `<p class="lead2">${w < 0 ? 'No coast in the world has this type' : pc(T.w[w] / T.all) + ' of the world\u2019s coast'}${same && d.code !== S.place.code ? `. The map has ${S.place.code} here: close to a limit, small differences count` : ''}</p>`; $('gSteps').innerHTML = steps(v, d.by); $('gShow').disabled = w < 0; $('gShow').dataset.code = d.code; $('gBack').disabled = same;
    for (const k in G.sliders) $('o_' + k).textContent = slid(k, st.sim[k]); for (const b of document.querySelectorAll('[data-flip]')) { const x = !!st.sim[b.dataset.flip]; b.className = 'btn ' + (x ? 'flip' : ''); b.setAttribute('aria-pressed', x); }
  }
  const simForm = () => Object.entries(G.sliders).map(([k, [n, a, b, s]]) => `<label class="slide"><span>${esc(n)}<output id="o_${k}"></output></span><input type="range" data-sim="${k}" min="${a}" max="${b}" step="${s}"></label>`).join('') + `<div class="row"><button data-flip="${asked().k}">${esc(asked().v)}</button>${letters('suffix').map(l => `<button data-flip="${l}">${esc(nameOf('suffix', l))}</button>`).join('')}</div>`;

  // ---------------------------------------------------------------- a real shore to work out
  async function next() {
    const old = st.quiz?.group, l = letters('group').filter(g => g !== old); let q; const group = l[Math.floor(Math.random() * l.length)];
    for (let i = 0; i < 20; i++) { q = await ask('guess', { group }); if (G.rules[G.rules.findIndex(r => holds(r, { ...q.v, [asked().k]: group === asked().letter }[r.k]))].letter === group) break; }   // (not one so near a limit that its rounded numbers say otherwise)
    st.quiz = { ...q, said: null }; if ($('gQuiz')) quiz();
  }
  function quiz() {
    const q = st.quiz, v = { ...q.v, [asked().k]: q.group === asked().letter }, by = G.rules.findIndex(r => r.letter === q.group), f = [[G.sliders.range[0], slid('range', v.range)], ...G.rules.filter(r => r.k).map(r => [r.v, v[r.k] === null ? 'unknown' : shown(r, v[r.k])])];
    $('gQuiz').innerHTML = `<p class="big"><small>${esc(q.name || coord(q.lat, q.lon))}</small></p><p class="lead2">${esc(q.name ? coord(q.lat, q.lon) : '')}</p><dl class="two">${f.map(([a, b]) => fact(a, b)).join('')}</dl><h3>Which first letter?</h3><div class="ans">${letters('group').map(l => `<button data-ans="${l}" ${q.said ? 'disabled' : ''} class="${q.said ? l === q.group ? 'right' : l === q.said ? 'wrong' : 'dim' : ''}" aria-label="${esc(nameOf('group', l))}">${sq(l, colour(l))}</button>`).join('')}</div>` +
      (q.said ? `<p class="verdict" role="status">${q.said === q.group ? 'Right' : 'Not quite'}: ${q.group}, ${esc(nameOf('group', q.group).toLowerCase())}</p><p class="lead2">${esc(by === G.rules.length - 1 ? G.rules[by].how + '.' : G.rules[by].ask + ' Yes.')}${by ? ' The questions before it are answered with no.' : ''} Its full type is ${q.code}.</p><div class="row"><button class="btn main" id="gNext">Next shore</button><button class="btn" data-code="${q.code}">Show ${q.code} on the map</button></div>` : '') + (st.score[1] ? `<p class="lead2" style="margin-top:8px">${st.score[0]} right of ${st.score[1]}</p>` : '');
  }

  // ---------------------------------------------------------------- the page
  function look() {   // the letter of the open place that is being explained
    const p = split(S.place.code), t = st.look, says = k => p[k] ? [...p[k]].map(x => `<h3>${esc((k === 'suffix' ? '-' : '') + x + ': ' + nameOf(k, x))}</h3><p class="lead2">${esc(legend(k, x).description)}</p>`).join('') : `<p class="lead2">Nothing here in ${S.place.code}</p>`;
    // all the explanations lie on top of each other and one shows, so that the card is always as tall as the longest
    $('gRead').innerHTML = `<div class="code2">${TRAITS.map(k => `<button data-look="${k}" class="${k === t ? 'on' : ''}" aria-pressed="${k === t}" aria-label="${esc(G ? G.order[TRAITS.indexOf(k)][2] : k)}">${k === 'group' ? sq(p.group, colour(p.group)) : p[k] ? soft((k === 'suffix' ? '-' : '') + p[k]) : soft('\u00a0')}</button>`).join('')}</div><div class="pile">${TRAITS.map((k, i) => `<div class="${k === t ? '' : 'under0'}" ${k === t ? '' : 'aria-hidden="true"'}><h3 class="q">${G ? esc(`${G.order[i][1]}. ${G.order[i][2]}`) : ''}</h3>${says(k)}</div>`).join('')}</div>`;
  }
  const rowsOf = t => letters(t).map(l => {
    const w = T.levels.reduce((s, c, i) => s + (T.parts[i][t].includes(l) ? T.w[i] : 0), 0), x = legend(t, l);
    return `<div class="trait">${face(t, l)}<div><h3>${esc(x.name)}<em>${pc(w / T.all)}</em></h3><p>${esc(x.description)}</p>${G && t === 'suffix' ? `<p>${esc(G.suffixes[l] || '')}</p>` : ''}${G && t === 'group' ? `<p class="fw">Field work: ${esc(G.field[l])}</p>` : ''}<button class="link" data-only="${t}" data-l="${l}">Show on the map</button></div></div>`;
  }).join('');
  const about = t => (G ? `<p class="lead2">${esc(G.about[t])}</p>` : '') + (t === 'group' && G ? `<p class="lead2" style="margin-top:6px">${esc(G.lows)}</p>` : '');

  function html() {
    if (!T) return '<p class="lead2">Counting the coast\u2026</p>'; const t = (n, title, tr) => section(n, title, 'Percentages: share of the world\u2019s coast', about(tr) + rowsOf(tr)), wait = n => `<div class="body"></div>`;
    const names = ['Reading a code', ...(G ? G.titles : ['First letter', 'Second letter', 'Third letter', 'Endings']), 'Explore the types', 'By latitude', 'By continent', 'Commonest types', 'CCTBON sites', ...(G ? ['How a type is decided', 'Test yourself', 'Good to know', 'Reference'] : [])];
    return card('Contents', '', `<div class="toc">${names.map((n, i) => `<button data-to="g${i + 1}"><i class="no">${i + 1}</i>${n}</button>`).join('')}</div>`) +
      section(1, names[0], '', (G ? G.intro.map(x => `<p class="para">${esc(x)}</p>`).join('') : '') + `<p class="sub" style="margin-top:12px">${esc(title(S.place))}. Tap each letter</p><div id="gRead"></div>`) +
      t(2, names[1], 'group') + t(3, names[2], 'range') + t(4, names[3], 'waves') + t(5, names[4], 'suffix') +
      section(6, names[5], 'Choose letters: several in a row mean any of them. Cards 7 to 10 follow', `<div class="pic" id="gMap"></div><div id="gHere" class="here2"><span>Tap the coast for its type</span></div><div class="row tools"><button class="btn" id="gIn" aria-label="Zoom in">+</button><button class="btn" id="gOutz" aria-label="Zoom out">\u2212</button><button class="btn" id="gFull">Full screen</button></div><div id="gOut" class="out" role="status"></div><div id="gChips"></div><div class="row"><button class="btn" id="gAll">All types</button><button class="btn" data-code="${S.place.code}">Type of this site, ${S.place.code}</button></div>`) +
      section(7, names[6], 'Every 5\u00b0. Colours: first letter', wait()) + section(8, names[7], 'Colours: first letter', wait()) + section(9, names[8], 'Share of the world\u2019s coast. Tap one to see where it is', wait()) + section(10, names[9], '', wait()) +
      (G ? section(11, names[10], 'Questions in order: the first yes gives the first letter', `<p class="para">Starts with ${esc(title(S.place))}. Move the values and see what changes.</p><div class="simtop" id="gSim"></div>${simForm()}<div class="row"><button class="btn" id="gBack">Back to this site</button><button class="btn" id="gShow">Show on the map</button></div><h3>Things to try</h3><ul class="tips">${G.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul><h3>The questions</h3><div id="gSteps"></div>`) +
        section(12, names[11], 'A real shore: use the questions of card 11', '<div id="gQuiz"></div>') +
        section(13, names[12], '', `<dl class="one">${G.know.map(([a, b]) => fact(a, fill(b))).join('')}</dl>`) +
        section(14, names[13], '', `<p class="para">${esc(G.paper.authors)}<br><b>${esc(G.paper.title)}</b><br>${esc(G.paper.state)}</p><p class="lead2">${esc(G.paper.note)}</p><dl>${G.refs.map(([a, b, more, url]) => fact(a, fill(b), more).replace('</dd>', url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url.replace('https://', ''))}</a></dd>` : '</dd>')).join('')}</dl>`) : '<p class="foot">The rest of this guide needs the data file it was made for.</p>');
  }
  function live() {
    if (!T) return; const m = $('main'); st.sim = G && here(); st.band = null; look(); mapBox(); follow(); if (G) { $('gSteps').parentNode.querySelectorAll('[data-sim]').forEach(i => i.value = st.sim[i.dataset.sim]); simOut(); st.quiz ? quiz() : next(); }
    if (live.on) return; live.on = true;
    on(m, 'input', e => { const k = e.target.dataset?.sim; if (k) { st.sim[k] = +e.target.value; simOut(); } });
    on(m, 'click', e => {
      if (S.tab !== 'info') return; const q = s => e.target.closest(s), go = i => { const s = $(i); m.scrollTo({ top: s.offsetTop - m.offsetTop - 50, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }; let b;
      if (q('#gTop')) m.scrollTo({ top: 0 }); else if (b = q('[data-to]')) go(b.dataset.to); else if (b = q('[data-look]')) { st.look = b.dataset.look; look(); } else if (b = q('[data-pick]')) { toggle(b.dataset.pick, b.dataset.l); follow(); } else if (b = q('[data-only]')) { pickOnly({ [b.dataset.only]: [b.dataset.l] }); follow(); go('g6'); }
      else if (b = q('[data-code]')) { pickOnly({ code: b.dataset.code }); follow(); go('g6'); } else if (b = q('[data-own]')) { st.own = b.dataset.own === 'true'; follow(); } else if (b = q('[data-band]')) { st.band = +b.dataset.band; follow(); }
      else if (b = q('[data-flip]')) { st.sim[b.dataset.flip] = !st.sim[b.dataset.flip]; simOut(); } else if (b = q('[data-ans]')) { if (st.quiz.said) return; st.quiz.said = b.dataset.ans; st.score[1]++; if (st.quiz.said === st.quiz.group) st.score[0]++; quiz(); }
      else if (q('#gNext')) next(); else if (q('#gAll')) { pickOnly({}); follow(); } else if (q('#gFull')) whole(true); else if (q('#gIn') || q('#gOutz')) m2.zoomAt(m2.w / 2, m2.h / 2, m2.z + (q('#gIn') ? 1 : -1)); else if (q('#gBack')) { st.sim = here(); for (const i of m.querySelectorAll('[data-sim]')) i.value = st.sim[i.dataset.sim]; simOut(); }
    });
  }
  async function ready(big) { if (T) return; base = big; const r = await ask('types'); codes = r.codes; G = r.guide; T = { ...r, parts: r.levels.map(split) }; }
  const reset = () => { T = G = canvas = m2 = null; };   // (another data file)
  return { ready, html, live, reset, close: () => whole(false), redraw: () => m2 && m2.draw(), get isReady() { return !!T; } };
})();
