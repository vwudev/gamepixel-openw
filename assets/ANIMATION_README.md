# Pixel World P1 — WebM Animation Intake

## Imported animation files
The `animations/` directory contains 13 renamed WebM files copied into the P1 asset structure.

- Character animations:
  - CHR-001 Player: idle, walk, run, greeting, gathering
  - CHR-002 Elder Moss: idle only
  - CHR-003 Forest Deer: idle, walk
- Environment and VFX:
  - ENV-001 Oak Tree: sway
  - ENV-002 Berry Bush: animation and a composite version with fireflies
  - VFX-001 Fireflies: particle animation
  - VFX-003 Campfire Flame: flame animation

## Processing performed
- Original uploaded WebM files are preserved in `source_original_webm/` with their original audio tracks.
- Game copies under `animations/` retain the VP9 video stream and have audio removed.
- Filenames were normalized to descriptive Pixel World names.
- The original P1 source images and folder structure were retained.

## Important technical validation
All 13 uploaded WebM files report VP9 video at 720x720 and 30 fps, with `yuv420p` pixel format. The originals also contain Opus audio.
`yuv420p` has no alpha channel. The inspected frame corners are RGB black (0,0,0), so these files are not confirmed transparent WebM files. They may render with a black square background in the game.
Do not treat the files as transparent production assets until they are re-exported with actual VP9 alpha (for example, `yuva420p`) and validated in a player that supports alpha.

## Missing animation
CHR-002 Elder Moss greeting animation was not present in the uploaded 13 files. It has not been fabricated or substituted.

## Suggested browser playback
Use HTML `<video>` elements for WebM playback. Keep animation state switching in game logic. The files are currently intake/test assets, not optimized spritesheets.
