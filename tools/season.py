"""tools/season.py era5/day_conditions_cells.csv.gz waves/day_conditions_cells.csv.gz app/season.bin

The usual days of each month along the coast, 2006-2025, from the paper's repository: wind and rain (ERA5) and waves (WAVERYS).
Nothing private in it: both are open data of Copernicus. Layout, deflated: uint32 cells of ERA5, uint32 cells of WAVERYS; for each
of the two, latitudes and longitudes (int16, hundredths of a degree) and then, one byte each (255: none), 12 months by all cells of
ERA5: % of days with less wind than usual there, usual wind (0.1 m/s), % of days with rain (1 mm or more);
WAVERYS: % of days with lower waves than usual there, usual waves (0.1 m), % of days with sea ice.
"""
import csv, gzip, struct, sys, zlib
import numpy as np

def layer(f, names):
    rows = [r for r in csv.DictReader(gzip.open(f, 'rt')) if any(r[f'{names[0]}_{m:02d}'] not in ('', 'NA') for m in range(1, 13))]   # (a few wave cells have no value at all)
    num = lambda k: np.array([float(r[k]) if r[k] not in ('', 'NA') else np.nan for r in rows])
    lon = (num('lon') + 180) % 360 - 180; out = [np.round(v * 100).astype('<i2').tobytes() for v in (num('lat'), lon)]
    for k in names:
        v = np.array([num(f'{k}_{m:02d}') for m in range(1, 13)]); print(f, k, np.nanmin(v), np.nanmedian(v), np.nanmax(v), int(np.isnan(v).sum()), 'none'); assert np.nanmin(v) >= 0 and (np.nanmax(v) <= 100 or k[1] == 'm')
        out.append(np.where(np.isnan(v), 255, np.minimum(254, np.round(np.nan_to_num(v)))).astype('u1').tobytes())
    return len(rows), b''.join(out)

(a, x), (b, y) = layer(sys.argv[1], ['wq', 'wm', 'rd']), layer(sys.argv[2], ['hq', 'hm', 'hi'])
z = zlib.compress(struct.pack('<II', a, b) + x + y, 9); open(sys.argv[3], 'wb').write(z); print(len(z), 'bytes')
