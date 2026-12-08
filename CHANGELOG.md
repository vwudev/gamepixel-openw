# Changelog — Pixel World

## [P06] — World Expansion, Procedural Water, Fishing & Modern HUD
### Added
- **100×100 Isometric World Expansion (`js/game.js`):**
  - Expanded map from `24×24` to `100×100` tiles using the native `64×32` 2:1 isometric renderer and offscreen ground bake (`buildGround`).
  - Expanded **Central Village** (`(50,51)`) with 4 houses, perimeter fences, dirt plaza, interconnected roads, campfire, Elder Moss, and Angler Finn.
  - Scaled up the **World Tree** (`2.35x`) and **Ancient Shrine** (`1.45x`) in the Northern Sacred Grove (`(50,11.5)`–`(50,17)`).
  - Added **Western Mirror Lake**, **Eastern Sunburst Lake**, connecting winding river, northern brook, and 4 wooden bridges.
- **Procedural Water Shader (`buildWater`, `drawWater`):**
  - Automatic shoreline depth detection (`waterDepth === 1` shallow `#5ec8e5` with foam border vs `waterDepth === 2` deep `#247ba0`) with animated pixel wave ripples.
- **3-Tier / 9-Fish Fishing System (`fishing`, `FISH_TABLE`):**
  - Craftable `Fishing Rod` (`3 wood + 2 stone`) at the campfire.
  - 4-state fishing loop: `CAST` (Bezier line + bobber) -> `WAIT` (2–5s) -> `BITE` (`!` alert + ripple + SFX) -> `CATCH` (`1.8s` window for PC & Mobile).
  - Weighted loot table: Common 60% (`fish_minnow`, `fish_carp`, `fish_perch`, `fish_catfish`), Rare 30% (`fish_trout`, `fish_eel`, `fish_koi`), Legendary 10% (`fish_crystal`, `fish_spirit`).
- **Modern Pixel HUD, Minimap & Quest Tracker (`index.html`, `js/game.js`):**
  - Translucent `rgba(18,22,33,0.85)` HUD panels, 8-slot hotbar with rarity borders, top-right `OffscreenCanvas` Minimap with real-time entity dots, live Active Quest Tracker, and Quest Journal modal (`[Q]`).

### Preserved (Zero Regression)
- Kept `assets/atlas.js`, `js/assets.js`, `js/sprites.js`, and `js/audio.js` intact.
- Preserved all P3/P4/P5 animations (`player_chop`, `player_mine`, `player_walk_up/down`, `tree_sway`, `bush_sway`, `deer_idle/walk`, `fireflies`), WebAudio synthesis, and checksum save compatibility (`SAVE_VERSION = 4`, backward-compatible with `v2`/`v3`).

## P08e — Fishing, HUD & profile polish
- Fixed sprite animation fallback when a fishing state asset is unavailable; strengthened asynchronous asset dimension validation for sprite sheets (width and required row height).
- Reworked fishing feedback: visible underwater fish silhouettes, bobber shadow/ripple, face-aware rod placement, clearer bite prompt and a two-pull timing challenge.
- Added a saved-character profile card to the title/index screen.
- Added collapsible debug panel and fullscreen toggle; refreshed asset cache version.


## P08f – Fishing sprite-sheet synchronization
- Declared exact fishing sheet geometry (4500×1344; 25×8 cells; 180×168 px per frame) in both the fishing manifest and runtime atlas.
- Added asynchronous asset validation for both width and height, frame-grid bounds, and exact declared sheet dimensions.
- Hardened animation frame extraction against out-of-bounds source rectangles.
- Removed the duplicate hand-drawn fishing rod; recalibrated the dynamic line extension from measured fishing-frame tip coordinates and added an underwater shadow.
