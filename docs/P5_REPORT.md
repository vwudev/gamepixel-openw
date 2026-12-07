# Pixel World P5 — Player & Animation (report)

Baseline: P4 (test_p3 / test_p4 / test_dist all green). Architecture kept: `assets/atlas.js` is the only place with asset paths/sizes, `js/assets.js` loader, `js/sprites.js` drawing, `js/game.js` logic, classic scripts, localStorage + JSON save (SAVE_VERSION unchanged, 3).

## 1. Source assets (`assets/master/characters/CHR_001_PLAYER_P05/`, never modified)
| file | measured | role |
|---|---|---|
| `5829_spritesheet.webp` | 2840×7584, 10×12 grid, 284×632, 120 frames | walk, **FRONT** (facing camera) → `DOWN` |
| `5828_spritesheet.webp` | 2720×7440, 10×12 grid, 272×620, 120 frames | walk, **BACK** → `UP` |
| `player_chop_preimpact_spritesheet.png` | 1950×1620, 5×3, 390×540, 15 frames | chop wind-up, one-shot |
| `player_mine_preimpact_spritesheet.png` | 1750×2240, 5×4, 350×560, 16 frames | mine wind-up, one-shot |

Sheets were verified pixel-identical to the loose frame folders.

## 2. Pipeline (`tools/build_p05.py`, also called by `tools/build_assets.py`)
* Body height (hair top → soles, median per clip) is normalised to the P4 idle body (121 shipped px). Body/frame ratios differ per clip (93% / 93% / 93% / 82%), so scaling by frame height, as the first spec formula says, would make Mine ~12% smaller. Resulting scales: 0.2088 (front), 0.2101 (back), 0.2410 (chop), 0.2630 (mine).
* Walk clips: real frames only, every 2nd frame (15 fps like P4). The 120-frame sources are ~4 strides and do not loop whole, so the loop seam is picked by minimum frame difference: front frames 64–93 (15 frames), back frames 51–78 (14 frames). Stride ≈ 0.9–1.0 s, P4 walk is 1.07 s.
* One union crop per clip keeps feet registered; anchor = foot point (bottom centre). Max foot offset 2 shipped px.
* Output: 4 sheets, ~0.76 MB shipped, 2.3 MB decoded (raw sources would decode to ~167 MB).

## 3. Runtime
* `playerAnim()` (game.js) decides the clip: dialogue → greeting; action on tree → `player_chop`; rock/crystal → `player_mine`; other action → `player_gathering`; walking up/down → back/front sheet (Shift = same sheet at 1.5× speed); left/right → P4 walk/run (flipX for left); otherwise P4 idle. A missing P5 sheet falls back to the P4 clip.
* One-shot clips (`mode:'once'`) clamp to the last frame, never wrap. The wind-up is stretched over the action time (10–24 fps, constants `ONCE_FPS_MIN/MAX`) and the last frame is held until the action completes, then the player returns to idle.
* Chop/mine clips face right; they flip toward the target on screen and set `player.face` to left/right.
* Any move key cancels the action immediately (existing P4 rule, now covered by a test).
* Facing: single axis → that axis; diagonal → keep the current facing while its axis ≥ 60% of the other, else the dominant axis (no flicker on keyboard diagonals or analog stick).

## 4. Tests
`tests/test_p05.py` (36 checks): atlas/sheet geometry, body-height consistency, foot anchoring, memory/size budget, 4-direction mapping, sprint, diagonal stability, chop 0→14 and mine 0→15 monotonic one-shot, hold of last frame, return to idle, flip toward target, interruption, bush keeps gathering, facing saved, fallback with sheets blocked, draw time. `test_p3.py`: 3 stale P4 expectations corrected (save version 3, 23 resources) and chop now expects `player_chop`. `test_dist.py`: 34 → 38 assets. Full `build_assets.py` rebuild reproduces the same atlas; P4 sheets byte-identical.

## 5. Known limits / open decisions
* **Asset defects (art not altered):** chop frames have transparent holes in trousers/boots and magenta key spill at the feet; mine has a small spill; chop frame 012 is a ghosted cross-fade; the axe is clipped at the frame edge (left in 5–11, right in 13–14) and the pickaxe tip at the left edge. Re-export from videos 5833/5834 is the real fix.
* `player_mine_preimpact_contact.jpg` shows 20 frames, the folder/sheet/manifest have 16.
* Standing still after walking up/down returns to P4 idle, which faces the camera (spec as written). Option: hold a walk-sheet pose instead.
* No dedicated vertical run sheet: sprint reuses the walk sheet faster.
* Not tested on a real Android device or by eye on other browsers; acceptance is the project owner's.
