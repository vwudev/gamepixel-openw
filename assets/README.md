# Pixel World — P1 Asset Intake

## What this package contains
- 21 source images extracted from Messenger.zip.
- Renamed and sorted into the current Pixel World asset folder structure.
- Original image pixels were preserved; no background removal, resizing, or recoloring was performed.
- `ASSET_MANIFEST.csv` maps each original filename to its new path and records dimensions.

## Important inspection notes
1. All 21 files are RGB images, not RGBA. They do not contain an alpha channel. White/gray/dark backgrounds visible in the images are part of the image pixels and must be removed or masked before using them as transparent in-game sprites.
2. `ENV_001_OAK_TREE_SOURCE.png` is the isolated-looking oak tree (contact sheet item 18).
3. `ENV_008_OAK_TREE_GROUNDED_VARIANT_SOURCE.png` is a second oak tree render with a visible ground/base and background (item 7). Keep it as a variant; do not treat it as a duplicate.
4. `ENV_004_GRASS_TERRAIN_TILE_SOURCE.png` is the flat diamond grass surface (item 14); `ENV_007_GRASS_BLOCK_TILE_SOURCE.png` is a raised terrain block with visible sides (item 6). They serve different purposes.
5. `VFX_001_PARTICLE_VARIATIONS_SHEET_SOURCE.png` is a multi-symbol particle reference sheet, not yet a game-ready spritesheet with a defined frame order.
6. These are source/master images only. No animation frames or production spritesheets have been generated yet.

## Naming convention
`CATEGORY_ID_DESCRIPTION_SOURCE.png`

Categories:
- ENV: Environment and terrain
- CHR: Characters
- STR: Structures
- OBJ: Objects and resources
- VFX: Visual effects

## Recommended next processing
- Remove backgrounds carefully and export true RGBA PNG.
- Keep original `_SOURCE` files unchanged.
- Create cleaned derivatives with `_CUTOUT` suffix.
- Only after visual approval, generate image-to-video animations and extract frames.
