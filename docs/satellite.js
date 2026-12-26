// Satellite pictures of a place, from Esri World Imagery (needs internet; nothing is kept beyond what the browser does itself).
'use strict';
const ESRI = (z, x, y) => `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}?blankTile=false`;

// a w x h picture (pixels), metres wide; done(n) is told how many of its tiles came
function satellite(lat, lon, w, h, metres, done) {
  const box = document.createElement('div'), sin = Math.sin(lat * Math.PI / 180), X = lon / 360 + 0.5, Y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
  const world = w / metres * 40075017 * Math.cos(lat * Math.PI / 180), z = Math.max(1, Math.min(19, Math.ceil(Math.log2(world / 256) + 0.4))), n = 2 ** z, size = world / n, left = X * world - w / 2, top = Y * world - h / 2; let wait = 0, came = 0;
  box.className = 'sat'; box.style.cssText = `width:${w}px;height:${h}px`; box.setAttribute('role', 'img'); const end = ok => { if (ok) came++; if (!--wait) done(came); };
  for (let y = Math.max(0, Math.floor(top / size)); y <= Math.min(n - 1, Math.floor((top + h) / size)); y++) for (let x = Math.floor(left / size); x <= Math.floor((left + w) / size); x++) {
    const t = document.createElement('i'), img = new Image(), tx = ((x % n) + n) % n, s = Math.ceil(size + 1); let up = 0; wait++;
    t.style.cssText = `left:${x * size - left}px;top:${y * size - top}px;width:${s}px;height:${s}px`; img.alt = ''; img.referrerPolicy = 'no-referrer';
    // where there is no picture this close, the part of a coarser one
    const load = () => { const k = 2 ** up; img.style.cssText = `width:${s * k}px;height:${s * k}px;left:${-(tx % k) * s}px;top:${-(y % k) * s}px`; img.src = ESRI(z - up, Math.floor(tx / k), Math.floor(y / k)); };
    img.onload = () => end(true); img.onerror = () => { if (navigator.onLine && up < 6 && z - up > 1) { up++; load(); } else { img.remove(); end(false); } }; load(); t.append(img); box.append(t);
  }
  const bar = [5000, 2000, 1000, 500, 200, 100, 50].find(m => m / metres < 0.32) || 50;
  box.insertAdjacentHTML('beforeend', `<b class="pin"></b><b class="scale" style="width:${bar / metres * w}px">${bar >= 1000 ? bar / 1000 + ' km' : bar + ' m'}</b>`); return box;
}
