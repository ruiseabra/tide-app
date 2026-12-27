// node tools/check_fes.js file.ctd check.csv : tides of the app against FES at 40 pixels
const fs = require('fs'); global.Calc = require('../app/calc.js'); const { Data } = require('../app/data.js');
(async () => {
  const d = await Data.open(new Blob([fs.readFileSync(process.argv[2])])); let n = 0, s = 0, w = [0], by = {};
  for (const r of fs.readFileSync(process.argv[3], 'utf8').trim().split('\n').slice(1)) {
    const [id, lat, , t, cm] = r.split(',').map(Number), c = await d.constants(d.first(id)), e = Math.abs(d.tides.series(c, lat, t, 600, 1)[0] * 100 - cm);
    n++; s += e * e; if (e > w[0]) w = [e, r]; by[id] = Math.max(by[id] || 0, e);
  }
  console.log(n, 'values; rms', Math.sqrt(s / n).toFixed(3), 'cm; worst', w, Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5));
})();
