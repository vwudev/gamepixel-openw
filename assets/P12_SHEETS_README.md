# P12 Sheet Integration

## Integrated assets
- Player: `player_idle_up.webp`, `player_fish_rod.webp` (9 frames each; canonical runtime paths).
- Angler Finn: `npc_angler_finn_fishing.webp` (10 frames; wired into `drawAngler()`).
- Plants: `plant_reed_green.webp`, `plant_coral_amber.webp`, `plant_berry_bush.webp`.
- Fish: `fish_amber_small.webp`, `fish_silver_blue.webp`, `fish_blue.webp`, `fish_golden.webp`, `fish_koi_orange.webp`.
- Fish shadows: `fish_shadow_common.webp`, `fish_shadow_monster.webp`.

## Processing rules
- Converted to lossless WebP to preserve pixel edges and alpha.
- Removed the final logo-bearing frame from sheets carrying the logo.
- Player sheets are synchronized to exactly 9 frames.
- Koi sheet had no detected logo; all 12 frames were retained and the white background was flood-filled to transparency.
- Fish names are descriptive placeholders where the art does not identify a species reliably. Do not bind these placeholders to `FISH_TABLE` IDs without review.

## Runtime
- New sheets are registered in `assets/atlas.js`.
- Angler Finn now renders with `npc_angler_finn_fishing`.
- Existing fish catch logic and `FISH_TABLE` were not changed.
- Original P11 player sheets are preserved under `assets/sheets/legacy_p11/` for rollback.

- Fish-shadow sheets are registered in the atlas; `js/fishing.js` still uses its existing procedural shadow renderer, so these two sheets are not yet drawn in-world.
