PIXEL WORLD — ASSET NORMALIZATION PATCH

Apply the files in this archive at the repository root.

REPLACE:
- assets/atlas.js
- all 16 existing files under assets/sheets/ (same filenames)

ADD:
- assets/sheets/player_fish_idle.webp
- assets/sheets/player_fish_cast.webp
- assets/sheets/player_fish_wait.webp
- assets/sheets/player_fish_reel.webp

REMOVE AFTER THE NEW ATLAS AND SHEETS ARE UPLOADED:
- assets/fishing/chr001_fishing.png
- assets/fishing/chr001_fishing.json

No game.js, sprites.js, assets.js, index.html, processed assets, or unrelated files need changes.

FRAME SAFETY:
- Original animation IDs preserved.
- All 661 frames retained (16 existing animations + 4 fishing states).
- No frame was removed: inspection did not prove any frame was redundant.
- Frame cells resized with nearest-neighbor, keeping full visible alpha bounds and anchoring.
- Sheets repacked row-major with at most 16 columns.
- WebP output is lossless.
