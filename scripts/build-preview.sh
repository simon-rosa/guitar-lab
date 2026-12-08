#!/usr/bin/env bash
# Assemble l'aperçu web publiable (page hébergée) dans apps/desktop/preview-dist.
# Le serveur d'aperçu ne sert pas les .sf2 : la banque de sons est livrée en base64.
set -euo pipefail
cd "$(dirname "$0")/../apps/desktop"
npx vite build >/dev/null
OUT=preview-dist
rm -rf "$OUT" && mkdir -p "$OUT/font" "$OUT/soundfont"
cp -r dist/index.html dist/icon.svg dist/assets "$OUT/"
cp dist/font/Bravura.woff2 dist/font/Bravura.woff dist/font/Bravura-OFL.txt "$OUT/font/"
cp dist/font/AtkinsonHyperlegibleNext.woff2 dist/font/AtkinsonHyperlegibleNext-Italic.woff2 dist/font/AtkinsonHyperlegibleNext-OFL.txt "$OUT/font/"
base64 -w 0 dist/soundfont/sonivox.sf2 > "$OUT/soundfont/sonivox.sf2.b64.txt"
cp dist/soundfont/LICENSE "$OUT/soundfont/LICENSE.txt"
# Instruments MuseScore : seuls les petits fichiers (< 2,2 Mo) sont livrés dans l'aperçu.
mkdir -p "$OUT/soundfont/msbasic"
for f in dist/soundfont/msbasic/*.sf3; do
  if [ "$(stat -c %s "$f")" -lt 2300000 ]; then base64 -w 0 "$f" > "$OUT/soundfont/msbasic/$(basename "$f").b64.txt"; fi
done
cp dist/soundfont/msbasic/LICENSE.txt "$OUT/soundfont/msbasic/LICENSE.txt"
# Modèle de transcription d'accords (Basic Pitch).
mkdir -p "$OUT/models/basic-pitch"
cp dist/models/basic-pitch/model.json "$OUT/models/basic-pitch/model.json"
cp dist/models/basic-pitch/LICENSE.txt "$OUT/models/basic-pitch/LICENSE.txt"
base64 -w 0 dist/models/basic-pitch/group1-shard1of1.bin > "$OUT/models/basic-pitch/group1-shard1of1.bin.b64.txt"
find "$OUT" -type f | sort | wc -l
