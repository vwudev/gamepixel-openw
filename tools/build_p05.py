#!/usr/bin/env python3
"""Pixel World P05 - player animation pipeline (front/back walk, chop and mine pre-impact).

    python3 tools/build_p05.py          # patches assets/atlas.js in place (idempotent) and writes assets/sheets/player_*.webp
    (tools/build_assets.py also calls build() so a full asset rebuild keeps the P05 entries)

Reads ONLY from assets/master/characters/CHR_001_PLAYER_P05 (never writes there).
Source facts (measured, see docs/P5_REPORT.md):
    5829_spritesheet.webp  2840x7584, 10 cols x 12 rows, 284x632 per frame, 120 frames -> walking, facing the camera (FRONT / DOWN)
    5828_spritesheet.webp  2720x7440, 10 cols x 12 rows, 272x620 per frame, 120 frames -> walking, back to the camera (BACK / UP)
    player_chop_preimpact_spritesheet.png  1950x1620, 5x3, 390x540, 15 frames
    player_mine_preimpact_spritesheet.png  1750x2240, 5x4, 350x560, 16 frames
Processing (no pixel is recoloured, no frame is invented):
    1. every clip is scaled so the body (hair top -> boot soles, median over the clip) is as tall as the P04 player_idle body
       (121 shipped px = 60.5 logical px). The clips have different body/frame ratios, so a single frame-height ratio would
       make Mine look ~12% smaller than Walk; the body is the stable reference.
    2. walk clips: real frames only, every 2nd frame (15 fps like P04), and the loop seam is chosen as the start/length with
       the smallest first-vs-next-frame difference (the 120-frame sources are ~4 strides and do not loop as a whole).
    3. all frames of a clip share one union crop, so feet stay registered; the anchor is the foot point (bottom centre).
    4. one-shot clips keep every frame (15 / 16) in order.
"""
import glob, json, os, re, sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "assets")
SRC = os.path.join(A, "master", "characters", "CHR_001_PLAYER_P05")
SHIP = 2
REF_BODY = 121.0      # P04 player_idle: hair top -> feet, shipped px (measured, 26 frames: 121-122)
WALK_FPS = 15.0       # P04 player_walk/run use 15 fps
ONCE_FPS = 15.0       # nominal; game.js stretches one-shot clips over the action time (see ONCE_FPS_MIN/MAX)

# id, source file, cols, frame w, frame h, n frames, kind, description
CLIPS = [
    ("player_walk_down", "5829_spritesheet.webp", 10, 284, 632, 120, "loop", "Walk, FRONT view (facing camera) - used for facing DOWN"),
    ("player_walk_up", "5828_spritesheet.webp", 10, 272, 620, 120, "loop", "Walk, BACK view - used for facing UP"),
    ("player_chop", "player_chop_preimpact_spritesheet.png", 5, 390, 540, 15, "once", "Chop tree, pre-impact wind-up (one-shot, faces right)"),
    ("player_mine", "player_mine_preimpact_spritesheet.png", 5, 350, 560, 16, "once", "Mine rock/ore, pre-impact wind-up (one-shot, faces right)"),
]


def slice_frames(path, cols, fw, fh, n):
    im = Image.open(path).convert("RGBA")
    cols_ok = im.width // fw
    assert cols_ok >= cols and im.height >= ((n + cols - 1) // cols) * fh, f"{path}: sheet smaller than the stated grid"
    return [im.crop(((i % cols) * fw, (i // cols) * fh, (i % cols + 1) * fw, (i // cols + 1) * fh)) for i in range(n)]


def body_height(a):
    """hair top -> lowest opaque pixel. Hair = saturated orange-brown; falls back to bbox top when none is found."""
    al = a[..., 3] > 40
    r, g, b = (a[..., k].astype(int) for k in range(3))
    hair = al & (r > 140) & (g > 50) & (g < 120) & (b < 70) & (r - g > 50)
    ys = np.where(al.any(axis=1))[0]
    hy = np.where(hair.any(axis=1))[0]
    top = hy.min() if len(hy) else ys.min()
    return ys.max() - top + 1


def foot_x(a):
    """x centre of the legs: alpha mass of the lowest 40% of the opaque rows, ignoring magenta key spill."""
    al = a[..., 3] > 40
    r, g, b = (a[..., k].astype(int) for k in range(3))
    spill = (r > 110) & (b > 100) & (g < 90)
    ys = np.where(al.any(axis=1))[0]
    y0 = ys.min() + int((ys.max() - ys.min()) * 0.6)
    m = al & ~spill
    m[:y0] = False
    xs = np.where(m)[1]
    return float(xs.mean()) if len(xs) else a.shape[1] / 2


def gray(f, small=4):
    f = f.resize((f.width // small, f.height // small))
    bg = Image.new("RGBA", f.size, (128, 128, 128, 255)); bg.alpha_composite(f)
    return np.array(bg.convert("L")).astype(float)


def pick_loop(frames):
    """Best (start, length) of a walking loop on the 30fps source: length 20..70 (even), minimising |frame[s] - frame[s+L]|
    (frame s+L would be the next frame after the last one, so it should look like frame s)."""
    g = [gray(f) for f in frames]
    best = None
    for L in range(20, 71, 2):
        for s in range(0, len(frames) - L):
            cost = np.abs(g[s] - g[s + L]).mean() + 0.35 * np.abs(g[s + L - 1] - g[s + L]).mean()
            # also require the step into the seam to be as smooth as the average step
            if best is None or cost < best[0]:
                best = (cost, s, L)
    return best


def build_clip(cid, fname, cols, fw, fh, n, kind, desc, manifest):
    frames = slice_frames(os.path.join(SRC, fname), cols, fw, fh, n)
    arr = [np.array(f) for f in frames]
    scale = REF_BODY / float(np.median([body_height(a) for a in arr]))
    note = ""
    if kind == "loop":
        cost, s, L = pick_loop(frames)
        idx = list(range(s, s + L, 2))
        note = f"loop seam: source frames {s}..{s+L-1} step 2 ({len(idx)} frames), seam diff {cost:.1f}"
    else:
        idx = list(range(n))
    sel = [arr[i] for i in idx]
    al = np.stack([a[..., 3] > 8 for a in sel])
    ys = np.where(al.any(axis=(0, 2)))[0]; xs = np.where(al.any(axis=(0, 1)))[0]
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
    fx = float(np.median([foot_x(a) for a in sel])); fy = float(np.median([np.where(a[..., 3] > 40)[0].max() for a in sel]))
    ow, oh = max(1, round((x1 - x0) * scale)), max(1, round((y1 - y0) * scale))
    out_frames = [Image.fromarray(np.ascontiguousarray(a[y0:y1, x0:x1])).resize((ow, oh), Image.LANCZOS) for a in sel]
    ncols = max(1, min(len(out_frames), 4096 // ow))
    rows = -(-len(out_frames) // ncols)
    sheet = Image.new("RGBA", (ncols * ow, rows * oh), (0, 0, 0, 0))
    for i, f in enumerate(out_frames):
        sheet.paste(f, ((i % ncols) * ow, (i // ncols) * oh))
    outp = os.path.join(A, "sheets", cid + ".webp")
    os.makedirs(os.path.dirname(outp), exist_ok=True)
    sheet.save(outp, "WEBP", lossless=True, quality=100, method=6)
    ax, ay = round((fx - x0) * scale), min(oh, round((fy + 1 - y0) * scale))
    entry = {"src": "sheets/%s.webp" % cid, "fw": ow, "fh": oh, "n": len(out_frames), "cols": ncols,
             "fps": WALK_FPS if kind == "loop" else ONCE_FPS, "scale": SHIP, "ax": ax, "ay": ay,
             "mode": kind, "blend": "normal", "fade": 0}
    if kind == "once":
        entry["hold"] = True
    manifest.append({"id": cid, "kind": "animation", "purpose": desc, "output": "sheets/%s.webp" % cid,
                     "source": "master/characters/CHR_001_PLAYER_P05/" + fname,
                     "steps": f"slice {cols} cols grid {fw}x{fh} x{n} > frames {idx[0]}..{idx[-1]}{' step 2' if kind=='loop' else ''} > union crop {x1-x0}x{y1-y0} > uniform resize x{scale:.4f} (Lanczos, body height normalised to P04 idle) > repack {ncols} cols",
                     "size_px": f"{ow*ncols}x{oh*rows} ({len(out_frames)} frames of {ow}x{oh})", "logical": f"{ow/SHIP:.1f}x{oh/SHIP:.1f} per frame",
                     "status": "ok", "notes": note or "one-shot, every source frame kept"})
    print(f"  {cid}: {len(out_frames)} frames {ow}x{oh} scale {scale:.4f} anchor ({ax},{ay}) sheet {os.path.getsize(outp)//1024} KB {note}")
    return cid, entry


def build(atlas, manifest):
    """Add the P05 clips to an in-memory atlas dict / manifest list."""
    for row in CLIPS:
        cid, entry = build_clip(*row, manifest)
        atlas["anims"][cid] = entry


def main():
    ap = os.path.join(A, "atlas.js")
    txt = open(ap, encoding="utf-8").read()
    m = re.search(r"window\.PW_ATLAS=(\{.*\});", txt, re.S)
    atlas = json.loads(m.group(1))
    manifest = []
    print("P05 player animations:")
    build(atlas, manifest)
    atlas["version"] = "P5"
    open(ap, "w", encoding="utf-8").write("/* generated by tools/build_assets.py + tools/build_p05.py - do not edit */\nwindow.PW_ATLAS=" + json.dumps(atlas, separators=(",", ":")) + ";\n")
    mp = os.path.join(A, "PROCESSED_MANIFEST.json")
    pm = json.load(open(mp))
    ids = {e["id"] for e in manifest}
    pm["entries"] = [e for e in pm["entries"] if e["id"] not in ids] + manifest
    json.dump(pm, open(mp, "w"), indent=1)
    import csv
    with open(os.path.join(A, "PROCESSED_MANIFEST.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["id", "kind", "purpose", "output", "source", "steps", "size_px", "logical", "status", "notes"])
        w.writeheader(); w.writerows(pm["entries"])
    print("ok:", len(manifest), "P05 entries")


if __name__ == "__main__":
    main()
