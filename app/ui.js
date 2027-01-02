// The page: chooses the place and the day, and shows what the worker calculates.
'use strict';
const $ = id => document.getElementById(id), on = (e, t, f) => e.addEventListener(t, f);
const store = { get: (k, d) => { try { return JSON.parse(localStorage[k]) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage[k] = JSON.stringify(v); } catch (e) { } } };
const S = { info: null, place: null, L: null, D: null, day: null, tab: store.get('tab', 'day'), seg: 'near', at: undefined, hpa: null, pick: 20, set: { person: 176, below: 5, ...store.get('settings', {}) }, favs: store.get('favs', []), recent: store.get('recent', []), names: store.get('names', {}) };
const K = 100 / (1025 * 9.81), TABS = {
  find: ['Find', '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>'], site: ['Site', '<path d="M12 21c5-6 7-9 7-12a7 7 0 0 0-14 0c0 3 2 6 7 12z"/><circle cx="12" cy="9" r="2.4"/>'], day: ['Field day', '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>'], mid: ['Mid-shore', '<path d="M2 20c4-1 5-12 9-13 3-.8 4 2 11 2M10 15h12M13 19h9"/>'],
  tides: ['Tides', '<path d="M2 12c3-9 6-9 9 0s6 9 11 0"/>'], logger: ['Logger', '<path d="M12 3v18M7 8h10v8H7zM10 12h4"/>'], map: ['Map', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18"/>']
};

// ---------------------------------------------------------------- worker
const worker = new Worker('worker.js'), waiting = new Map(); let nextId = 1;
worker.onmessage = ({ data: m }) => { const w = waiting.get(m.id); if (!w) return; if (m.progress !== undefined) return w.tell && w.tell(m.progress); waiting.delete(m.id); m.error ? w.no(new Error(m.error)) : w.yes(m.result); };
const ask = (job, arg, tell) => new Promise((yes, no) => { const id = nextId++; waiting.set(id, { yes, no, tell }); worker.postMessage({ id, job, arg }); });
let busyFor = 0; const busy = async p => { busyFor++; const t = setTimeout(() => $('busy').hidden = false, 120); try { return await p; } finally { clearTimeout(t); if (!--busyFor) $('busy').hidden = true; } };
let toastT; function toast(msg, act, f) { const t = $('toast'); t.innerHTML = `<span>${esc(msg)}</span>` + (act ? `<button>${esc(act)}</button>` : ''); t.hidden = false; clearTimeout(toastT); if (act) t.lastChild.onclick = () => { t.hidden = true; f(); }; else toastT = setTimeout(() => t.hidden = true, 4000); }

// ---------------------------------------------------------------- words
const coord = (lat, lon) => `${Math.abs(lat).toFixed(3)}\u00b0${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(3)}\u00b0${lon < 0 ? 'W' : 'E'}`;
const span = h => { const m = Math.round(Math.abs(h) * 60); return m < 60 ? m + ' min' : m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : m / 60 + ' h'; };
const hours = h => h > 0 && h < 9.95 ? h.toFixed(1) + ' h' : short(h);   // (averages: mostly a few hours)
const short = h => h >= 72 ? Math.round(h / 24) + ' days' : Math.round(h) + ' h', hcell = w => w ? ((m) => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'))(Math.round((w[1] - w[0]) / 60)) : '\u2013';
const pct = x => x > 0.99 ? Math.min(100 * x, 99.9).toFixed(1) + '%' : x < 0.005 ? 'less than 1%' : Math.round(100 * x) + '%', km = k => k < 10 ? k.toFixed(1) + ' km' : Math.round(k).toLocaleString('en') + ' km';
const colour = code => S.info.colours[(code || '')[0]] || '#7a868d', inst = s => s.status === 'installed';
const lum = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const legend = (t, l) => S.info.legend.find(x => x.trait === t && x.letter === l);
const fact = (l, v, more) => `<dt>${esc(l)}</dt><dd>${esc(v)}${[].concat(more || []).filter(Boolean).map(m => `<span>${esc(m)}</span>`).join('')}</dd>`;
const card = (title, sub, body) => `<section class="card">${title ? `<h2>${esc(title)}</h2>` : ''}${sub ? `<p class="sub">${esc(sub)}</p>` : ''}${body}</section>`;
const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr class="${r.c || ''}" ${r.day !== undefined ? `data-day="${r.day}"` : ''}>${r.v.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const longDay = d => `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dt(d * 86400).getUTCDay()]} ${dm(d)} ${dt(d * 86400).getUTCFullYear()}`;
const iso = d => dt(d * 86400).toISOString().slice(0, 10), usualHpa = () => S.place.v.pressure_hpa, shift = () => S.hpa === null ? 0 : (S.hpa - usualHpa()) * K;
const usualHour = () => { const v = S.place.v; return !'VD'.includes(S.place.code[0]) && v.extreme_hour_r >= 0.5 ? v.extreme_hour : null; };

// low tides of daytime only, or any
const inDay = o => o.any ? '' : ', in daytime';
const hmOn = t => { const k = Math.floor(t / 86400) - S.day; return hm(t) + (k ? ` (${num(k, 0).replace(/^(\d)/, '+$1')})` : ''); };   // (-1), (+1): the day before or after
// the clock in use: the place's own
const utc = h => { const m = Math.round(Math.abs(h) * 60); return 'UTC' + (h < 0 ? '\u2212' : '+') + Math.floor(m / 60) + (m % 60 ? ':' + String(m % 60).padStart(2, '0') : ''); };
const zone = () => { const [a, b] = S.D.utc, z = S.place.tz === 'America/Godthab' ? 'America/Nuuk' : S.place.tz; return `Local time, ${utc(a)}${a === b ? '' : ', then ' + utc(b)}${/^(Etc|UTC)/.test(z) ? '' : ` (${z.replace(/_/g, ' ')})`}`; };
const allDay = w => w[1] - w[0] > 88200;
const whenBar = () => S.paper ? '' : `<div class="seg" role="group" aria-label="Low tides to consider">${[[false, 'Daytime lows'], [true, 'Any low tide']].map(([k, n]) => `<button data-any="${k}" class="${!!S.set.any === k ? 'on' : ''}" aria-pressed="${!!S.set.any === k}">${n}</button>`).join('')}</div>`;
async function setAny(v) {
  if (v === !!S.set.any) return; S.set.any = v; store.set('settings', S.set); const p = S.place;
  for (const b of document.querySelectorAll('[data-any]')) { const on = b.dataset.any === String(v); b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on); }
  let r; try { r = await busy(ask('place', { q: S.recent[0], below: S.set.below, any: v })); } catch (e) { return toast(e.message); }
  if (S.place !== p || S.set.any !== v) return; S.L = r.long; S.at = undefined; await setDay(S.wanted, true);
}

// ---------------------------------------------------------------- place and day
async function openPlace(q, day) {
  let r; try { r = await busy(ask('place', { q, below: S.set.below, any: !!S.set.any })); } catch (e) { return toast(e.message); }
  if (!r) return toast('No tide data within 60 km of there.');
  S.place = r.place; S.L = r.long; S.today = r.today; S.hpa = null; S.pick = 20; S.at = undefined;
  const c = colour(r.place.code), st = document.documentElement.style, light = 1.05 / (lum(c) + 0.05) >= 3;
  st.setProperty('--tint', c); st.setProperty('--onTint', light ? '#fff' : '#1a1a1a'); st.setProperty('--tintText', 'color-mix(in srgb,' + c + ' 62%, var(--ink))');
  const keep = { site: q.site, label: q.label, lat: q.lat, lon: q.lon, tz: q.site ? q.tz : undefined, country: q.country, status: q.status, code: r.place.code, own: S.names[keyOf(q)]?.code };
  S.recent = [keep, ...S.recent.filter(x => !same(x, keep))].slice(0, 8); store.set('recent', S.recent);
  S.name = null; hidePlaces(); $('app').hidden = false; await nameIt(); drawHead(); await setDay(day ?? S.day ?? S.today);
}
const same = (a, b) => a && b && Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lon - b.lon) < 1e-4;
const FIRST = Date.UTC(2000, 2, 1) / 864e5, LAST = Date.UTC(2060, 8, 30) / 864e5;   // the days the tides can be calculated for
async function setDay(day, keepScroll) {
  day = Math.max(FIRST, Math.min(LAST, day));
  S.wanted = day; const D = await busy(ask('day', { day, shift: shift(), hours: S.set.visit })); if (S.wanted !== day) return;
  const moved = day !== S.day || !S.D; if (moved) S.year = S.picked = null; S.day = day; S.D = D; if (moved) { S.at = undefined; S.now = false; }
  store.set('last', { q: S.recent[0], day }); drawStrip(); draw(keepScroll ?? !moved);
}
// ---------------------------------------------------------------- names of new sites
const keyOf = p => p.lat.toFixed(4) + ',' + p.lon.toFixed(4), official = p => p.site && inst(p), codeOf = p => official(p) ? p.site : S.name ? S.name.code : '';
// a code for this place: { no } when it can't be used, { warn } for something to know. A code of an installed site is never given to another
const installedAs = code => S.info.sites.find(x => inst(x) && x.site === code);
function judge(code, p) {
  const s = installedAs(code); if (s) return { no: `${code} is already ${s.label}, installed in CCTBON. It can\u2019t be used for another site. Choose other letters.`, taken: true };
  if (!/^[a-z]{2}[a-z0-9]{3}$/.test(code)) return { no: 'Two letters, then three letters or numbers' };
  const k = Object.keys(S.names).find(k => S.names[k].code === code && k !== keyOf(p)); return k ? { warn: `${code} is free in CCTBON, but you also gave it to ${S.names[k].label || k}` } : { fine: `${code} is free` };
}
// an installed site that already goes by this name
function namesake(label, p) { const q = plainName(label).trim(); const s = q && S.info.sites.find(x => inst(x) && plainName(x.label).trim() === q); return s ? `There is already a site called ${s.label} in CCTBON (${s.site}, ${km(kmB(s, p))} away)` : ''; }
const PLAIN = { '\u00f8': 'o', '\u00e6': 'ae', '\u00f0': 'd', '\u00fe': 'th', '\u00df': 'ss', '\u0142': 'l', '\u0131': 'i', '\u0111': 'd' };
const plainName = v => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\u00f8\u00e6\u00f0\u00fe\u00df\u0142\u0131\u0111]/g, c => PLAIN[c]);
async function namesFor(p) {   // { name, ideas }: the name kept or suggested for a point, and other suggestions
  if (official(p)) return { name: null, ideas: { country: '', list: [] } }; const own = S.names[keyOf(p)]; let ideas = { country: '', list: [] }, name = null;
  try { ideas = await ask('names', { lat: p.lat, lon: p.lon, label: (own && own.label) || p.label, taken: Object.keys(S.names).filter(k => k !== keyOf(p)).map(k => S.names[k].code) }); } catch (e) { /* none */ }
  const now = own && installedAs(own.code), done = now && kmB(now, p) < 2;   // (the site itself, once CCTBON has it)
  if (own && (!now || done)) { name = { ...own, kept: true }; if (own.label) p.label = own.label; } else {   // (a code kept earlier goes once CCTBON installs a site with it)
    if (own) { if (own.label) p.label = own.label; S.clash = `${own.code} is now ${now.label} in CCTBON. This site needs another name.`; toast(S.clash); }
    if (ideas.list.length) name = { code: ideas.list[0].code, label: p.label || ideas.list[0].name };
  }
  return { name, ideas };
}
async function nameIt() { const { name, ideas } = await namesFor(S.place); S.name = name; S.ideas = ideas; }
const title = p => p.label || (S.name && S.name.label) || coord(p.lat, p.lon);
// how long a CCTBON site has been monitored
const longSince = d => { const n = S.today - Date.parse(d) / 864e5, y = (n / 365.25).toFixed(1).replace('.0', ''), m = Math.round(n / 30.44); return n >= 365 ? `${y} year${y === '1' ? '' : 's'}` : m >= 1 ? `${m} month${m === 1 ? '' : 's'}` : `${Math.max(0, n)} days`; };
function monitored(p) {
  const s = p.site && S.info.sites.find(x => x.site === p.site); if (!s || inst(s) && !s.since) return '';
  if (!inst(s)) return card('CCTBON monitoring', '', '<p class="lead2">Planned site, not monitored yet</p>');
  return card('CCTBON monitoring', '', `<p class="big"><small>Since </small>${dateOf(s.since)}</p><p class="lead2">${longSince(s.since)} until today. ${s.last ? 'Last download: ' + dateOf(s.last) : 'No download recorded on cctbon.org'}</p>`);
}
const dateOf = d => dm(Date.parse(d) / 864e5) + ' ' + d.slice(0, 4);
function editName(then, at = { p: S.place, name: S.name, ideas: S.ideas }) {
  const { p, ideas } = at, d = $('dialog'), cur = at.name || { code: ideas.country, label: '' };
  d.innerHTML = `<form method="dialog"><h2>Name this site</h2><p>CCTBON names: two letters for the country or territory and three for the place. It has to be the only one in the network.</p><div class="code"><input id="n1" maxlength="2" value="${esc(cur.code.slice(0, 2))}" aria-label="Country, two letters" autocapitalize="none" autocorrect="off" autocomplete="off" spellcheck="false"><input id="n2" maxlength="3" value="${esc(cur.code.slice(2))}" aria-label="Place, three letters" autocapitalize="none" autocorrect="off" autocomplete="off" spellcheck="false"></div><p id="n3" role="status"></p>` +
    (ideas.list.length ? `<div class="chips">${ideas.list.map((o, i) => `<button type="button" class="btn" data-idea="${i}"><b>${esc(o.code)}</b><span>${esc(o.name)}${o.own ? '' : ', ' + km(o.km)}</span></button>`).join('')}</div>` : `<p>${S.info.names ? 'No place names nearby.' : 'For suggestions, load the newer data file (Site, Settings).'}</p>`) +
    `<label class="full">Name<input id="n4" value="${esc(p.label || cur.label || '')}" autocomplete="off"></label><p id="n7" class="warn" role="status" hidden></p><p class="small">Checked against the cctbon.org list of ${dateOf(S.info.listed)}.</p><div class="row"><button type="button" class="btn" id="n5">Cancel</button><button class="btn main" id="n6">Keep this name</button></div></form>`;
  const code = () => ($('n1').value + $('n2').value).trim().toLowerCase(), check = () => {
    const v = judge(code(), p), l = namesake($('n4').value, p); $('n3').textContent = v.no || v.warn || v.fine; $('n3').className = v.no ? 'bad' : v.warn ? 'warn' : 'ok'; $('n7').textContent = l; $('n7').hidden = !l;
    $('n6').disabled = !!v.no; $('n6').textContent = v.taken ? 'Code taken' : 'Keep this name'; d.querySelector('.code').classList.toggle('taken', !!v.taken); return !v.no;
  };
  for (const i of ['n1', 'n2', 'n4']) on($(i), 'input', check); check(); $('n5').onclick = () => d.close();
  on(d.querySelector('form'), 'click', e => { const b = e.target.closest('[data-idea]'); if (!b) return; const o = ideas.list[+b.dataset.idea]; $('n1').value = o.code.slice(0, 2); $('n2').value = o.code.slice(2); $('n4').value = o.name; check(); });
  d.querySelector('form').onsubmit = e => { if (!check()) return e.preventDefault(); keepName({ code: code(), label: $('n4').value.trim() }, p); if (then) then(); }; d.showModal(); document.activeElement.blur();
}
function keepName(v, p = S.place) {
  if (installedAs(v.code)) return;
  S.names[keyOf(p)] = v; store.set('names', S.names); p.label = v.label || undefined;
  for (const l of [S.recent, S.favs]) for (const x of l) if (same(x, p)) { x.label = p.label; x.own = v.code; } store.set('recent', S.recent); store.set('favs', S.favs); if (S.place && same(p, S.place)) { S.name = { ...v, kept: true }; S.place.label = p.label; store.set('last', { q: S.recent[0], day: S.day }); drawHead(); draw(true); }
}

function drawHead() {
  const p = S.place, fav = S.favs.some(f => same(f, p));
  $('head').innerHTML = `<button class="who" id="who"><h1>${esc(title(p))}</h1>${codeOf(p) ? `<p class="cd">${esc(codeOf(p) + (official(p) || S.name.kept ? '' : ' (suggested)'))}</p>` : ''}<p>${esc(coord(p.lat, p.lon))}</p></button><div class="ics">${official(p) ? '' : '<button class="ic" id="rename" aria-label="Name this site"><svg viewBox="0 0 24 24"><path d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4"/></svg></button>'}<button class="ic ${fav ? 'on' : ''}" id="fav" aria-pressed="${fav}" aria-label="Favourite"><svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.3L12 17l-5.6 3.2 1.2-6.3L3 9.6l6.3-.8z"/></svg></button><button class="ic" id="info" aria-pressed="${S.tab === 'info'}" aria-label="Guide to the tide types"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.2"/><path d="M12 11v5.5M12 7.4v.2"/></svg></button><button class="ic" id="gear" aria-pressed="${S.tab === 'settings'}" aria-label="Settings"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.8 1.17V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-2.88-1.08l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 3.1 14H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.17-2.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 2.88 1.17l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.9 10H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></button></div>`;
  $('gear').onclick = () => over('settings'); $('info').onclick = () => over('info');
  $('who').onclick = () => goTab('find');
  if ($('rename')) $('rename').onclick = () => editName();
  $('fav').onclick = () => {
    if (fav) S.favs = S.favs.filter(f => !same(f, p)); else if (!official(p) && !S.name?.kept) return editName(() => $('fav').onclick()); else S.favs.push({ ...S.recent[0] });
    store.set('favs', S.favs); drawHead();
  };
  $('tabs').innerHTML = Object.entries(TABS).map(([k, [n, s]]) => `<button data-tab="${k}" class="${k === S.tab ? 'on' : ''}" ${k === S.tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24">${s}</svg>${n}</button>`).join('');
}
function goTab(t) {
  if (t === 'find') { if (!['find', ...OVER].includes(S.tab)) S.back = S.tab; S.tab = t; drawHead(); return showPlaces(); }
  S.tab = t; store.set('tab', t); hidePlaces(); drawHead(); draw();
}
// the settings, or the guide to the tide types, over the tab in use; the same button closes them, where the tab was left
const OVER = ['settings', 'info'];
async function over(t) {
  if (S.tab === t) { goTab(S.back); $('main').scrollTop = S.backY; return; }
  if (!OVER.includes(S.tab)) { S.back = S.tab === 'find' ? S.back || 'day' : S.tab; S.backY = $('main').scrollTop; } S.tab = t; drawHead(); draw();
  if (t === 'info' && !Guide.isReady) { try { await busy(Guide.ready(map)); } catch (e) { return toast(e.message); } if (S.tab === t) draw(); }
}
function drawStrip() {
  const more = '<button data-cal class="more" aria-label="Other days, in the calendar"><svg viewBox="0 0 24 24"><path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/></svg>More</button>';
  $('strip').innerHTML = more + S.D.days.map(d => `<button data-day="${d.day}" class="${d.day === S.day ? 'sel' : ''} ${d.day === S.today ? 'today' : ''} ${d.lowerThan >= 0.9 ? 'vlow' : ''}" aria-label="${longDay(d.day)}"><span>${wd(d.day)}</span><b>${dt(d.day * 86400).getUTCDate()}</b><i style="--k:${d.h === undefined ? 0 : (0.06 + 0.94 * d.lowerThan).toFixed(2)}"></i></button>`).join('') + more;
  const s = $('strip'), b = s.querySelector('.sel'); s.scrollLeft = b.offsetLeft - s.clientWidth / 2 + 23;
}

// ---------------------------------------------------------------- the calendar: any day, with how low its low tide gets (the phone's own date picker reports a change as soon as its month is turned)
function pickDay() {
  const d = $('dialog'), of = x => { const t = dt(x * 86400); return [t.getUTCFullYear(), t.getUTCMonth()]; }, first = (y, m) => Date.UTC(y, m, 1) / 864e5; let [y, m] = of(S.day);
  d.innerHTML = `<div class="cal"><div class="turn"><button id="c0" aria-label="Month before">\u2039</button><select id="cM" aria-label="Month">${MONTHS.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select><select id="cY" aria-label="Year">${Array.from({ length: of(LAST)[0] - of(FIRST)[0] + 1 }, (_, i) => `<option>${of(FIRST)[0] + i}</option>`).join('')}</select><button id="c1" aria-label="Month after">\u203a</button></div><div class="grid7 names">${[1, 2, 3, 4, 5, 6, 0].map(i => `<span>${DAYS[i]}</span>`).join('')}</div><div class="grid7" id="cD"></div><p class="small">Bars: how low the ${S.set.any ? 'low tide' : 'daytime low'} gets. No bar: ${S.set.any ? 'no low tide' : 'none in daytime'}.</p><div class="row"><button class="btn" id="cX">Close</button><button class="btn" id="cT">Today</button></div></div>`;
  const show = async () => {
    const a = first(y, m), n = first(y, m + 1) - a, lead = (dt(a * 86400).getUTCDay() + 6) % 7; $('cM').value = m; $('cY').value = y; $('c0').disabled = a <= FIRST; $('c1').disabled = a + n > LAST;
    $('cD').innerHTML = '<span></span>'.repeat(lead) + Array.from({ length: n }, (_, i) => { const k = a + i; return `<button data-day="${k}" class="${k === S.day ? 'sel' : ''} ${k === S.today ? 'today' : ''}" aria-label="${longDay(k)}" ${k < FIRST || k > LAST ? 'disabled' : ''}><b>${i + 1}</b><i style="--k:0"></i></button>`; }).join('');
    let v; try { v = await ask('lows', { day: a + 15 }); } catch (e) { return; }
    if ($('cD')) for (const x of v) { const b = $('cD').querySelector(`[data-day="${x.day}"]`); if (b && x.h !== undefined) { b.lastChild.style.setProperty('--k', (0.06 + 0.94 * x.lowerThan).toFixed(2)); if (x.lowerThan >= 0.9) b.classList.add('vlow'); } }
  }, turn = k => { [y, m] = of(Math.max(FIRST, Math.min(LAST, first(y, m + k)))); show(); };
  $('c0').onclick = () => turn(-1); $('c1').onclick = () => turn(1); $('cM').onchange = $('cY').onchange = () => { y = +$('cY').value; m = +$('cM').value; turn(0); };
  $('cX').onclick = () => d.close(); $('cT').onclick = () => { d.close(); setDay(S.today, true); }; $('cD').onclick = e => { const b = e.target.closest('[data-day]'); if (b) { d.close(); setDay(+b.dataset.day, true); } };
  show(); d.showModal(); document.activeElement.blur();
}

// ---------------------------------------------------------------- the whole year, to choose when to travel
const yearOf = d => dt(d * 86400).getUTCFullYear(), yearKey = y => [S.place.lat, S.place.lon, S.set.below, !!S.set.any, targetOf(), y].join();
// the level of the shore to reach: the middle of the low shore (the lower third of all tides) or of the mid-shore
const TARGETS = { low: ['Low shore', 'Middle of the low shore', L => (L.lowest + L.lower) / 2], mid: ['Mid-shore', 'Middle of the mid-shore', L => L.mid] };
const targetOf = () => TARGETS[S.set.target] ? S.set.target : 'mid', LEAST = 0.5;   // LEAST: hours out of the water for a day to count
async function yearDays(y) {
  const key = yearKey(y); if (S.yearly?.key === key) return S.yearly; const a = Math.max(FIRST, Date.UTC(y, 0, 1) / 864e5), b = Math.min(LAST, Date.UTC(y, 11, 31) / 864e5), mid = (a + b) >> 1;
  const v = (await ask('lows', { day: mid, reach: b - mid, level: TARGETS[targetOf()][2](S.L) })).filter(d => d.day >= a && d.day <= b); return S.yearly = { key, y, days: v };
}
// what can count: how good a day is by it (0 to 1, null: not known here) and what to say of it. Waves, wind, rain and air are those usual at that time of the year
const FACTORS = {
  low: { name: 'How low', is: d => d.lowerThan, say: d => `Low tide ${hm(d.local)}, ${num(d.h)} m, lower than ${pct(d.lowerThan)} of ${lowsOf(S.D)}` },
  dry: { name: 'Hours dry', is: (d, r) => r.long ? Math.min(1, dryOf(d) / r.long) : 0, say: d => `${TARGETS[targetOf()][1]} dry for ${allDay(d.work) ? 'the whole day' : span(dryOf(d))} of daytime` },
  waves: { name: 'Low waves', is: d => through(d.day, seaMonths()), say: (d, m) => { const s = S.place.season; return s?.waves?.[m] == null ? s?.ice?.[m] === 100 ? `Sea ice in ${MONTHS[m]}` : '' : `Waves usually ${s.waves[m].toFixed(1)} m in ${MONTHS[m]}, lower than usual here on ${s.waveCalm[m]}% of days${s.ice[m] >= 5 ? `; sea ice on ${s.ice[m]}%` : ''}`; } },
  wind: { name: 'Little wind', is: d => through(d.day, S.place.season?.windCalm?.map(x => x / 100)), say: (d, m) => S.place.season?.wind ? `Wind usually ${Math.round(3.6 * S.place.season.wind[m])} km/h in ${MONTHS[m]}, less than usual here on ${S.place.season.windCalm[m]}% of days` : '' },
  rain: { name: 'Little rain', is: d => through(d.day, S.place.season?.rain?.map(x => 1 - x / 100)), say: (d, m) => S.place.season?.rain ? `Rain on ${S.place.season.rain[m]}% of days in ${MONTHS[m]}` : '' },
  air: { name: 'Mild air', is: d => through(d.day, S.place.weather?.air.map(t => Math.max(0, Math.min(1, (t + 5) / 15, (35 - t) / 10)))), say: (d, m) => S.place.weather ? `Air usually ${Math.round(S.place.weather.air[m])} \u00b0C in ${MONTHS[m]}` : '' }
};
const dryOf = d => d.work ? Math.min(24, (d.work[1] - d.work[0]) / 3600) : 0, savedFactors = () => S.set.factors || Object.keys(FACTORS);
// with night lows too, the hours dry don't count: without daylight to fit in they say little more than how low the tide is, and can favour neap tides
const chosenFactors = () => { const v = Object.keys(FACTORS).filter(k => savedFactors().includes(k) && !(S.set.any && k === 'dry')); return v.length ? v : ['low']; };
const seaMonths = () => { const s = S.place.season; return s?.waveCalm && s.waveCalm.map((x, m) => x === null ? 0 : x / 100 * (1 - s.ice[m] / 100)); };
// a value by month, on a day: from the middle of one month to the middle of the next
function through(day, v) { if (!v) return null; const t = dt(day * 86400), x = t.getUTCMonth() + (t.getUTCDate() - 0.5) / new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate() - 0.5, i = Math.floor(x), k = x - i; return v[(i + 12) % 12] * (1 - k) + v[(i + 1) % 12] * k; }
// how much each counts: how low the tide is, twice (or once, by the user's choice); waves, by the tide of the site: as much as the others where its daily range equals the height of the waves, less where the tide is larger, up to twice where it is smaller
const twice = () => S.set.once !== true, waveWeight = () => { const q = S.place.v.rtr; return q === null || q === undefined ? 1 : 2 / (1 + q); }, weightOf = k => k === 'low' ? twice() ? 2 : 1 : k === 'waves' ? waveWeight() * JOBS[jobOf()][1] : k === 'rain' ? JOBS[jobOf()][1] : 1;
// what the visit is for, and how much that changes the weight of waves and rain: the equipment to install loggers can't take splash or rain, the one to download data is waterproof
const JOBS = { install: ['Install loggers', 1.5, 'installing needs equipment that splash and rain can damage'], download: ['Download data', 0.5, 'the equipment to download data is waterproof'] }, jobOf = () => JOBS[S.set.job] ? S.set.job : 'install';
const choice = (name, label, all, now) => `<div class="seg" role="group" aria-label="${label}">${Object.entries(all).map(([k, t]) => `<button data-${name}="${k}" class="${k === now ? 'on' : ''}" aria-pressed="${k === now}">${t[0]}</button>`).join('')}</div>`;
// how much waves and rain count here and why, for the note under the calendar
function weightNote() {
  const use = chosenFactors(), n = k => weightOf(k).toFixed(1), w = use.includes('waves'), r = use.includes('rain'), q = S.place.v.rtr; if (!w && !r) return '';
  return ` ${w ? `Waves count ${n('waves')} times here` : ''}${w && r ? ' and rain ' : r ? 'Rain counts ' : ''}${r ? `${n('rain')} times` : ''}: ${JOBS[jobOf()][2]}${w && q ? `, and the daily tide is ${q.toFixed(1)} times as high as the waves` : ''}.`;
}
const TIDAL = ['low', 'dry'], VERDICTS = ['Best', 'Good', 'Fair', 'Poor'];
// each day when the level is out of the water: the factors together (weighted geometric mean, so that a bad one is felt), then its place among the days of the year
function rate(r) {
  const can = d => d.h !== undefined && dryOf(d) >= LEAST, lows = r.days.filter(can); r.flat = S.place.v.range !== null && S.place.v.range < 0.1 || !r.days.some(d => d.h !== undefined); r.can = lows.length;   // (flat: hardly any tide, so that only the rest can count)
  const days = r.flat ? r.days : lows, use = chosenFactors().filter(k => !r.flat || !TIDAL.includes(k)), h = days.map(dryOf).sort((a, b) => a - b); r.long = h[Math.floor(0.9 * h.length)] || 0;
  for (const d of r.days) { d.score = d.rank = undefined; if (!r.flat && !can(d)) continue; const v = use.map(k => [FACTORS[k].is(d, r), weightOf(k)]).filter(x => x[0] !== null && !isNaN(x[0])), all = v.reduce((s, x) => s + x[1], 0); d.score = all ? Math.exp(v.reduce((s, x) => s + x[1] * Math.log(Math.max(0.02, x[0])), 0) / all) : 0; }
  const all = days.map(d => d.score).sort((a, b) => a - b), below = (x, eq) => { let a = 0, b = all.length; while (a < b) { const m = (a + b) >> 1; if (all[m] < x - 1e-9 || eq && all[m] <= x + 1e-9) a = m + 1; else b = m; } return a; };
  for (const d of days) d.rank = (below(d.score) + below(d.score, true)) / 2 / all.length; return r;
}
const verdict = d => LOWNESS.findIndex(q => d.rank >= q[0]);
function yearCard() {
  const y = S.paper || !S.year ? yearOf(S.day) : S.year, r = S.yearly?.key === yearKey(y) ? S.yearly : null, use = chosenFactors();
  return card('When to go', S.paper ? `${JOBS[jobOf()][0]}. ${TARGETS[targetOf()][1]}. Each day by: ${use.map(k => FACTORS[k].name.toLowerCase() + (k === 'low' && twice() ? ' (twice)' : '')).join(', ')}${S.set.any ? '; night lows count' : '; daytime lows only'}` : 'Each day by how good it should be for field work here, compared with the rest of the year. Choose what the visit is for, the shore level to reach, and what counts:',
    (S.paper ? '' : choice('job', 'What the visit is for', JOBS, jobOf()) + choice('target', 'Shore level to reach', TARGETS, targetOf()) + `<div class="picks" role="group" aria-label="What counts">${Object.entries(FACTORS).map(([k, f]) => `<button data-factor="${k}" class="${use.includes(k) ? k === 'low' && twice() ? 'on two' : 'on' : S.set.any && k === 'dry' ? 'idle' : ''}" ${S.set.any && k === 'dry' ? 'aria-disabled="true"' : ''} aria-pressed="${use.includes(k)}">${f.name}</button>`).join('')}<button data-night class="${S.set.any ? 'on' : ''}" aria-pressed="${!!S.set.any}">Night lows too</button></div><p class="sub lead2 hint">Tap \u201cHow low\u201d again to count it twice, once or not at all.</p>`) +
    (S.paper ? `<p class="big">${y}</p>` : `<div class="turn"><button data-turn="-1" aria-label="Year before" ${y <= yearOf(FIRST) ? 'disabled' : ''}>\u2039</button><b>${y}</b><button data-turn="1" aria-label="Year after" ${y >= yearOf(LAST) ? 'disabled' : ''}>\u203a</button></div>`) + `<div id="${S.paper ? '' : 'year'}" class="yearBox">${r ? yearPlot(r) : ''}</div>`);
}
function yearPlot(r) {
  rate(r); const v = r.days, per = Array(12).fill(0); for (const d of v) if (d.rank !== undefined && verdict(d) === 0) per[dt(d.day * 86400).getUTCMonth()]++;
  const top = per.map((n, m) => [n, m]).filter(x => x[0]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 3), dates = (a, b) => dt(a * 86400).getUTCMonth() === dt(b * 86400).getUTCMonth() ? `${dt(a * 86400).getUTCDate()} to ${dm(b)}` : `${dm(a)} to ${dm(b)}`;
  // the best trips: five days in a row, apart from each other
  const runs = v.slice(4).map((_, i) => ({ i, s: v.slice(i, i + 5).reduce((s, d) => s + (d.rank || 0), 0) })).sort((a, b) => b.s - a.s || a.i - b.i), trips = []; for (const t of runs) if (trips.length < 3 && trips.every(q => Math.abs(q.i - t.i) > 7)) trips.push(t);
  const away = ['waves', 'wind', 'rain', 'air'].filter(k => chosenFactors().includes(k) && FACTORS[k].is(v[0], r) === null).map(k => FACTORS[k].name.toLowerCase());
  return `<div class="keys">${VERDICTS.map((n, i) => `<span><i class="q${i}"></i>${n}</span>`).join('')}<span><i class="none"></i>${S.set.any ? 'Under water' : 'Under water in daytime'}</span></div><div class="scrub">${Charts.year(r.y, v, S.day, S.today)}</div>` + (S.paper ? '' : '<div class="chosen"><div id="yearDay" role="status">Tap a day to see why</div></div>') +
    '<dl>' + (r.flat ? '' : fact('Days', `${r.can} of ${v.length}`, `${TARGETS[targetOf()][1]} (${num(TARGETS[targetOf()][2](S.L))} m) dry for half an hour or more${S.set.any ? '' : ' in daytime'}`)) + (v.some(d => d.rank > 0.5 + 1e-9) ? fact('Best trips', dates(v[trips[0].i].day, v[trips[0].i + 4].day), ['Five days in a row', ...trips.slice(1).map(t => 'Then ' + dates(v[t.i].day, v[t.i + 4].day))]) + (top.length ? fact('Best months', top.map(x => MONTHS[x[1]]).join(', '), `With ${top.map(x => x[0]).join(', ')} of the best days`) : '') : '') + '</dl>' +
    `<p class="sub lead2" style="margin:10px 0 0">Waves, wind, rain and air are the usual ones of each month (${S.info.years.join('\u2013')}), not a forecast. Waves are those of the open sea nearby.${r.flat ? ' There is hardly any tide here, so it doesn\u2019t count.' : ''}${weightNote()}${away.length ? ` Not known here: ${away.join(', ')}.` : ''}</p>`;
}
async function drawYear() { const y = S.year || yearOf(S.day); let r; try { r = await yearDays(y); } catch (e) { return; } if ($('year') && r.key === yearKey(S.year || yearOf(S.day))) $('year').innerHTML = yearPlot(r); }
// a factor in or out: only the calendar changes
function setFactor(b) {
  const k = b.dataset.factor; if (S.set.any && k === 'dry') return toast('Hours dry counts daylight, so only with daytime lows.');
  const v = chosenFactors(), once = k === 'low' && v.includes(k) && twice(), w = once ? v : v.includes(k) ? v.filter(x => x !== k) : [...v, k]; if (k === 'low' && !once && v.length === 1 && v[0] === k) w.push(k);   // (alone, it only goes between once and twice)
  if (!w.length) return toast('Something has to count.');
  S.set.factors = S.set.any && savedFactors().includes('dry') ? [...w, 'dry'] : w; if (k === 'low') S.set.once = once; store.set('settings', S.set); b.className = w.includes(k) ? k === 'low' && twice() ? 'on two' : 'on' : ''; b.setAttribute('aria-pressed', w.includes(k)); const day = S.picked; drawYear().then(() => { if (day) showInYear(day); });
}
function choose(name, k) {   // one of the two choices above the factors: job or target
  if (k === (name === 'job' ? jobOf() : targetOf())) return; S.set[name] = k; store.set('settings', S.set);
  for (const b of document.querySelectorAll(`[data-${name}]`)) { b.className = b.dataset[name] === k ? 'on' : ''; b.setAttribute('aria-pressed', b.dataset[name] === k); }
  const day = S.picked; drawYear().then(() => { if (day) showInYear(day); });
}
function pickInYear(e) {
  const s = e.target.closest('.year'); if (!s || !S.yearly) return; const b = s.getBoundingClientRect(), k = 350 / b.width, y = S.yearly.y, m = Math.max(0, Math.min(11, Math.floor(((e.clientY - b.top) * k - 16) / 23))), n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - b.left) * k - 30) / 10.3)));
  showInYear(Date.UTC(y, m, i + 1) / 864e5);
}
function showInYear(day) {
  const r = S.yearly, d = r.days.find(x => x.day === day), q = document.querySelector('#year .mark'), t = dt(day * 86400), m = t.getUTCMonth(); if (!d || !q) return; S.picked = day; q.setAttribute('x', 30 + (t.getUTCDate() - 1) * 10.3); q.setAttribute('y', 15.5 + m * 23);
  $('yearDay').innerHTML = `<p><b>${longDay(day)}</b><button class="btn" id="yearGo" data-open="${day}">Open</button></p>` + (d.rank === undefined ? `<span>${d.h === undefined ? S.set.any ? 'No low tide' : 'No low tide in daytime' : `${TARGETS[targetOf()][1]} (${num(TARGETS[targetOf()][2](S.L))} m) ${dryOf(d) ? `dry for only ${span(dryOf(d))}` : 'under water'}: low tide ${hm(d.local)}, ${num(d.h)} m`}</span>` : `<span><b>${VERDICTS[verdict(d)]}</b>, better than ${pct(d.rank)} of the ${r.flat ? 'year\u2019s days' : 'days you can work'}</span>` + chosenFactors().filter(k => !r.flat || !TIDAL.includes(k)).map(k => FACTORS[k].say(d, m)).filter(Boolean).map(x => `<span>${esc(x)}</span>`).join(''));
}

// ---------------------------------------------------------------- the user's own hours on the shore
const clockOf = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), dryTime = v => v.reduce((s, x) => s + x[1] - x[0], 0), cm = v => Math.round(100 * v) + ' cm';
function visitCard() {
  const v = S.set.visit; if (S.paper && !v) return '';
  if (!v) return card('Your visit', 'Say when you can be there, to see what the shore is like in that time', '<div class="row"><button class="btn main" id="vSet">Set my hours</button></div>');
  if (S.paper) return card('Your visit', '', `<p class="big">${clockOf(v[0])}<small> to </small>${clockOf(v[1])}</p>` + visitOut());
  return card('Your visit', '', `<div class="hours"><label>Arrive<input type="time" id="vFrom" value="${clockOf(v[0])}" required></label><label>Leave<input type="time" id="vTo" value="${clockOf(v[1])}" required></label><button class="btn" id="vClear">Clear</button></div><div id="visitOut">${visitOut()}</div>`);
}
function visitOut() {
  const { D, L } = S, V = D.visit, len = V.to - V.from, all = t => t >= len - 90, low = V.lows.reduce((p, e) => !p || e.h < p.h ? e : p, null), way = t => t > 0 ? 'rising' : 'falling';
  const level = (n, i) => { const v = V.dry[i], t = dryTime(v); return fact(n, !v.length ? 'Under water all the time' : all(t) ? 'Dry all the time' : 'Dry ' + v.map(x => `${hmOn(x[0])} to ${hmOn(x[1])}`).join(' and '), v.length && !all(t) ? `${span(t / 3600)}, ${pct(t / len)} of the visit` : ''); };
  const from = h => { const k = h - L.mid; return Math.abs(k) < 0.005 ? 'At the middle of the mid-shore' : `${num(Math.abs(k))} m ${k < 0 ? 'below' : 'above'} the middle of the mid-shore`; }, reach = L.lower - V.lowest.h, B = V.best, t1 = dryTime(V.dry[1]);
  return `<dl>${fact('Low tide', low ? `${hmOn(low.local)}, during the visit` : V.near ? `${span(V.near.gap / 3600)} ${V.near.before ? 'before you arrive' : 'after you leave'}` : 'None near', low ? [`${span((low.local - V.from) / 3600)} after you arrive`, `${span((V.to - low.local) / 3600)} before you leave`] : V.near ? `At ${hmOn(V.near.local)}` : '')}` +
    fact('Arriving', `Water at ${num(V.arrive.h)} m, ${way(V.arrive.trend)}`, from(V.arrive.h)) + fact('Lowest water', `${num(V.lowest.h)} m at ${hmOn(V.lowest.local)}`, reach >= 0 ? `The whole mid-shore, and ${num(reach)} m below it` : V.lowest.h < L.upper ? `The top ${pct((L.upper - V.lowest.h) / (L.upper - L.lower))} of the mid-shore` : 'The mid-shore stays under water') + fact('Leaving', `Water at ${num(V.leave.h)} m, ${way(V.leave.trend)}`, from(V.leave.h)) +
    level('Lower edge', 0) + level('Middle', 1) + level('Upper edge', 2) +
    fact('Fastest rise', V.rise < 0.005 ? 'The water doesn\u2019t rise' : `${cm(V.rise)} in 10 min`, V.rise < 0.005 ? '' : `From ${hmOn(V.riseAt)}`) + (V.back !== null ? fact('Way back', `Middle covered at ${hmOn(V.back)}`, `${span((V.back - V.to) / 3600)} after you leave`) : '') +
    fact('Sun', V.sun[1] < -0.8 ? 'Down all the time' : `${V.sun[0] < 0 ? 'Down' : Math.round(V.sun[0]) + '\u00b0'} to ${Math.round(V.sun[1])}\u00b0 high`, V.dark > 0 && !D.any ? `Too dark for ${span(V.dark / 3600)}` : '') +
    (B ? B.dry > t1 + 600 || t1 < 600 && B.dry > t1 ? fact('Better hours', `${hmOn(B.local)} to ${hmOn(B.local + len)}`, `As long, with the middle dry for ${span(B.dry / 3600)}`) : fact('Better hours', B.dry < 60 ? 'None this day' : 'No, these are the best', B.dry < 60 ? 'The middle of the mid-shore stays under water' : 'For the time with the middle dry') : '') + '</dl>' +
    `<h3>The same hours on other days</h3><div class="tight">${table(['Day', 'Lowest', 'm', 'Middle dry'], V.days.map(d => ({ c: d.day === S.day ? 'f' : '', day: d.day, v: [`${wd(d.day)} ${dm(d.day)}`, hm(d.lowest.local), num(d.lowest.h), d.dry ? all(d.dry) ? 'all the time' : span(d.dry / 3600) : '\u2013'] })))}</div><p class="sub lead2" style="margin:8px 0 0">Heights from mean sea level, without waves: they reach higher.</p>`;
}
// the results follow the hours as they are chosen; the rest of the page only when the picker closes, which drawing would close too
async function setVisit(v, all) {
  S.set.visit = v; store.set('settings', S.set); const day = S.day, D = await ask('day', { day, shift: shift(), hours: v }); if (S.day !== day || S.set.visit !== v) return;
  S.D = D; if (all || !$('visitOut')) draw(true); else $('visitOut').innerHTML = visitOut();
}
// to begin with: an hour and a half either side of the low, on quarters of an hour
const firstHours = () => { const l = S.D.low, m = l ? Math.round((l.local - S.day * 86400) / 900) * 15 : 690; return [m - 90, m + 90].map(x => (x + 1440) % 1440); };

// ---------------------------------------------------------------- sections
const VIEWS = {
  day() {
    const { D, L, place: p } = S, l = D.low; if (!l) return noLow();
    const r = l.lowerThan, u = l.light ? usualHour() : null, dh = l.light ? l.hour - 12 : (l.hour + 12) % 24 - 12, W = D.hours[1].work, o = D.any && D.other;
    const row = (n, i) => { const w = D.hours[i].work, d = D.hours[i].dry; return w ? fact(n, allDay(w) ? 'Dry all day' : `${hmOn(w[0])} to ${hmOn(w[1])}`, allDay(w) ? '' : [span((w[1] - w[0]) / 3600) + ' to work', w[1] < d[1] - 60 ? 'Until dark: the water is back later' : '', w[0] > d[0] + 60 ? 'From first light' : '']) : fact(n, 'Stays under water'); };
    return whenBar() + card('', '', `<p class="big">${hm(l.local)} <small>${num(l.h)} m</small></p><p class="lead2">Low tide${!D.any ? '' : l.light ? ' in daytime' : ' at night'}, from mean sea level</p><dl>` +
      fact('How low', LOWNESS.find(q => r >= q[0])[1] + ' for this site', `Lower than ${pct(r)} of ${lowsOf(D)}`) +
      fact('How often', l.daysAYear < 1 ? 'Less than one day a year' : `About ${Math.round(l.daysAYear)} days a year`, 'This low or lower') +
      fact('Sun', l.elev >= 3 ? Math.round(l.elev) + '\u00b0 high' : l.elev > -1 ? 'On the horizon' : l.elev > -6 ? 'Just below the horizon' : Math.round(-l.elev) + '\u00b0 below the horizon', (n => Math.abs(dh) < 0.25 ? 'At ' + n : span(dh) + (dh < 0 ? ' before ' : ' after ') + n)(l.light ? 'solar noon' : 'solar midnight')) +
      (o ? fact('Other low', `${hm(o.local)}, ${num(o.h)} m`, o.light ? 'In daytime' : 'At night') : '') +
      (u !== null ? fact('Usual hour', Math.abs(l.hour - u) < 0.75 ? 'About this one' : span(l.hour - u) + (l.hour > u ? ' earlier' : ' later'), 'For the lowest lows near midday') : '') +
      (D.best && D.best.day !== S.day ? fact('Best nearby', `${wd(D.best.day)} ${dm(D.best.day)}, ${hm(D.best.local)}`, `${num(D.best.h)} m, within two weeks`) : '') + '</dl>') + visitCard() +
      card('The day at a glance', `Yellow: middle of the mid-shore dry${inDay(D)}. Grey band: mid-shore. Dark: night${D.visit ? '. Outlined: your visit' : ''}`, Charts.day(D, L, shift())) +
      card('Working hours', '', `<p class="big">${!W ? '<small>Under water all day</small>' : allDay(W) ? '<small>Dry all day</small>' : `${hm(W[0])}<small> to </small>${hm(W[1])}`}</p><p class="lead2">Middle of the mid-shore out of the water${inDay(D)}${W && !allDay(W) && Math.floor(W[1] / 86400) > S.day ? ', until the next day' : W && !allDay(W) && Math.floor(W[0] / 86400) < S.day ? ', from the day before' : ''}</p><dl>${row('Lower edge', 0)}${row('Upper edge', 2)}${fact('Water back', `${num(D.rise)} m up in 2 h`, 'After the low tide')}${D.sun ? fact('Sun up', D.sun[1] - D.sun[0] >= 86000 ? 'All day' : `${hm(D.sun[0])} to ${hm(D.sun[1])}`, D.sun[1] - D.sun[0] < 86000 ? span((D.sun[1] - D.sun[0]) / 3600) : '') : fact('Sun up', 'Not this day')}</dl>`) +
      card('If the day has to change', `Lowest ${D.any ? 'low tide' : 'daytime low'} of each day${D.any ? ' (n: at night)' : ''}. Dry: middle of the mid-shore${inDay(D)}` + (S.paper ? '' : '. Tap a day to open it'), '<div class="tight">' + table(['Day', 'Low', 'm', 'Dry', 'h:min'], D.days.filter(d => Math.abs(d.day - S.day) <= 5).map(d => ({ c: d.day === S.day ? 'f' : '', day: d.day, v: [`${wd(d.day)} ${dm(d.day)}`, d.h === undefined ? '\u2013' : hm(d.local) + (D.any && !d.light ? ' n' : ''), d.h === undefined ? '' : num(d.h), !d.work ? '\u2013' : allDay(d.work) ? 'all day' : `${hm(d.work[0])}\u2013${hm(d.work[1])}`, d.work && allDay(d.work) ? '' : hcell(d.work)] }))) + '</div>') + yearCard();
  },
  mid() {
    const { D, L, place: p } = S, l = D.low; if (S.at === undefined) S.at = l ? l.local : S.day * 86400 + 43200;
    const u = usualHpa(), len = L.upper - L.lower;
    return (S.paper ? paperShore() : card('', '', '<div id="live"></div>')) +
      (l ? card('How far up is the mid-shore, by time?', 'Metres above the water; minus: under water', table(['Time', 'Lower', 'Middle', 'Upper'], D.table.map(r => ({ c: r.low ? 'f' : '', v: [hm(r.local) + (r.low ? ' low' : ''), num(L.lower - r.water), num(L.mid - r.water), num(L.upper - r.water)] })))) +
        (u ? card('How far up is its middle, by air pressure?', `Metres above the water; columns: hPa at sea level (usual here: ${Math.round(u)})`, table(['Time', ...steps(p).map(String)], D.table.filter(r => Math.abs(r.local - l.local) <= 7500).map(r => ({ c: r.low ? 'f' : '', v: [hm(r.local), ...steps(p).map(h => num(L.mid - r.water + (h - u) * K - shift()))] })))) : '') +
        card('When is each height out of the water?', "Height above the water at this day's low; grey: mid-shore. \u22121, +1: the day before or after", table(['Height', 'Out at', 'Back at', 'h:min'], [...D.heights].reverse().map(h => { const w = h.dry; return { c: h.mid ? 'g' : '', v: !w ? [h.above.toFixed(1) + ' m', '\u2013', '\u2013', '\u2013'] : w[1] - w[0] > 88200 ? [h.above.toFixed(1) + ' m', 'dry all day', '', ''] : [h.above.toFixed(1) + ' m', hmOn(w[0]), hmOn(w[1]), hcell(w)] }; }))) : '') +
      card('Shore levels', 'Metres from mean sea level. Bars: how often the water is at each level; grey: mid-shore', Charts.levels(L, D, shift()) + `<dl>${fact('Mid-shore length', num(len) + ' m')}${fact('Tidal range', num(D.range) + ' m, ' + dm(S.day), num(L.highest - L.lowest) + ' m, full range')}</dl>`);
  },
  tides() {
    const { D, L } = S, seg = S.paper ? '' : `<div class="seg"><button data-seg="near" class="${S.seg === 'near' ? 'on' : ''}">Around the day</button><button data-seg="long" class="${S.seg === 'long' ? 'on' : ''}">Long term</button></div>`, m = dt(S.day * 86400).getUTCMonth(), l = D.low;
    if (S.seg === 'near') return seg + card('High and low tides', "To middle: metres above (+) or below (\u2212) the mid-shore's middle", table(['Day', 'Time', 'Tide', 'm', 'To middle'], D.tides.map(e => ({ c: e.day === S.day ? 'f' : '', v: [`${wd(e.day)} ${dm(e.day)}`, hm(e.local), e.kind === 'low' ? 'Low' : 'High', num(e.h), num(e.h - L.mid).replace(/^(\d)/, '+$1')] })))) +
      card('Water level (m)', `Circles: ${lowsOf(D)}; grey band: mid-shore`, Charts.around(D, L)) + card(LowsOf(D) + ' two weeks either side (m)', `Dashed: a tenth of all ${lowsOf(D)} are lower`, Charts.month(D, L));
    return seg + (L.lowHist ? card(`How low ${lowsOf(L)} get (m)`, l ? `Line: this day's low, lower than ${pct(l.lowerThan)} of them` : '', Charts.hist(L.lowHist, l && l.h, 'Heights of ' + lowsOf(L))) + card(`Hour of ${lowsOf(L)} (m)`, 'Hours from solar noon.' + (usualHour() !== null ? ' Thick line: usual hour of the lowest lows near midday' : ''), Charts.cloud(L, D, 'hour', usualHour())) + card(LowsOf(L) + ' through the year (m)', 'Lines: the lowest and highest of each time of the year', Charts.cloud(L, D, 'doy')) : '') +
      card('Daily tidal ranges (m)', 'Highest minus lowest water; line: this day', Charts.hist(L.rangeHist, D.range, 'Daily tidal ranges', true)) + card('Tidal range, year by year (m)', 'Lowest and highest tide of each year; grey: mid-shore', Charts.years(L)) + card('Chance of a workable day, by month', L.any ? 'Days with 3 h or more with the middle dry, day or night' : 'Days with 3 h or more of daytime with the middle dry', Charts.bars(L.chance, m)) + `<p class="foot">From the tides of ${L.years.join('\u2013')}.</p>`;
  },
  logger() {
    const { L } = S, mid = L.mid, m = dt(S.day * 86400).getUTCMonth(), st = (L.highest - L.lowest) / 12, step = st >= 0.5 ? 1 : st >= 0.2 ? 0.5 : st >= 0.1 ? 0.2 : 0.1, rows = [];
    for (let k = Math.floor((L.highest - mid) / step); mid + k * step >= L.lowest; k--) { const v = mid + k * step, x = (v - L.lowest) / (L.highest - L.lowest) * 40, o = L.logger[Math.round(x)]; rows.push({ c: v >= L.lower - 1e-9 && v <= L.upper + 1e-9 ? 'g' : '', v: [k ? num(100 * k * step, 0).replace(/^(\d)/, '+$1') + '\u00a0cm' : 'Middle', Math.round(100 * o.wet) + '%', ...(S.set.mean ? [hours(o.dryMean), hours(o.underMean)] : [short(o.dry), short(o.under)])] }); }
    return (S.paper ? '' : card('What if the logger can\u2019t go at the middle?', 'Drag to a height. Bars: share of the time under water; grey: mid-shore', `<div class="seg" role="group" aria-label="Time dry and wet">${[[false, 'Longest'], [true, 'Average']].map(([k, n]) => `<button data-mean="${k}" class="${!!S.set.mean === k ? 'on' : ''}" aria-pressed="${!!S.set.mean === k}">${n}</button>`).join('')}</div>` + '<div id="logLive"></div>')) + card('By height', 'From the middle of the mid-shore, without waves. ' + (S.set.mean ? 'Average: mean time in a row out of the water, and under it' : 'Longest: in a row in a usual year'), table(['Height', 'Under water', ...(S.set.mean ? ['Average dry', 'Average wet'] : ['Longest dry', 'Longest wet'])], rows)) +
      card('Hours in the sun, by month', 'Mean hours a day out of the water with the sun up. Dashed: this month', Charts.sunHours(L, m)) + `<p class="foot">From the tides of ${L.years.join('\u2013')}.</p>`;
  },
  map() {
    const p = S.place, at = `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
    return '<div id="offshore"></div>' + card('Nearest CCTBON sites', 'Coast coloured by tide type', '<div class="pic" id="near"></div>') +
      SHOTS.map(([id, name, m]) => card(name, `${m >= 1000 ? m / 1000 + ' km' : m + ' m'} across, north up. Tap to move the spot`, `<div class="pic" id="${id}"></div>`)).join('') +
      `<div class="row"><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/@?api=1&map_action=map&center=${at}&zoom=17&basemap=satellite">Google Maps satellite</a></div><p class="foot">Satellite pictures: Esri, Maxar, Earthstar Geographics and the GIS User Community. They need internet and may be some years old.</p>`;
  },
  site() {
    const { place: p, info } = S, v = p.v, c = p.code, [main, suf = ''] = c.split('-'), m = dt(S.day * 86400).getUTCMonth(), w = p.weather, u = usualHour(), h2 = h => { const x = Math.round(h * 60); return String(Math.floor(x / 60) % 24).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
    const t = (tr, l, here) => { const x = legend(tr, l); return x ? `<div class="trait"><b>${l}</b><div><h3>${esc(x.name)}</h3><p>${esc(x.description)}</p>${here ? `<p class="here">Here: ${esc(here)}</p>` : ''}</div></div>` : ''; };
    const letters = [...main.slice(1)].map(l => legend('range', l) ? t('range', l, v.range.toFixed(1) + ' m') : t('waves', l, v.rtr !== null ? v.rtr.toFixed(1) + ' times' : '')).join('');
    const others = info.sites.filter(s => inst(s) && !same(s, p)), typed = others.filter(s => s.code), near = others.map(s => ({ ...s, km: kmB(p, s) })).sort((a, b) => a.km - b.km).slice(0, 4), sameType = typed.filter(s => s.code === c).length;
    return monitored(p) + card(`Tide type ${c}`, '', t('group', c[0], u !== null ? 'about ' + h2(u) + ' solar time' : '') + letters + [...suf].map(l => t('suffix', l)).join('') + `<p class="lead2" style="margin-top:12px">${v.weather_ratio !== null ? `Air pressure alone can move the water about ${(v.weather_ratio * v.range / 2).toFixed(1)} m up or down.` : ''} ${p.doubtful ? 'The tide model is known to be unreliable here: check with a tide table.' : ''}</p>`) +
      card('About the site', '', '<dl>' + (codeOf(p) ? fact('Site name', codeOf(p), official(p) ? '' : installedAs(S.name.code) ? 'Now installed in CCTBON' : S.name.kept ? 'Your choice, not in CCTBON yet' : 'Suggested, not in CCTBON yet') : '') + fact('Position', coord(p.lat, p.lon), [`Tides from the FES point ${km(p.km)} away`, zone()]) + (w ? fact('Air', `${Math.round(w.air[m])} \u00b0C in ${MONTHS[m]}`, 'Mean of day and night') + fact('Wind', `Usually ${Math.round(3.6 * w.wind)} km/h`, `Over ${Math.round(3.6 * w.windy)} km/h a tenth of the time`) + (w.waves !== null ? fact('Waves', `${w.waves.toFixed(1)} m, yearly mean`, [`Calmest month: ${w.calm.toFixed(1)} m`, `Roughest month: ${w.rough.toFixed(1)} m`, 'Open sea nearby: less in shelter']) : '') : '') + '</dl>' + (S.paper ? '' : `<div class="row">${official(p) ? '' : '<button class="btn" id="rename2">Change name</button>'}<button class="btn" id="toWidget">Copy for the widget</button><a class="btn" href="https://maps.apple.com/?ll=${p.lat},${p.lon}&q=${encodeURIComponent(p.label || 'Shore')}&t=k" target="_blank" rel="noopener">Open in Apple Maps</a></div>`)) +
      fetchCard(p.fetch) +
      (w ? card('Air temperature through the year', 'Mean by month (\u00b0C)', Charts.months(w.air, m, '')) : '') +
      card('Nearest CCTBON sites', '', near.map(s => placeRow(s, km(s.km))).join('')) +
      card('What CCTBON already covers', `Mean daily range (m) by latitude, installed sites; yellow: this one. ${sameType} of ${typed.length} have this tide type`, Charts.coverage(info.sites, p)) +
      (S.paper ? `<p class="foot">Tides: generated using FES2022b products, produced by LEGOS, NOVELTIS and CLS Ocean and Climate Division, funded by CNES, distributed by AVISO. Tide types and weather: tidescape, ${info.years.join('\u2013')} (ERA5 and WAVERYS, Copernicus). Fetch: computed from \u00a9 OpenStreetMap contributors (ODbL). Coastline: GSHHG. Place names: GeoNames (CC BY 4.0). Not for navigation.</p>` : '');
  },
  // for the whole app, whatever the site (the gear at the top)
  settings() {
    const { info } = S;
    return card('For the whole app', '', `<div class="set"><label for="person">Your height</label><select id="person">${['none', ...Array.from({ length: 71 }, (_, i) => 140 + i)].map(h => `<option value="${h}" ${String(S.set.person ?? 'none') === String(h) ? 'selected' : ''}>${h === 'none' ? 'No person' : h + ' cm'}</option>`).join('')}</select></div><div class="set"><label for="below">Daytime: sun down to</label><select id="below">${[[-10, '10\u00b0 above the horizon'], [-5, '5\u00b0 above the horizon'], [0, 'the horizon'], [5, '5\u00b0 below the horizon'], [10, '10\u00b0 below the horizon']].map(([k, n]) => `<option value="${k}" ${S.set.below === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div><div class="set wide"><span>Appearance</span><div class="seg" role="group" aria-label="Appearance">${[[false, 'Follow phone'], [true, 'Always light']].map(([k, n]) => `<button data-light="${k}" class="${!!S.set.light === k ? 'on' : ''}" aria-pressed="${!!S.set.light === k}">${n}</button>`).join('')}</div></div><div class="set"><span>Data file<br><small class="lead2">${info.mb} MB, made ${info.built}</small></span><label class="btn">Replace<input type="file" id="newData" hidden></label></div><div class="set"><span>CCTBON sites<br><small class="lead2">${info.sites.filter(inst).length} installed, ${info.sites.filter(s => !inst(s)).length} planned, list of ${dateOf(info.listed)}</small></span><button class="btn" id="newSites">Update</button></div><div class="set"><span>This app<br><small class="lead2">Also looks for new versions by itself</small></span><button class="btn" id="newApp">Check</button></div>`) +
      card('Where the data come from', '', '<dl>' + fact('Tides', info.tide ? 'FES2022b, ocean tide' : 'FES2022b, ocean and load tide', (info.tide ? 'Sea level relative to the shore. The load tide is left out, because the shore moves with it. ' : 'An earlier data file; the newest one leaves out the load tide, because the shore moves with it. ') + 'Generated using FES2022b products, produced by LEGOS, NOVELTIS and CLS Ocean and Climate Division, funded by CNES, distributed by AVISO') + fact('Tide types', 'tidescape', `From the tides of ${info.years.join('\u2013')}`) +
        fact('Weather and waves', 'ERA5 and WAVERYS', `Copernicus, means of ${info.years.join('\u2013')}`) + fact('Fetch', 'OpenStreetMap', 'Computed from its land outlines, \u00a9 OpenStreetMap contributors (ODbL)') + fact('Sites', 'CCTBON', 'Public list of cctbon.org') + fact('Coastline', 'GSHHG') + fact('Place names', 'GeoNames', 'CC BY 4.0') + fact('Borders and countries', 'Natural Earth', 'Public domain; dashed where disputed or not settled') + fact('Time zones', 'OpenStreetMap', 'And the phone\u2019s own clock rules') + fact('Satellite pictures', 'Esri', 'Maxar, Earthstar Geographics and the GIS User Community') +
        '</dl>') + '<p class="foot">Private use: don\u2019t pass the data file on. Not for navigation.</p>';
  }
};
// how far the water goes before it meets land, by direction
function fetchCard(f) {
  if (!f) return ''; if (!f.km) return card('Fetch', '', '<p class="lead2">Not known here: the map of land shows no water within 5 km of this tide point, as on ice shelves and in some river mouths.</p>');
  const v = f.km, hi = Math.max(...v), lo = Math.min(...v), top = [1, 2, 5, 10, 20, 50, 100, 200].find(k => k >= hi - 1e-9), free = v.filter(k => k >= 200).length, to = i => `Towards ${windOf(10 * i)}, ${10 * i}\u00b0`, s = [...v].sort((a, b) => a - b), half = (s[17] + s[18]) / 2;
  let run = 0, wide = 0, end = 0; for (let i = 0; i < 72; i++) { run = v[i % 36] > 49.9 ? run + 1 : 0; if (run > wide && run <= 36) { wide = run; end = i; } }   // (50 km as stored: 49.96)
  return card('Fetch', `Distance over water to the nearest land, by direction. Outer ring: ${top} km${free ? '. Darker: no land within 200 km' : ''}`, Charts.rose(v, top, !S.paper) + (S.paper ? '' : '<p class="lead2 dirs" id="dirs" role="status">Tap a direction for its distance</p>') + '<dl>' +
    fact('Mean', km(f.mean), `Longer than on ${pct(f.rank)} of the world\u2019s coast`) + fact('Median', km(half)) + fact('Longest', free ? 'Over 200 km' : km(hi), free ? `No land that near in ${pct(free / 36)} of directions` : to(v.indexOf(hi))) + fact('Shortest', km(lo), to(v.indexOf(lo))) +
    fact('Widest opening', wide ? `${10 * wide}\u00b0` : 'None', wide ? [wide < 36 ? `Centred on ${windOf(10 * (end - (wide - 1) / 2) % 360)}` : '', 'No land within 50 km'] : 'Land within 50 km in every direction') + `</dl><p class="sub lead2" style="margin:8px 0 0">From the tide point ${km(S.place.km)} away. Each sector of 10\u00b0 is a mean, so small islands shorten it only in part.</p>`);
}
function pickDir(i) {
  const k = S.place.fetch.km[i]; for (const e of document.querySelectorAll('.reach')) e.classList.toggle('chose', +e.dataset.s === i);
  $('dirs').innerHTML = `<b>${windOf(10 * i)}, ${10 * i}\u00b0: ${k >= 200 ? 'over 200 km' : km(k)}</b>`;
}
const kmB = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(x))); };
const steps = p => { const s = Math.max(5, Math.ceil((p.v.weather_ratio === null ? 2 : p.v.weather_ratio * p.v.range / 2 / K / 2) / 5) * 5), c = Math.round(usualHpa() / 5) * 5; return [-2, -1, 0, 1, 2].map(k => c + k * s); };
// the high and low tides of a day without a low to work with, and the lowest water while there is light
function dayTides() {
  const { D } = S, v = D.tides.filter(e => e.day === S.day), w = D.light && D.curve.filter(c => c[0] >= D.light[0] && c[0] <= D.light[1]).reduce((p, c) => !p || c[1] < p[1] ? c : p, null);
  return '<dl>' + v.map(e => fact(e.kind === 'low' ? 'Low tide' : 'High tide', `${hm(e.local)}, ${num(e.h)} m`, e.light ? 'In daytime' : 'At night')).join('') + (w ? fact('Lowest water in daytime', `${num(w[1] - shift())} m at ${hm(w[0])}`, `Middle of the mid-shore ${w[1] - shift() < S.L.mid ? 'dry' : 'under water'} then`) : '') + '</dl>';
}
const noLow = () => whenBar() + card(S.D.any ? 'No low tide' : 'No daytime low tide', '', `<p class="lead2">No low tide comes${S.D.any ? '' : ' in daylight'} at this place on ${longDay(S.day)}. The rest of the day is below${S.D.any ? '' : ', and \u201cAny low tide\u201d counts the lows at night'}.</p>` + dayTides()) + visitCard() + card('The day at a glance', 'Grey band: mid-shore. Dark: night', Charts.day(S.D, S.L, shift())) + yearCard();

// ---------------------------------------------------------------- the map tab
const SHOTS = [['satNear', 'Satellite, close', 800], ['satFar', 'Satellite, far', 12000]];
const nearMap = (w, h, look) => { const p = S.place; return TideMap.still(map, look, w, h, S.info.sites.filter(s => inst(s) && !same(s, p)).map(s => ({ ...s, km: kmB(p, s) })).sort((a, b) => a.km - b.km).slice(0, 3).map(s => ({ ...s, label: `${s.label}, ${km(s.km)}` })), p); };
// pictures are kept while the place, the width and the light stay the same, so that changing day doesn't fetch them again
// a place of the user's own goes to its new spot with its name and star; from a CCTBON site a new place opens
async function moveTo(q) {
  const p = S.place; if (!official(p)) { const v = S.names[keyOf(p)]; if (v) { delete S.names[keyOf(p)]; S.names[keyOf(q)] = v; store.set('names', S.names); if (v.label) q.label = v.label; } S.recent = S.recent.filter(x => !same(x, p)); const f = S.favs.find(x => same(x, p)); if (f) { Object.assign(f, q); store.set('favs', S.favs); } }
  await openPlace(q);
}
async function drawMaps() {
  const p = S.place, w = Math.floor($('near').clientWidth), key = [p.lat, p.lon, w, document.documentElement.classList.contains('dark')].join(); if (!S.maps || S.maps.key !== key) S.maps = { key }; const M = S.maps;
  for (const [id, , m] of SHOTS) { const add = () => { M[id] = satellite(p.lat, p.lon, w, w, m, n => { if (n) return; const b = M[id]; M[id] = null; b.innerHTML = '<p>No satellite picture now. It needs internet.</p><button class="btn">Try again</button>'; b.querySelector('button').onclick = () => { add(); b.replaceWith(M[id]); }; }); M[id].setAttribute('aria-label', `Satellite picture, ${m} m across`); }; if (!M[id]) add(); $(id).append(M[id]); }
  // the spot can be corrected on the pictures; far from the shore, they offer to go there
  const kept = !official(p); for (const [id, , m] of SHOTS) M[id].onclick = e => {
    if (e.target.closest('button')) return; const r = M[id].getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, k = m / w; M[id].querySelector('.move')?.remove(); if (Math.hypot(x - w / 2, y - w / 2) < 14) return;
    const q = { lat: +(p.lat - (y - w / 2) * k / 111195).toFixed(5), lon: +(((p.lon + (x - w / 2) * k / 111195 / Math.cos(p.lat * Math.PI / 180) + 540) % 360) - 180).toFixed(5) };
    M[id].insertAdjacentHTML('beforeend', `<div class="move"><b style="left:${x}px;top:${y}px"></b><button class="btn main">${kept ? 'Move the site here' : 'Open this spot'}</button></div>`); M[id].querySelector('.move button').onclick = () => moveTo(q);
  };
  if (M.shore === undefined) M.shore = await ask('shore', { lat: p.lat, lon: p.lon }); if (S.maps === M && M.shore && M.shore.km > 0.6 && $('offshore') && !$('offshore').innerHTML) { $('offshore').innerHTML = `<div class="note"><span>This point is ${km(M.shore.km)} from the shore</span><button>Move to the shore</button></div>`; $('offshore').querySelector('button').onclick = () => moveTo({ lat: +M.shore.lat.toFixed(5), lon: +M.shore.lon.toFixed(5) }); }
  M.near ||= nearMap(w, Math.round(w * 0.8)); const c = await M.near; if (S.maps === M && $('near')) $('near').replaceChildren(c);
}

// ---------------------------------------------------------------- the long plot, as a PDF for the records
function paperShore() {
  const { D, L } = S, l = D.low, w = (l ? l.h : 0) - (l ? shift() : 0), a = L.lower - w, b = L.upper - w;
  return card('', '', (l ? `<p class="big">${b <= 0 ? '<small>Under water</small>' : `${num(Math.max(a, 0))}<small> to </small>${num(b)}<small> m</small>`}</p><p class="lead2">Above the water at the ${hm(l.local)} low tide</p>` : `<p class="big">${num(L.lower)}<small> to </small>${num(L.upper)}<small> m</small></p><p class="lead2">From mean sea level</p>`) + Charts.shore(L, w, l && S.set.person, l ? hm(l.local) + ' low tide' : 'mean sea level') + `<p class="lead2">Metres from the water${l ? ' at the low tide' : ''}, to scale${l && S.set.person ? `; person: ${(S.set.person / 100).toFixed(2)} m` : ''}</p>`);
}
async function makePdf() {
  const p = S.place, box = $('paper'), code = codeOf(p) || 'site', name = `${code}_${iso(S.day)}.pdf`, head = t => `<h2 class="sec">${esc(t)}</h2>`, seg = S.seg, c = S.D.around, lo = Math.min(...c.map(v => v[1])), hi = Math.max(...c.map(v => v[1])), X = v => (v[0] - c[0][0]) / (c[c.length - 1][0] - c[0][0]) * 390, Y = v => 50 - (v - lo) / (hi - lo) * 42;
  await yearDays(yearOf(S.day)); S.paper = true; let h;
  try {
    h = `<div class="top"><h1>${esc(title(p))}</h1><p><b>${esc(code)}</b></p><p>${esc(coord(p.lat, p.lon))}</p><p>Compared with the tides of ${S.L.years.join('\u2013')}</p>${S.L.any ? '<p>Low tides of day and night</p>' : ''}</div><svg class="wave" viewBox="0 0 390 56"><path class="w1" d="${path(c.map(v => [X(v), Y(v[1])]))}L390 56L0 56Z"/><path class="w2" d="${path(c.map(v => [X(v), Y(v[1])]))}"/>${S.D.low ? dot(X([S.D.low.local]), Y(S.D.low.h)) : ''}</svg><div class="pic"></div>` +
      head(`Field day: ${longDay(S.day)}`) + `<p class="hpa">${esc(zone())}</p>` + (S.hpa !== null ? `<p class="hpa">Heights and hours for ${S.hpa} hPa (usual here: ${Math.round(usualHpa())})</p>` : '') + VIEWS.day() + head('Mid-shore') + VIEWS.mid(); S.seg = 'near'; h += head('Around the field day') + VIEWS.tides() + head('Where to put the logger') + VIEWS.logger(); S.seg = 'long'; h += head('Long term') + VIEWS.tides() + head('Tide type and site') + VIEWS.site();
  } finally { S.paper = false; S.seg = seg; }
  box.innerHTML = h; for (const e of box.querySelectorAll('button')) { const d = document.createElement('div'); d.className = e.className; d.innerHTML = e.innerHTML; e.replaceWith(d); }
  try {
    box.querySelector('.pic').append(await nearMap(390, 290, box));
    const f = new Pdf(); f.page(box); return new File([await f.blob(`${title(p)}, ${longDay(S.day)}`)], name, { type: 'application/pdf' });
  } finally { box.innerHTML = ''; }
}
// this place as a text to paste into the widget's Location; the copy is asked for at once, since phones allow it only right after a tap
async function toWidget() {
  const name = title(S.place), made = busy(ask('widget', { code: codeOf(S.place), name })), how = 'Hold the widget, tap Edit Widget and paste it in Location.';
  try {
    if (window.ClipboardItem && navigator.clipboard.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': made.then(t => new Blob([t], { type: 'text/plain' })) })]); else await navigator.clipboard.writeText(await made);
    toast(`${name} copied. ${how}`);
  } catch (e) {
    let t; try { t = await made; } catch (x) { return toast(x.message); } const d = $('dialog');
    d.innerHTML = `<h2>Copy this text</h2><p>${how}</p><p style="user-select:all;-webkit-user-select:all;overflow-wrap:anywhere;color:var(--ink)">${esc(t)}</p><div class="row"><button class="btn" id="d1">Close</button></div>`; $('d1').onclick = () => d.close(); d.showModal();
  }
}
async function exportPdf() {
  let f; try { f = await busy(makePdf()); } catch (e) { return toast('The PDF failed: ' + e.message); }
  // iPhones and iPads: a Home Screen app can't save a file itself (a download link takes over the screen with no way back), so straight to the phone's menu, which has Save to Files. Elsewhere: a plain download
  const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), can = apple && navigator.canShare && navigator.canShare({ files: [f] });
  const guess = !official(S.place) && !(S.name && S.name.kept) ? 'The site name is only suggested: the pencil at the top changes it' : '';
  if (can) try { await navigator.share({ files: [f] }); if (guess) toast(guess); return; } catch (e) { if (e.name === 'AbortError') return; }   // (refused when the PDF took too long after the tap: then with a button)
  const d = $('dialog'), url = URL.createObjectURL(f);
  if (!can && !apple) { const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); return toast(f.name + ' saved to your downloads' + (guess ? '. ' + guess : '')); }
  d.innerHTML = `<h2>${esc(f.name)}</h2><p>${Math.max(1, Math.round(f.size / 1024))} kB. ${can ? 'Choose Save to Files to keep it.' : ''}</p>${!official(S.place) && !(S.name && S.name.kept) ? '<p>The site name is only suggested. You can change it with the pencil at the top, then make the PDF again.</p>' : ''}<div class="row"><button class="btn" id="d1">Close</button>${can ? '<button class="btn main" id="d2">Save</button>' : `<a class="btn main" id="d3" download="${esc(f.name)}" href="${url}">Download</a>`}</div>`;
  $('d1').onclick = () => d.close(); d.onclose = () => { URL.revokeObjectURL(url); d.onclose = null; }; if (can) $('d2').onclick = async () => { try { await navigator.share({ files: [f] }); d.close(); } catch (e) { if (e.name !== 'AbortError') toast('Sharing failed: ' + e.message); } }; d.showModal();
}

function draw(keep) {
  if (S.tab === 'find') return; const m = $('main'), y = m.scrollTop;
  const back = $('strip').hidden && !OVER.includes(S.tab); $('strip').hidden = OVER.includes(S.tab); if (back) drawStrip();
  if (S.tab === 'settings') { m.innerHTML = '<div class="day"><span>Settings</span><button id="done">Done</button></div>' + VIEWS.settings(); m.scrollTop = keep ? y : 0; return; }
  if (S.tab === 'info') { m.innerHTML = '<div class="day stay"><span>Tide types</span><button id="gTop">Contents</button><button id="done">Done</button></div>' + Guide.html(); Guide.live(); m.scrollTop = keep ? y : 0; return; }
  m.innerHTML = `<div class="day"><button id="date" data-cal>${longDay(S.day)}</button><button id="pdf">Save PDF</button><button data-cal>Calendar</button></div><p class="tz">${esc(zone())}</p>` +
    (S.hpa !== null && (S.tab === 'day' || S.tab === 'mid') ? `<div class="note"><span>Heights and hours for ${S.hpa} hPa (usual: ${Math.round(usualHpa())})</span><button id="usual">Reset</button></div>` : '') + '<div class="cols">' + VIEWS[S.tab]() + '</div>';
  m.scrollTop = keep ? y : 0;
  if (S.tab === 'day') drawYear(); if (S.tab === 'map') drawMaps(); if (S.tab === 'mid') live(); if (S.tab === 'logger') logLive();
}

// the shore as the water moves: drag along the day
function live() {
  const box = $('live'), { D, L } = S, u = usualHpa(), ends = D.visit ? [['toFrom', D.visit.from, 'Arrive'], ['toTo', D.visit.to, 'Leave']].filter(v => v[1] <= (S.day + 1) * 86400) : [];
  box.innerHTML = `<div class="seg" role="group" aria-label="Water level">${D.low ? '<button id="toLow">Low tide</button>' : ''}${ends.map(([id, , n]) => `<button id="${id}">${n}</button>`).join('')}<button id="toNow">Now</button></div><p class="big" id="lv1"></p><p class="lead2" id="lv2"></p><div id="lvShore"></div><p class="sub lead2" style="margin:6px 0 0">Metres from the water, to scale${S.set.person ? `; person: ${(S.set.person / 100).toFixed(2)} m` : ''}. Drag along the day:</p><div class="scrub" id="lvDay"></div><div class="row">${u ? '<span class="step"><button id="pm" aria-label="Lower pressure">\u2212</button><b id="hpa"></b><button id="pp" aria-label="Higher pressure">+</button></span><button class="btn" id="p0">Reset</button>' : ''}</div>${u ? `<p class="sub lead2" style="margin:8px 0 0">Air pressure at sea level. ${Math.round(u)} hPa is the mean here over ${L.years.join('\u2013')}, not today\u2019s: set today\u2019s with \u2212 and +.</p>` : ''}`;
  const show = () => {
    if (S.now) S.at = Math.max(S.day * 86400, Math.min((S.day + 1) * 86400, localNow(new Date())));
    const w = waterAt(D, S.at) - shift(), a = L.lower - w, b = L.upper - w, low = D.low && Math.abs(S.at - D.low.local) < 90;
    $('lv1').innerHTML = b <= 0 ? '<small>Mid-shore under water</small>' : `${num(Math.max(a, 0))}<small> to </small>${num(b)}<small> m</small>`;
    $('lv2').textContent = (b <= 0 ? `by ${num(-b)} to ${num(-a)} m` : a < 0 ? 'Lower edge under water' : 'Mid-shore above the water') + ` at ${hm(S.at)}` + (S.now ? waterAt(D, S.at + 300) > waterAt(D, S.at - 300) ? ', now, rising' : ', now, falling' : low ? ', low tide' : '');
    for (const [id, yes] of [['toLow', low && !S.now], ['toNow', S.now], ...ends.map(([id, t]) => [id, !S.now && !low && Math.abs(S.at - t) < 30])]) if ($(id)) { $(id).className = yes ? 'on' : ''; $(id).setAttribute('aria-pressed', !!yes); }
    $('lvShore').innerHTML = Charts.shore(L, w, S.set.person, hm(S.at) + (S.now ? ' now' : low ? ' low tide' : ' water')); $('lvDay').innerHTML = Charts.day(D, L, shift(), S.at); if (u) { $('hpa').textContent = (S.hpa ?? Math.round(u)) + ' hPa'; $('p0').disabled = S.hpa === null; $('p0').setAttribute('aria-label', `Reset to the usual pressure, ${Math.round(u)} hPa`); }
  };
  show(); clearInterval(live.t); live.t = setInterval(() => { if (!S.now || S.tab !== 'mid' || document.hidden || !$('lvShore')) return; if (Math.floor(localNow(new Date()) / 86400) !== S.day) goNow(); else show(); }, 15000);
  drag($('lvDay'), e => { const r = $('lvDay').getBoundingClientRect(), x = ((e.clientX - r.left) / r.width * 350 - 34) / 306; let t = S.day * 86400 + Math.round(Math.max(0, Math.min(1, x)) * 1440) * 60; if (D.low && Math.abs(t - D.low.local) < 420) t = D.low.local; S.at = t; S.now = false; show(); });
  if ($('toLow')) $('toLow').onclick = () => { S.at = D.low.local; S.now = false; show(); };
  for (const [id, t] of ends) $(id).onclick = () => { S.at = t; S.now = false; show(); };
  $('toNow').onclick = goNow;
  if (u) { let t; const move = k => { const at = S.at; S.hpa = Math.max(920, Math.min(1070, (S.hpa ?? Math.round(u)) + k)); if (S.hpa === Math.round(u)) S.hpa = null; show(); clearTimeout(t); t = setTimeout(async () => { await setDay(S.day, true); S.at = at; if (S.tab === 'mid') live(); }, 700); }; $('pm').onclick = () => move(-1); $('pp').onclick = () => move(1); $('p0').onclick = () => move(Math.round(u) - (S.hpa ?? Math.round(u))); }
}
// the water as it is at this minute: goes to today, at the place's own clock, and follows the tide
async function goNow() { const y = $('main').scrollTop; S.today = Math.floor(localNow(new Date()) / 86400); if (S.day !== S.today) await setDay(S.today, true); S.now = true; if (S.tab === 'mid') { live(); $('main').scrollTop = y; } }
function localNow(o) { const p = {}; for (const x of new Intl.DateTimeFormat('en-US', { timeZone: S.place.tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(o)) p[x.type] = +x.value; return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 1000; }
function logLive() {
  const { L } = S;
  $('logLive').innerHTML = `<div class="read"><div><b id="g1"></b>under water</div><div><b id="g2"></b>${S.set.mean ? 'average' : 'longest'} dry</div><div><b id="g3"></b>${S.set.mean ? 'average' : 'longest'} wet</div></div><p class="lead2" id="g0"></p><div class="scrub v" id="lgPick"></div>`;
  const show = () => { const o = L.logger[S.pick], c = Math.round(100 * (o.level - L.mid)); $('g1').textContent = Math.round(100 * o.wet) + '%'; $('g2').textContent = S.set.mean ? hours(o.dryMean) : short(o.dry); $('g3').textContent = S.set.mean ? hours(o.underMean) : short(o.under); $('g0').textContent = (Math.abs(c) < 1 ? 'At the middle of the mid-shore' : `${Math.abs(c)} cm ${c > 0 ? 'above' : 'below'} the middle`) + (o.level > L.upper + 1e-6 ? ', above the mid-shore' : o.level < L.lower - 1e-6 ? ', below the mid-shore' : ''); $('lgPick').innerHTML = Charts.picker(L, S.pick); };
  show(); drag($('lgPick'), e => { const r = $('lgPick').getBoundingClientRect(), y = ((e.clientY - r.top) / r.width * 350 - 16) / 226; const j = Math.round(40 * (1 - Math.max(0, Math.min(1, y)))); if (j !== S.pick) { S.pick = j; show(); } });
}
function drag(el, f) { let id = null, q = null; const go = e => { q = e; if (!drag.r) drag.r = requestAnimationFrame(() => { drag.r = 0; f(q); }); }; on(el, 'pointerdown', e => { id = e.pointerId; el.setPointerCapture(id); go(e); }); on(el, 'pointermove', e => { if (e.pointerId === id) go(e); }); for (const t of ['pointerup', 'pointercancel']) on(el, t, () => id = null); }

// ---------------------------------------------------------------- choosing a place
let map; const placeRow = (s, right = '') => `<button class="pl" data-place='${esc(JSON.stringify({ site: s.site, label: s.label, lat: s.lat, lon: s.lon, tz: s.tz, country: s.country, status: s.status })).replace(/'/g, '&#39;')}'><i class="c" style="background:${colour(s.code)}"></i><span>${esc(s.label || coord(s.lat, s.lon))}<small>${esc([s.own || s.site, s.country, s.status === 'planned' ? 'planned' : '', s.code].filter(Boolean).join(', '))}</small></span><em>${esc(right)}</em></button>`;
function showPlaces() {
  $('places').classList.toggle('tabbed', !!S.place); $('places').style.bottom = (S.place ? $('tabs').offsetHeight : 0) + 'px'; $('places').hidden = false; map.resize(); if (S.place) { map.pick = S.place; map.go(S.place.lat, S.place.lon, Math.max(map.z, 7)); } endSearch();
}
function hidePlaces() { $('places').hidden = true; if (S.tab === 'find') S.tab = S.back || 'day'; endSearch(true); }
// while typing, the results take the place of the map, above the keyboard
function startSearch() { $('places').classList.add('typing'); $('closePlaces').hidden = false; search(); }
function endSearch(quiet) { $('places').classList.remove('typing'); $('closePlaces').hidden = true; $('q').value = ''; $('q').blur(); if (!quiet) sheetHome(); }
const nameRow = n => n ? `<p class="named"><span>${n.kept ? 'Your name' : 'Suggested name'}<b>${esc(n.code)}</b>${esc(n.label || '')}</span><button class="btn" id="nameIt">Change</button></p>` : '<p class="named"><span>No name yet</span><button class="btn" id="nameIt">Name it</button></p>';
function sheetHome() {
  const r = S.recent.filter(x => !S.favs.some(f => same(f, x)) && !same(x, S.place)).slice(0, 4), p = S.place;
  $('sheet').innerHTML = (p ? `<h3>Open now</h3><h2>${esc(title(p))}</h2><p>${esc([official(p) ? p.site : '', coord(p.lat, p.lon)].filter(Boolean).join(', '))}</p>${official(p) ? '' : nameRow(S.name)}` : '') + (S.favs.length ? '<h3>Favourites</h3>' + S.favs.map(s => placeRow(s)).join('') : '') + (r.length ? '<h3>Recent</h3>' + r.map(s => placeRow(s)).join('') : '') + (p ? '' : S.favs.length || r.length ? '' : '<h2>Choose a shore</h2><p>Tap the coast or a CCTBON site on the map, or type its name above. Colours: tide types.</p>');
  $('sheet').insertAdjacentHTML('beforeend', listed()); $('sheet').scrollTop = 0; if (p && $('nameIt')) $('nameIt').onclick = () => editName(sheetHome);
}
// the name of a place chosen but not open yet, under its details
async function nameInSheet(q) {
  if (official(q)) return; const at = { p: q, ...await namesFor(q) }; if (map.pick !== q || !$('nameBox')) return;
  $('nameBox').innerHTML = nameRow(at.name); $('nameIt').onclick = () => editName(() => nameInSheet(q), at);
}
async function tapped(t) {
  endSearch(true);
  if (t.site) { const s = t.site; map.pick = s; map.draw(); $('sheet').innerHTML = `<h2>${esc(s.label)}</h2><p>${esc([s.site, s.country, inst(s) ? 'installed' : 'planned', s.code ? 'tide type ' + s.code : 'no tide type'].filter(Boolean).join(', '))}</p>${s.range !== null ? `<p>Mean daily range ${s.range.toFixed(1)} m</p>` : ''}<div id="nameBox"></div><div class="row"><button class="btn main" id="openIt">Open</button></div>`; $('openIt').onclick = () => openPlace(s); return nameInSheet(s); }
  // a finger far out is only as good as the zoom: the shore nearest to the tap is what was meant
  const fromMap = !t.exact, reach = fromMap ? Math.min(400, Math.max(10, 45 * 40075 * Math.cos(t.lat * Math.PI / 180) / map.scale)) : 60, s = await ask('shore', { lat: t.lat, lon: t.lon, reach });
  if (!s) { map.pick = null; map.draw(); $('sheet').innerHTML = '<h2>No coast here</h2><p>Tap closer to the shore.</p>'; return; }
  const own = { lat: +t.lat.toFixed(5), lon: +t.lon.toFixed(5) }, shore = { lat: +s.lat.toFixed(5), lon: +s.lon.toFixed(5) }, off = s.km > 0.15;
  const show = async moved => {
    const q = moved ? shore : own, n = await ask('near', q); map.pick = q; if (moved && s.km > 0.5 && map.z < 10) map.go(q.lat, q.lon, 10.5); else map.draw();
    $('sheet').innerHTML = `<h2>${coord(q.lat, q.lon)}</h2>` + (n ? `<p>${esc([legend('group', n.code[0])?.name, 'tide type ' + n.code].filter(Boolean).join(', '))}</p>` : '<p>No tide data within 60 km</p>') + `<p>${moved ? `Moved to the nearest shore, ${km(s.km)} from your ${fromMap ? 'tap' : 'point'}. Tap the map again to correct it.` : off ? `${km(s.km)} from the shore` : 'On the shore'}</p><div id="nameBox"></div>` +
      `<div class="row">${off ? `<button class="btn" id="other">${moved ? 'Use my exact point' : 'Move to the shore'}</button>` : ''}${n ? '<button class="btn main" id="openIt">Open</button>' : ''}</div>`;
    if (n) $('openIt').onclick = () => openPlace(q); if (off) $('other').onclick = () => show(!moved); await nameInSheet(q);
  };
  await show(off && fromMap);
}
// the date of the list of sites, with a button to get the newest
const listed = () => `<div class="listed"><span>CCTBON list of ${dateOf(S.info.listed)}</span><button data-refresh>Refresh sites</button></div>`;
function search() {
  // nearest first, from the middle of the map: the open site, the phone's position after its button, or wherever the map was moved
  const [lon, lat] = map.world(map.w / 2, map.h / 2), far = x => kmB({ lat, lon }, x), near = l => l.map(x => [far(x), x]).sort((a, b) => a[0] - b[0]), rows = l => l.map(([d, x]) => placeRow(x, km(d))).join('');
  const s = $('q').value.trim(), plain = plainName; if (!s) { const here = S.place && kmB({ lat, lon }, S.place) < 1, me = map.me && kmB({ lat, lon }, map.me) < 1; $('sheet').innerHTML = listed() + (S.favs.length ? '<h3>Favourites</h3>' + rows(near(S.favs)) : '') + `<h3>Installed sites, nearest to ${me ? 'you' : here ? esc(title(S.place)) : 'the middle of the map'} first</h3>` + rows(near(S.info.sites.filter(x => inst(x) && !(here && same(x, S.place))))); return; }
  const c = s.match(/^(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?[,;\s]+(-?\d+(?:\.\d+)?)\s*°?\s*([EWO])?$/i);
  if (c) { const lat = +c[1] * (/s/i.test(c[2] || '') ? -1 : 1), lon = +c[3] * (/[wo]/i.test(c[4] || '') ? -1 : 1); if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) { $('sheet').innerHTML = `<h3>Position</h3><button class="pl" id="goTo"><span>${coord(lat, lon)}<small>Show on the map</small></span></button>`; $('goTo').onclick = () => { map.go(lat, lon, 9.5); tapped({ lat, lon, exact: true }); }; return; } }
  const k = plain(s), score = x => { const l = plain(x.label), i = plain(x.site); return i === k ? 0 : l.startsWith(k) || i.startsWith(k) ? 1 : l.split(/[\s-]/).some(w => w.startsWith(k)) ? 2 : l.includes(k) || i.includes(k) ? 3 : plain(x.country || '') === k ? 4 : 9; };
  const r = S.info.sites.map(x => [score(x) + (inst(x) ? 0 : 0.5), x]).filter(v => v[0] < 9).sort((a, b) => a[0] - b[0] || far(a[1]) - far(b[1])).slice(0, 30);
  $('sheet').innerHTML = listed() + (r.length ? '<h3>CCTBON sites</h3>' + rows(r.map(v => [far(v[1]), v[1]])) : '<h2>Nothing found</h2><p>Search the name, code or country of a CCTBON site, or coordinates such as 41.249, -8.726.</p>');
}

// ---------------------------------------------------------------- start
// iPhones first give Home Screen apps less than the full height; the page asks for all of it (style.css), and this goes back if it isn't given
setTimeout(() => { if (!/INPUT/.test(document.activeElement?.tagName) && document.documentElement.scrollHeight > innerHeight + 2) document.documentElement.classList.add('short'); }, 3000);
function welcome(err) {
  const w = $('welcome'), alone = matchMedia('(display-mode: standalone)').matches || navigator.standalone, ios = /iPhone|iPad/.test(navigator.userAgent); w.hidden = false;
  const wave = (a, y, o) => `<path fill="#a9d2e6" opacity="${o}" d="M0 ${y}${Array.from({ length: 41 }, (_, i) => `L${i * 10} ${(y - a * Math.sin(i / 3.3) - a * 0.4 * Math.sin(i / 1.9)).toFixed(1)}`).join('')}L400 300L0 300Z"/>`;
  w.innerHTML = `<svg viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true">${wave(34, 120, .16)}${wave(24, 165, .22)}${wave(16, 210, .3)}</svg><h1>Tides and shore heights, offline</h1>` + (err ? `<p class="err">${esc(err)}</p>` : '') +
    (ios && !alone ? '<p>First add this page to your Home Screen: tap Share, then Add to Home Screen. Then open it from there and load the data file.</p>' : '<p>Load the data file (tides.ctd) once, from ' + (ios ? 'Files or iCloud Drive' : 'your files') + '. It stays on this phone and is never sent anywhere.</p>' + (/Android/.test(navigator.userAgent) && !alone ? '<p>To open it as an app, choose Add to Home screen or Install in the browser\u2019s menu.</p>' : '')) + `<label class="btn main">Choose the data file<input type="file" id="file" hidden></label>`;
  on($('file'), 'change', e => e.target.files[0] && loadData(e.target.files[0]));
}
async function loadData(file) {
  const w = $('welcome'); w.hidden = false; w.innerHTML = '<h1>Copying the data</h1><p id="ps">Keep the app open.</p><progress max="1" value="0" id="pg"></progress>';
  try { if (navigator.storage.persist) navigator.storage.persist().catch(() => { }); const i = await ask('load', { file }, x => { const p = $('pg'); if (p) p.value = x; }); await begin(i); } catch (e) { welcome(e.message); }
}
async function begin(info) {
  S.info = info; Guide.reset(); $('welcome').hidden = true; map.setup(info, await ask('pixels'));
  if (!info.tide) toast('There is a newer data file, with better tides. Load it in Settings to see tide types and fetch again.');
  if (!info.sites.some(x => x.since)) ask('sites').then(({ info }) => { S.info = info; map.sites = info.sites; if (S.D && S.tab === 'site') draw(true); }).catch(() => { });   // (the data file's own list has no dates; offline, the next time)
  const last = store.get('last'), given = new URLSearchParams(location.search);   // ?lat=..&lon=..&day=2030-06-15, or ?site=ptcor
  const day = given.get('day') ? Date.parse(given.get('day')) / 864e5 : undefined, s = given.get('site') && info.sites.find(x => x.site === given.get('site'));
  if (location.search) history.replaceState(null, '', location.pathname);
  if (s) return openPlace(s, day); if (given.get('lat')) return openPlace({ lat: +given.get('lat'), lon: +given.get('lon'), label: given.get('name') || undefined }, day);
  if (last && last.q) { await openPlace(last.q); if (S.place) return; }
  showPlaces();
}
// light or dark, again: the maps are pictures, so they are drawn anew
function relook() { setLook(); map.draw(); Guide.redraw(); if (S.tab === 'map' && $('near')) drawMaps(); }
function events() {
  on($('tabs'), 'click', e => { const b = e.target.closest('[data-tab]'); if (b) goTab(b.dataset.tab); });
  on($('strip'), 'click', e => { if (e.target.closest('[data-cal]')) return pickDay(); const b = e.target.closest('[data-day]'); if (b) setDay(+b.dataset.day, true); });
  on($('main'), 'pointerdown', pickInYear); on($('main'), 'pointermove', e => { if (e.pressure || e.pointerType === 'mouse' && !S.picked) pickInYear(e); });
  for (const t of ['click', 'pointerover']) on($('main'), t, e => { const h = e.target.closest('[data-dir]'); if (h) pickDir(+h.dataset.dir); });
  on($('main'), 'click', e => {
    const d = e.target.closest('tr[data-day]'), g = e.target.closest('[data-seg]'), p = e.target.closest('[data-place]');
    if (d && +d.dataset.day !== S.day) setDay(+d.dataset.day); if (g && g.dataset.seg) { S.seg = g.dataset.seg; draw(); } const w = e.target.closest('[data-any]'); if (w) setAny(w.dataset.any === 'true'); const look = e.target.closest('[data-light]'); if (look) { S.set.light = look.dataset.light === 'true'; store.set('settings', S.set); relook(); draw(true); } const mean = e.target.closest('[data-mean]'); if (mean) { S.set.mean = mean.dataset.mean === 'true'; store.set('settings', S.set); draw(true); } if (p) openPlace(JSON.parse(p.dataset.place)); const turn = e.target.closest('[data-turn]'); if (turn) { S.year = (S.year || yearOf(S.day)) + +turn.dataset.turn; S.picked = null; draw(true); } const fac = e.target.closest('[data-factor]'); if (fac) setFactor(fac); const tg = e.target.closest('[data-target]'); if (tg) choose('target', tg.dataset.target); const job = e.target.closest('[data-job]'); if (job) choose('job', job.dataset.job); if (e.target.closest('[data-night]')) setAny(!S.set.any); if (e.target.id === 'yearGo') setDay(+e.target.dataset.open); if (e.target.closest('[data-cal]')) pickDay(); if (e.target.id === 'pdf') exportPdf(); if (e.target.id === 'done') over(S.tab); if (e.target.id === 'vSet') setVisit(firstHours(), true); if (e.target.id === 'vClear') setVisit(null, true); if (e.target.id === 'newSites') newSites(); if (e.target.id === 'newApp') checkApp(); if (e.target.id === 'rename2') editName(); if (e.target.id === 'toWidget') toWidget(); if (e.target.id === 'usual') { S.hpa = null; setDay(S.day, true); }
  });
  on($('main'), 'change', async e => {
    const t = e.target; if (t.id === 'newData' && t.files[0]) loadData(t.files[0]);
    if ((t.id === 'vFrom' || t.id === 'vTo') && $('vFrom').value && $('vTo').value) { const v = ['vFrom', 'vTo'].map(k => { const [h, m] = $(k).value.split(':'); return 60 * h + +m; }); if (v[0] !== v[1]) await setVisit(v); }
    if (t.id === 'person') { S.set.person = t.value === 'none' ? null : +t.value; store.set('settings', S.set); }
    if (t.id === 'below') { S.set.below = +t.value; store.set('settings', S.set); await openPlace(S.recent[0], S.day); }
  });
  on($('main'), 'focusout', e => { if (e.target.id === 'vFrom' || e.target.id === 'vTo') setTimeout(() => { if (!['vFrom', 'vTo'].includes(document.activeElement?.id) && S.tab === 'day') draw(true); }, 250); });
  // swipe sideways to the next or previous day
  let s = null; on($('main'), 'touchstart', e => { s = e.touches.length === 1 && !OVER.includes(S.tab) && !e.target.closest('.scrub,input,select') ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  on($('main'), 'touchend', e => { if (!s) return; const t = e.changedTouches[0], dx = t.clientX - s[0], dy = t.clientY - s[1]; s = null; if (Math.abs(dx) > 70 && Math.abs(dx) > 2.2 * Math.abs(dy)) setDay(S.day + (dx < 0 ? 1 : -1), true); }, { passive: true });
  on($('sheet'), 'click', e => { if (e.target.closest('[data-refresh]')) return newSites(); const p = e.target.closest('[data-place]'); if (p) openPlace(JSON.parse(p.dataset.place)); });
  on($('q'), 'input', search); on($('q'), 'keydown', e => { if (e.key === 'Enter') { $('q').blur(); if ($('goTo')) $('goTo').click(); } }); on($('q'), 'focus', startSearch); $('closePlaces').onclick = () => endSearch();
  // what the map shows besides the coast: borders, countries and cities (on unless turned off) and satellite pictures
  const layers = () => { for (const [id, v] of [['layPlaces', S.set.places !== false], ['laySat', !!S.set.sat]]) { $(id).className = v ? 'on' : ''; $(id).setAttribute('aria-pressed', v); } $('credit').hidden = !S.set.sat; };
  map.onFail = what => toast(what === 'places' ? 'The names could not be read. Try again with internet.' : 'No satellite pictures now. They need internet.');
  $('layPlaces').onclick = () => { S.set.places = S.set.places === false; store.set('settings', S.set); layers(); map.setPlaces(S.set.places); };
  $('laySat').onclick = () => { S.set.sat = !S.set.sat; store.set('settings', S.set); layers(); map.setSatellite(S.set.sat); };
  layers(); map.setPlaces(S.set.places !== false); map.setSatellite(!!S.set.sat); on(window, 'online', () => { if (map.sat) map.setSatellite(true); });
  $('gps').onclick = () => { if (!navigator.geolocation) return toast('This phone gives no position.'); busy(new Promise(r => navigator.geolocation.getCurrentPosition(p => { const { latitude: lat, longitude: lon } = p.coords; map.me = { lat, lon }; map.go(lat, lon, 10); tapped({ lat, lon }); r(); }, () => { toast('No position. Allow location for this app in Settings.'); r(); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }))); };
  on(window, 'resize', () => { if (!$('places').hidden) map.resize(); }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', relook);
}
async function newSites() {
  try {
    const { info, fresh } = await busy(ask('sites')); S.info = info; map.sites = info.sites; S.maps = null; S.clash = null;
    if ($('places').hidden) await openPlace(S.recent[0], S.day); else { if (S.place) { await nameIt(); drawHead(); } map.draw(); if ($('places').classList.contains('typing')) search(); else sheetHome(); }
    toast(S.clash || (fresh.length ? `${fresh.length} new: ${fresh.slice(0, 3).join(', ')}${fresh.length > 3 ? '\u2026' : ''}` : `No new installed sites. List of ${dateOf(info.listed)}.`));
  } catch (e) { toast(e.message); }
}
// new versions: looked for when the app starts or comes back to the screen, and from Settings; the user says when to change
let checkApp = async () => toast('This browser doesn\u2019t keep the app, so reload the page instead.');
async function updates() {
  if (!('serviceWorker' in navigator)) return; const sw = navigator.serviceWorker; let asked = false, last = Date.now(); on(sw, 'controllerchange', () => { if (asked) location.reload(); });
  try {
    const r = await sw.register('sw.js'), offer = w => { if (w && sw.controller) toast('A new version is ready.', 'Update', () => { asked = true; w.postMessage('update'); }); };
    offer(r.waiting); on(r, 'updatefound', () => { const w = r.installing; on(w, 'statechange', () => { if (w.state === 'installed') offer(w); }); });
    on(document, 'visibilitychange', () => { if (document.hidden) return; if (r.waiting) return offer(r.waiting); if (Date.now() - last > 60000) { last = Date.now(); r.update().catch(() => { }); } });
    checkApp = async () => {
      if (!r.waiting && !r.installing) try { await busy(r.update()); } catch (e) { return toast('Could not check. It needs internet.'); }
      if (r.waiting) offer(r.waiting); else toast(r.installing ? 'Getting the new version\u2026' : 'You have the newest version.');
    };
  } catch (e) { }
}
(async () => {
  map = new TideMap($('map'), ask, tapped); events(); updates();
  try { const i = await ask('open'); if (i) await begin(i); else welcome(); } catch (e) { welcome(e.message); }
})();
