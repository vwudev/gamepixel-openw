#!/usr/bin/env python3
"""Pixel World P9a - shrink renamed WebP assets for GitHub web upload.
usage: python3 optimize_p9a.py <renamed_dir> <out_dir>
 * NPC sheets (6 frames, fractional pitch 497.67): slice per frame, align feet per sheet, ONE common cell for all 24 NPC sheets,
   downscale so one native art pixel (~9 px in the source) becomes 2 px, repack with an integer pitch.
 * environment strips (6 frames): slice, crop to the sheet's union bbox, repack with integer pitch (no resampling).
 * stills / sets: crop transparent margins (crops: also 1/4 reduction, native block = 8 px).
 * player strips + fire: already integer pitch; re-encoded only.
 Encoder: lossless WebP, method 6, exact=False (RGB under alpha 0 is zeroed - this alone halves the old files).
 Art is never recoloured. The two faint ghost-star watermark clusters that do not touch any sprite pixel are removed; watermarks
 blended into sprite pixels are left alone."""
import os, sys, io, csv, json, glob, shutil
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
SRC, OUT = sys.argv[1], sys.argv[2]
NPC_FACTOR = 2/9          # 9 px native block -> 2 px
CROP_FACTOR = 1/4         # crop_* stills, native block 8 px -> 2 px
def save(im, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    a = np.array(im.convert('RGBA')); a[a[..., 3] == 0] = 0
    Image.fromarray(a).save(path, 'WEBP', lossless=True, quality=100, method=6, exact=False)
    return os.path.getsize(path)
def ghost_strip(a):
    faint = (a[..., 3] > 0) & (a[..., 3] <= 90) & (a[..., :3].min(2) >= 180)
    core = ndi.binary_erosion(faint, iterations=2); lab, n = ndi.label(ndi.binary_dilation(core, iterations=4)); rm = 0
    solid = ndi.binary_dilation(a[..., 3] >= 200, iterations=6)
    for k, sl in enumerate(ndi.find_objects(lab), 1):
        comp = (lab[sl] == k) & faint[sl]
        if comp.sum() >= 60 and (comp & solid[sl]).sum() < comp.sum() * .5: a[sl][comp] = 0; rm += 1
    return rm
def bbox_a(a, thr=8):
    m = a[..., 3] > thr; ys, xs = np.nonzero(m)
    return (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1) if len(ys) else (0, 0, 1, 1)
def slice6(im, n=6):
    w = im.width; return [im.crop((round(i * w / n), 0, round((i + 1) * w / n), im.height)) for i in range(n)]
rows = []
def rec(new, size, frames, cw, ch, note=''): rows.append(dict(new_path=new, size_kb=round(size / 1000), frames=frames, cell_w=cw, cell_h=ch, note=note))
before = sum(os.path.getsize(f) for f in glob.glob(SRC + '/assets/*/*.webp'))

# ---------------- NPC ----------------
npc = {}
removed = 0
for f in sorted(glob.glob(SRC + '/assets/sheets/npc_*.webp')):
    im = Image.open(f).convert('RGBA'); a = np.array(im); removed += ghost_strip(a); im = Image.fromarray(a)
    frs = [np.array(x) for x in slice6(im)]
    feet = int(np.median([bbox_a(x)[3] for x in frs]))
    cx = int(np.median([(bbox_a(x)[0] + bbox_a(x)[2]) // 2 for x in frs]))
    npc[os.path.basename(f)] = (frs, feet, cx)
# canvas (source px) around the common anchor: left/right/up/down extents over all frames
L = R = U = 0; D = 6
for name, (frs, feet, cx) in npc.items():
    for x in frs:
        b = bbox_a(x); L = max(L, cx - b[0]); R = max(R, b[2] - cx); U = max(U, feet - b[1]); D = max(D, b[3] - feet)
s = NPC_FACTOR; CW = int(np.ceil((L + R) * s)); CH = int(np.ceil((U + D) * s))
for name, (frs, feet, cx) in npc.items():
    sheet = Image.new('RGBA', (CW * 6, CH), (0, 0, 0, 0))
    for i, x in enumerate(frs):
        cell = Image.new('RGBA', (L + R, U + D), (0, 0, 0, 0)); cell.alpha_composite(Image.fromarray(x), (L - cx, U - feet))
        small = cell.resize((round((L + R) * s), round((U + D) * s)), Image.BOX)       # premultiplied by Pillow for RGBA
        sheet.alpha_composite(small, (i * CW, 0))
    p = os.path.join(OUT, 'assets/sheets', name); sz = save(sheet, p); rec('assets/sheets/' + name, sz, 6, CW, CH, f'feet row {round(U * s)}, centre x {round(L * s)}')
# ---------------- environment strips (6 frames) ----------------
for name in ['bush_sway', 'tree_small_sway', 'tree_medium_sway', 'tree_large_sway', 'tree_stump_anim']:
    im = Image.open(f'{SRC}/assets/sheets/{name}.webp').convert('RGBA'); frs = slice6(im)
    bbs = [bbox_a(np.array(x)) for x in frs]; x0 = min(b[0] for b in bbs); y0 = min(b[1] for b in bbs); x1 = max(b[2] for b in bbs); y1 = max(b[3] for b in bbs)
    w, h = x1 - x0, y1 - y0; sheet = Image.new('RGBA', (w * 6, h), (0, 0, 0, 0))
    for i, x in enumerate(frs): sheet.alpha_composite(x.crop((x0, y0, x1, y1)), (i * w, 0))
    sz = save(sheet, f'{OUT}/assets/sheets/{name}.webp'); rec(f'assets/sheets/{name}.webp', sz, 6, w, h, 'cropped, no resampling')
# ---------------- player strips / fire: re-encode ----------------
for f in sorted(glob.glob(SRC + '/assets/sheets/player_*.webp')) + [SRC + '/assets/sheets/campfire.webp']:
    im = Image.open(f).convert('RGBA'); name = os.path.basename(f)
    # fire: vertical crop only (frames are 416 px wide, integer pitch)
    if name == 'campfire.webp':
        b = bbox_a(np.array(im)); im = im.crop((0, b[1], im.width, b[3]))
    sz = save(im, f'{OUT}/assets/sheets/{name}'); rec('assets/sheets/' + name, sz, '', im.height, im.height if 'player' in name else '', 're-encoded' if 'player' in name else 'vertical crop')
# ---------------- stills ----------------
for f in sorted(glob.glob(SRC + '/assets/processed/*.webp')):
    name = os.path.basename(f); im = Image.open(f).convert('RGBA'); b = bbox_a(np.array(im))
    if name.startswith(('crop_', 'tile_')) or name.endswith('_set.webp'): im = im.crop(b)
    if name.startswith('crop_'): im = im.resize((round(im.width * CROP_FACTOR), round(im.height * CROP_FACTOR)), Image.BOX)
    sz = save(im, f'{OUT}/assets/processed/{name}'); rec('assets/processed/' + name, sz, '', im.width, im.height, 'cropped' + (' + 1/4' if name.startswith('crop_') else ''))
after = sum(r['size_kb'] for r in rows) * 1000
with open(OUT + '/P9a_OPTIMIZED_MAP.csv', 'w', newline='', encoding='utf-8-sig') as fh:
    w = csv.DictWriter(fh, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
print(f'ghost watermark clusters removed: {removed}')
print(f'NPC cell {CW}x{CH}   before {before/1e6:.1f} MB -> after {after/1e6:.1f} MB  ({100*after/before:.0f}%)')
big = sorted(rows, key=lambda r: -r['size_kb'])[:6]; print('largest:', [(r['new_path'].split('/')[-1], r['size_kb']) for r in big])
