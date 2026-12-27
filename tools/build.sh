#!/bin/sh
# tools/build.sh out/ : the app's page, with a version made from its files (so that phones notice changes)
set -e; mkdir -p "$1"; out=$(cd "$1" && pwd); cd "$(dirname "$0")/../app"; cp index.html style.css *.js guide.bin manifest.webmanifest *.png "$out"/
v=$(cat index.html style.css *.js guide.bin manifest.webmanifest | sha256sum | cut -c1-10); sed -i "s/VERSION = 'dev'/VERSION = '$v'/" "$out/sw.js"; touch "$out/.nojekyll"; echo "$v"
