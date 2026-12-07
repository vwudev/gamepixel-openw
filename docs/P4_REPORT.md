# Pixel World P4 — Report

Baseline: P3 (64 checks passing). Architecture kept: `assets/atlas.js` (only place with asset paths/sizes), `js/assets.js` loader, `js/sprites.js` drawing, `js/game.js` logic, classic scripts (still opens from `file://`).

## 1. Crystal ore, river, bridge
* `crystal` resource: 3 charges, 3 s, respawn 60 s, item `crystal` (bag icon = `crystal_ore` still), counted in `stats.gathered.crystal`, cyan glow while mineable, grey cached tint when depleted. 3 nodes appended **after** the 20 P3 nodes at fixed far-bank spots (no rng consumed), so indices 0-19 never change.
* River: cells y=18,19 (`RIVER`), blocked by `inWater()` except the bridge corridor (`BRIDGE`, x=12). Scenery/structures/deer avoid it (`reservedAt`). Bridge uses the supplied `bridge` still, drawn as a ground decal so the player walks over it. Dirt path continues along the bridge approach. Campfire is forced onto the start bank.
* Water has **no supplied art**: 8 procedural animated frames (blue gradient + ripples), recorded here as a placeholder.

## 2. Craft / quest loop
* Quest (`game.progress.quest`): 0 talk → 1 bring 3 wood + 2 berries → 2 offer 2 crystals at the shrine (HUD objective line) → 3 tell Elder → 4 done. Elder Moss dialogue is stage-dependent (stage 0 keeps the 3 P3 lines).
* Campfire (interactable, unlocked at stage 2): Stone Axe (4 wood, 2 stone; trees ×0.6 time), Stone Pickaxe (3 wood, 4 stone; rocks and crystals ×0.6), Berry Tonic (3 berries; +30 % speed 60 s, repeatable, not saved).
* Shrine at stage 2 takes 2 crystals and grants **Blessing** (25 % double yield). The craft panel pauses the game; Esc closes it first.

## 3. Audio
`js/audio.js`, WebAudio only: gather/pickup/craft/quest/shrine/UI/step SFX, river ambience that follows the player's distance, generative A-minor pad + plucks as music. Starts on the first click/key/touch (browser policy), suspends when the tab is hidden, never throws. Settings `music/sfx/volume` live in `pixelworld.settings`; old settings files still load. Audio **content** cannot be heard by the tests: they check unlock, per-sound counters, mute switches and persistence.

## 4. Performance and packaging
Measured here (headless Chromium, software GL, 1000x640, same scene, 4 s):

| | P3 | P4 |
|---|---|---|
| `drawImage` calls / frame | 587 | 96 |
| main-thread task ms / frame | 17-19 | 9-10 |

* Ground baked once into an offscreen canvas and blitted with one `drawImage` (rebuilt only if the pixel ratio changes); off-screen objects are culled; `S.still` has a no-`save()` fast path.
* `ctx.filter` removed: depleted rock/bush/crystal use cached tinted copies (fixes the P3 known issue on older Safari).
* Adaptive resolution: under 38 fps for 3 s at pixel ratio > 1 the render scale drops one 0.5 step (tested with 14x CPU throttling).
* `python3 tools/build_dist.py` → `dist/`: one minified bundle (47 KB, 18 KB gzip), runtime assets only (~7 MB; the 24 MB of `.webm` + masters stay out), manifest + icons, `sw.js` precaching everything under a content-hash cache name → installable and playable **offline**. `.github/workflows/pages.yml` builds and deploys it to GitHub Pages.

## 5. Save / test compatibility
* `SAVE_VERSION` 3, `MIN_VERSION` 2. Version 1 and newer-than-3 are still rejected with the same messages; checksum rules unchanged.
* v2 saves load: profile, inventory, stats, position and the first 20 node states are applied; `progress` defaults; crystal ore starts fresh. A node list may be **shorter** than the map (prefix must match kinds) but never longer.
* New fields are sanitised: `quest` clamped 0-4, tools/blessing only literal `true`, `crafted` ≥ 0.
* Tests: `test_p3.py` kept, 3 expectations updated (version 3, 23 nodes) — the other 61 of its 64 checks are untouched. New: `test_p4.py` (67 checks) and `test_dist.py` (12).

## 6. Known limits
Water is procedural; crystal icon reuses the ore sprite; no art for tools/tonic (text only); audio untested by ear and on real devices; Safari/iOS and real phones still untested; adaptive resolution verified only through CPU throttling; two tabs still overwrite each other's autosave; the bridge cannot be crossed by deer (they avoid water).
