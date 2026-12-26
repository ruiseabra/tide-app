// Names for new sites in the way of CCTBON: two letters of the country or territory and three of the place,
// mostly the first of the last word of its name (Punta Bermeja, in Argentina: arber), unique in the network.
'use strict';
const COUNTRY = { gb: 'uk', sj: 'no' };   // the network's own choices; other territories have their own letters
const COMMON = new Set(('a an and at da das de del dem den der des di do dos du e el en et la las le les lo los na of on os the to von y i o och og ' +
  'baai bahia baia baie banco bay bays beach bight bluff boca bukt bukten bugt cabeco cabezo cabo cala caleta cap cape capo cay cayo cliff cliffs corner costa cove creek enseada ensenada estero estuary ' +
  'fjord fjorden fjordur fiord garganta golfo gulf harbor harbour haven head headland holm hook ile iles ilha ilhas ilheu ilheus ilot inlet isla islas isle isles islet islets islote islotes island islands isola key lagoa lagoon laguna landing ' +
  'lighthouse settlement mount monte farol faro morro mys mull ness nes neck ostrov pantai pass passe pedra pedras peninsula penisola piedra piedras plage playa playas playita point pointe points ponta pontal port porto praia praias prainha promontory puerto pulau punta puntas ' +
  'rade reef rhede ria rif roca rocas rocha rochas roche rock rocks rocky sables saki sand sands skerries skjaer sound spiaggia spit stack strand ston tanjung teluk town township village vila villa wan misaki shima jima hama hana ko zaki north south east west northern southern eastern western norte sur sul este oeste leste nord sud est ouest upper lower great little big small grande pequena pequeno san santa santo sao saint st ste sainte').split(' '));
const plainName = s => s.replace(/[\u00f8\u00d8]/g, 'o').replace(/[\u00e6\u00c6]/g, 'ae').replace(/[\u00f0\u00d0\u0111\u0110]/g, 'd').replace(/[\u00fe\u00de]/g, 'th').replace(/\u00df/g, 'ss').replace(/[\u0142\u0141]/g, 'l').replace(/\u0131/g, 'i').normalize('NFD').replace(/[\u0300-\u036f'\u2019\u2018`]/g, '').toLowerCase();

// three-letter codes for a name, the most natural first
function codesFor(name) {
  const words = plainName(name.replace(/\([^)]*\)/g, ' ')).split(/[^a-z]+/).filter(Boolean), own = words.filter(w => !COMMON.has(w) && w.length > 1), out = [], add = c => { if (/^[a-z]{3}$/.test(c) && !out.includes(c)) out.push(c); };
  const use = own.length ? own : words.filter(w => w.length > 2), back = [...use].reverse();
  for (const w of back) add(w.slice(0, 3));
  for (const w of back) { const c = w[0] + w.slice(1).replace(/[aeiou]/g, ''); add(c.slice(0, 3)); for (let i = 2; i < c.length; i++) add(c.slice(0, 2) + c[i]); }
  if (words.length > 1) { const l = back[0] || words[words.length - 1]; add(words[0][0] + l.slice(0, 2)); }
  for (const w of back) for (let i = 1; i < w.length - 1; i++) for (let j = i + 1; j < w.length; j++) add(w[0] + w[i] + w[j]);
  return out;
}
// places: [{ name, km, kind, country }], nearest first; taken: codes in use; label: the place's own name, if it has one
function suggestNames(places, taken, label) {
  const near = places.find(p => p.country && p.country !== '--'), country = near ? near.country.toLowerCase() : '', cc = COUNTRY[country] || country, used = new Set(taken), out = [];
  const from = [...(label ? [{ name: label, km: 0, own: true }] : []), ...[...places].sort((a, b) => a.km + 1.2 * a.kind - b.km - 1.2 * b.kind)];
  for (const p of from) { if (out.length >= 6) break; const c = codesFor(p.name).find(c => !used.has(cc + c) && !out.some(o => o.code === cc + c)); if (c && !out.some(o => o.name === p.name)) out.push({ code: cc + c, name: p.name, km: p.km, own: p.own }); }
  return { country: cc, list: out };
}
if (typeof module !== 'undefined') module.exports = { codesFor, suggestNames, plainName };
