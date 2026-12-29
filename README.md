# Field Tides

A web app for field work on rocky shores: tides, how far above the water the mid-shore is, working hours and
what a logger goes through at each height, for any coast. It runs offline once added to the Home Screen of a phone.

**No data here.** The app needs a private data file (`tides.ctd`), made with `tools/` from FES2022b constants
(AVISO; not to be redistributed) and unpublished tide types. Never commit it.

- `app/`: the source. `calc.js` tides and all numbers, `data.js` the data file, `worker.js` runs both; `names.js` suggests names for new sites; `types.js` the guide to the tide types, whose texts and rules are locked in `guide.bin` (only the data file opens it; the same for `fetch.bin`, the distance to land in 36 directions); `map.js`, `charts.js`, `ui.js` the page; `satellite.js` shows satellite pictures (Esri World Imagery, online only); `pdf.js` writes the long plot as a PDF.
- `docs/`: what is published, made by `tools/build.sh docs`. Run it after every change: it also sets the version that tells phones to update.
- `tools/`: `basis.py` (time part of the tides, from pyfes), `coast.py` (GSHHG coastline), `names.py` (place names near the coast, from GeoNames), `layers.R` (from the package tidescape), `pack.py` (all into `tides.ctd`), `sites.py` (the public list of CCTBON sites, `docs/sites.json`), `continents.py` and `guide.py` (make `app/guide.bin`; run `guide.py` again whenever `tides.ctd` changes; it can also carry newer tide types than those of `tides.ctd`), `fetch.py` (makes `app/fetch.bin`; also to run again whenever `tides.ctd` changes), `season.py` (makes `app/season.bin`: the usual wind, rain and waves of each month, open data of Copernicus), `atlas.py` (makes `app/atlas.bin`: borders and countries of Natural Earth and cities of GeoNames, for the Find map), `check_fes.js` (the app's tides against FES).
