#!/usr/bin/env python3
"""Pixel World P3 asset pipeline.

    python3 tools/build_assets.py

Reads ONLY from assets/master (still sources) and assets/animations (WebM intake); never writes there.
Writes:
    assets/processed/*.png            cut-out stills (RGBA, trimmed, scaled to game size x SHIP_SCALE)
    assets/sheets/*.webp              animation spritesheets extracted from the WebM files
    assets/atlas.js                   window.PW_ATLAS = {...}  (the only place the game learns paths/sizes/anchors)
    assets/PROCESSED_MANIFEST.json/.csv   every output traced back to its source(s) + processing steps

Rules followed (from the project brief): original pixels are never recoloured; subjects are separated from
their baked background only by flood fill from the image border (reliable on these flat/gradient backgrounds);
no frame is ever invented - animation frames are real decoded WebM frames, resampled in time only.
"""
import csv, glob, json, os, subprocess, sys, tempfile, shutil
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import matte

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "assets")
SHIP = 2  # shipped pixels per logical (CSS) pixel for stills
manifest = []


def rel(p):
    return os.path.relpath(p, A).replace(os.sep, "/")


def save_png(arr, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray(arr).save(path, optimize=True)


def resize_rgba(arr, w, h):
    return np.array(Image.fromarray(arr).resize((max(1, round(w)), max(1, round(h))), Image.LANCZOS))


# ----------------------------------------------------------------------------------------------- stills
# id, source (relative to assets/master), target (axis, logical px), anchor (fx, fy of trimmed bbox), params, purpose
STILLS = [
    ("tile_grass", "environment/ENV_004_GRASS_TERRAIN_TILE_SOURCE.png", ("w", 65), (0.5, 0.5), dict(watermark=True), "Ground tile (flat iso diamond)"),
    ("tile_block", "environment/ENV_007_GRASS_BLOCK_TILE_SOURCE.png", ("w", 65), (0.5, 0.43), dict(watermark=True), "Raised terrain block (map-edge cliff)"),
    ("tree_oak", "environment/ENV_001_OAK_TREE_SOURCE.png", ("h", 122), (0.5, 0.965), dict(), "Oak tree (static fallback; animated version from WebM)"),
    ("tree_ancient", "environment/ENV_008_OAK_TREE_GROUNDED_VARIANT_SOURCE.png", ("h", 145), (0.5, 0.90), dict(watermark=True, erode=2), "Ancient glowing oak landmark"),
    ("bush_berry", "environment/ENV_002_BERRY_BUSH_SOURCE.png", ("h", 48), (0.5, 0.92), dict(), "Berry bush resource"),
    ("rock_boulder", "environment/ENV_003_STONE_BOULDER_SOURCE.png", ("h", 42), (0.5, 0.88), dict(), "Mineable stone boulder resource"),
    ("rock_cluster", "environment/ENV_005_ROCK_CLUSTER_SOURCE.png", ("h", 60), (0.5, 0.90), dict(), "Decorative rock formation"),
    ("house_starter", "structures/STR_001_STARTER_WOODEN_HOUSE_SOURCE.png", ("w", 210), (0.5, 0.80), dict(), "Starter wooden house"),
    ("fence", "structures/STR_002_WOODEN_FENCE_SOURCE.png", ("w", 44), (0.5, 0.80), dict(), "Fence segment"),
    ("bridge", "structures/STR_003_WOODEN_BRIDGE_SOURCE.png", ("w", 120), (0.5, 0.6), dict(), "Wooden bridge (reserved for P4 water)"),
    ("shrine", "structures/STR_004_MAGICAL_SHRINE_SOURCE.png", ("w", 110), (0.5, 0.70), dict(watermark=True, erode=2), "Magical forest shrine"),
    ("chest", "objects/OBJ_003_WOODEN_CHEST_SOURCE.png", ("w", 44), (0.5, 0.85), dict(), "Wooden chest (reserved for P5 storage)"),
    ("crystal_ore", "objects/OBJ_004_CRYSTAL_ORE_DEPOSIT_SOURCE.png", ("h", 56), (0.5, 0.88), dict(watermark=True), "Crystal ore deposit (reserved for P4 resource)"),
    ("item_log", "objects/OBJ_002_WOOD_LOG_SOURCE.png", ("w", 34), (0.5, 0.6), dict(), "Wood log: inventory icon + campfire logs"),
    ("item_berries", "objects/OBJ_001_RED_BERRIES_SOURCE.png", ("h", 30), (0.5, 0.6), dict(), "Berries inventory icon"),
    ("vfx_spark", "vfx/VFX_002_GATHERING_SPARK_SOURCE.png", ("w", 72), (0.5, 0.5), dict(erode=0, enclosed_white=False), "Gathering spark burst (code-driven pulse)"),
    ("npc_moss_still", "characters/CHR_002_ELDER_MOSS_SOURCE.png", ("h", 66), (0.5, 0.97), dict(), "Elder Moss static fallback"),
    ("player_still", "characters/CHR_001_PLAYER_SOURCE.png", ("h", 62), (0.5, 0.97), dict(), "Player static fallback"),
    ("deer_still", "characters/CHR_003_FOREST_DEER_SOURCE.png", ("h", 52), (0.5, 0.97), dict(), "Deer static fallback"),
    ("flame_still", "vfx/VFX_003_CAMPFIRE_FLAME_SOURCE.png", ("h", 44), (0.5, 0.96), dict(), "Campfire flame static fallback"),
]
atlas = {"version": "P3", "shipScale": SHIP, "stills": {}, "anims": {}}
cut_cache = {}


def build_still(sid, src, tgt, anchor, params, purpose):
    srcp = os.path.join(A, "master", src)
    rgb = np.array(Image.open(srcp).convert("RGB"))
    rgba, rep = matte.cutout(rgb, **params)
    cut_cache[sid] = rgba
    t, box = matte.trim(rgba)
    h0, w0 = t.shape[:2]
    axis, v = tgt
    s = v / (w0 if axis == "w" else h0)  # uniform scale: logical px per source px
    out = resize_rgba(t, w0 * s * SHIP, h0 * s * SHIP)
    outp = os.path.join(A, "processed", sid + ".png")
    save_png(out, outp)
    lw, lh = out.shape[1] / SHIP, out.shape[0] / SHIP
    atlas["stills"][sid] = {"src": "processed/" + sid + ".png", "w": out.shape[1], "h": out.shape[0], "scale": SHIP,
                            "ax": round(anchor[0] * out.shape[1]), "ay": round(anchor[1] * out.shape[0])}
    manifest.append({"id": sid, "kind": "still", "purpose": purpose, "output": rel(outp), "source": "master/" + src,
                     "steps": f"flood-fill bg removal (tol_seed=40, tol_step=5{', watermark island drop' if params.get('watermark') else ''}) > trim bbox {box} > uniform resize x{s*SHIP:.4f} (Lanczos, premultiplied)",
                     "size_px": f"{out.shape[1]}x{out.shape[0]}", "logical": f"{lw:.1f}x{lh:.1f}", "status": "ok",
                     "notes": f"bg removed {rep['bg_ratio']*100:.0f}% of pixels; no recolour"})


def build_derived():
    """Derived stills that are crops of an already-cut-out source (still traceable)."""
    # Tree stump: lower trunk of the oak, used for the depleted state (no stump asset was supplied).
    t, _ = matte.trim(cut_cache["tree_oak"])
    h, w = t.shape[:2]
    y0 = int(h * 0.74)
    crop = t[y0:]
    crop, box = matte.trim(crop)
    s = 122 / h
    out = resize_rgba(crop, crop.shape[1] * s * SHIP, crop.shape[0] * s * SHIP)
    # flatten the cut edge slightly: fade nothing, just keep pixels as they are
    p = os.path.join(A, "processed", "tree_stump.png"); save_png(out, p)
    atlas["stills"]["tree_stump"] = {"src": "processed/tree_stump.png", "w": out.shape[1], "h": out.shape[0], "scale": SHIP,
                                     "ax": round(0.5 * out.shape[1]), "ay": round(0.93 * out.shape[0])}
    manifest.append({"id": "tree_stump", "kind": "still-derived", "purpose": "Depleted tree state (lower 26% of oak trunk)", "output": rel(p),
                     "source": "master/environment/ENV_001_OAK_TREE_SOURCE.png", "steps": "cutout > crop rows 74-100% of trimmed tree > same scale as tree_oak",
                     "size_px": f"{out.shape[1]}x{out.shape[0]}", "logical": f"{out.shape[1]/SHIP:.1f}x{out.shape[0]/SHIP:.1f}", "status": "placeholder-quality",
                     "notes": "No stump asset supplied. Crop of the real trunk; the top edge is a plain cut. Replace when a stump asset exists."})
    # Elder Moss portrait for the dialogue box: head and shoulders of the still.
    t, _ = matte.trim(cut_cache["npc_moss_still"])
    h, w = t.shape[:2]
    crop, _ = matte.trim(t[: int(h * 0.42)])
    sq = max(crop.shape[:2])
    canvas = np.zeros((sq, sq, 4), np.uint8)
    canvas[: crop.shape[0], (sq - crop.shape[1]) // 2:(sq - crop.shape[1]) // 2 + crop.shape[1]] = crop
    out = resize_rgba(canvas, 56 * SHIP, 56 * SHIP)
    p = os.path.join(A, "processed", "portrait_moss.png"); save_png(out, p)
    atlas["stills"]["portrait_moss"] = {"src": "processed/portrait_moss.png", "w": out.shape[1], "h": out.shape[0], "scale": SHIP, "ax": 0, "ay": 0}
    manifest.append({"id": "portrait_moss", "kind": "still-derived", "purpose": "Dialogue portrait", "output": rel(p),
                     "source": "master/characters/CHR_002_ELDER_MOSS_SOURCE.png", "steps": "cutout > crop top 42% (head/shoulders) > pad to square > resize",
                     "size_px": f"{out.shape[1]}x{out.shape[0]}", "logical": "56x56", "status": "ok", "notes": ""})


# ----------------------------------------------------------------------------------------------- animations
# id, webm (relative to assets/animations), loop (start,end) found by tools/analyze, sample step, family ref
ANIMS = [
    # id, webm, (loop_start, loop_end_exclusive), frame step, family, key mode
    ("player_idle",      "characters/CHR_001_PLAYER/player_idle.webm",        (3, 105),  4, "player", "flood"),
    ("player_walk",      "characters/CHR_001_PLAYER/player_walk.webm",        (15, 148), 2, "player", "flood"),
    ("player_run",       "characters/CHR_001_PLAYER/player_run.webm",         (20, 62),  2, "player", "flood"),
    ("player_greeting",  "characters/CHR_001_PLAYER/player_greeting.webm",    (3, 106),  3, "player", "flood"),
    ("player_gathering", "characters/CHR_001_PLAYER/player_gathering.webm",   (3, 118),  3, "player", "flood"),
    ("moss_idle",        "characters/CHR_002_ELDER_MOSS/elder_moss_idle.webm", (12, 72),  3, "moss", "flood"),
    ("deer_idle",        "characters/CHR_003_FOREST_DEER/forest_deer_idle.webm", (9, 111), 4, "deer", "flood"),
    ("deer_walk",        "characters/CHR_003_FOREST_DEER/forest_deer_walk.webm", (41, 121), 2, "deer", "flood"),
    ("tree_sway",        "environment/ENV_001_OAK_TREE/oak_tree_sway.webm",    (3, 149),  4, "tree", "flood"),
    ("bush_sway",        "environment/ENV_002_BERRY_BUSH/berry_bush_animation.webm", (6, 134), 4, "bush", "flood"),
    ("campfire",         "vfx/VFX_003_CAMPFIRE_FLAME/campfire_flame.webm",     (31, 127), 2, "flame", "flood"),
    ("fireflies",        "vfx/VFX_001_FIREFLIES/fireflies_particles.webm",     (0, 30),   1, "fireflies", "lum"),
]
# logical height of the subject in the *reference* animation of each family
FAMILY_H = {"player": ("player_idle", 62), "moss": ("moss_idle", 66), "deer": ("deer_idle", 52),
            "tree": ("tree_sway", 122), "bush": ("bush_sway", 48), "flame": ("campfire", 44), "fireflies": (None, None)}
SRC_FPS = 30
ANIM_SCALE = {"player": 2, "moss": 2, "deer": 2, "tree": 1.5, "bush": 2, "flame": 2, "fireflies": 1}
FIREFLY_LOGICAL_W = 150  # logical width of the whole 720px firefly frame


def decode(path, tmp):
    os.makedirs(tmp, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, os.path.join(tmp, "%04d.png")], check=True)
    return sorted(glob.glob(os.path.join(tmp, "*.png")))


def key_frame(rgb, mode):
    if mode == "lum":  # additive particles on black: brightness -> alpha, colour un-premultiplied
        a = rgb.max(axis=2).astype(np.float32)
        a = np.clip((a - 6) / (255 - 6), 0, 1)
        col = np.where(a[..., None] > 0, np.clip(rgb.astype(np.float32) / np.maximum(a[..., None], 1e-3), 0, 255), 0)
        return np.dstack([col.astype(np.uint8), (a * 255).astype(np.uint8)])
    # tolerance deliberately low: dark sprite outlines must survive (video border is exact 0,0,0)
    rgba, _ = matte.cutout(rgb, tol_seed=14, tol_step=3, erode=1, enclosed_white=False)
    return rgba


def build_anims():
    ref_info = {}
    tmpbase = tempfile.mkdtemp(prefix="pwv_")
    frames_cache = {}
    try:
        # pass 1: decode + key all needed frames
        for aid, wp, (s, e), step, fam, mode in ANIMS:
            src = os.path.join(A, "animations", wp)
            fr = decode(src, os.path.join(tmpbase, aid))
            idx = list(range(s, min(e, len(fr)), step))
            keyed = [key_frame(np.array(Image.open(fr[i]).convert("RGB")), mode) for i in idx]
            frames_cache[aid] = (idx, keyed, len(fr))
            shutil.rmtree(os.path.join(tmpbase, aid))
        # reference scale per family from the idle/reference clip: median subject height
        for fam, (refid, th) in FAMILY_H.items():
            if refid is None:
                continue
            idx, keyed, _ = frames_cache[refid]
            hs, bs, cs = [], [], []
            for k in keyed:
                ys, xs = np.where(k[..., 3] > 0)
                hs.append(ys.max() - ys.min() + 1); bs.append(ys.max()); cs.append((xs.min() + xs.max()) / 2)
            ref_info[fam] = {"scale": th / float(np.median(hs)), "foot_y": float(np.median(bs)), "cx": float(np.median(cs))}
        # pass 2: union crop per clip, resize, pack
        for aid, wp, (s, e), step, fam, mode in ANIMS:
            idx, keyed, nsrc = frames_cache[aid]
            sh = ANIM_SCALE[fam]
            if fam == "fireflies":
                sc = FIREFLY_LOGICAL_W / 720.0
                x0 = y0 = 0; x1 = y1 = 720
                foot = (360, 360)
            else:
                sc = ref_info[fam]["scale"]
                ys_all = np.concatenate([np.where(k[..., 3] > 0)[0] for k in keyed]); xs_all = np.concatenate([np.where(k[..., 3] > 0)[1] for k in keyed])
                x0, x1, y0, y1 = int(xs_all.min()), int(xs_all.max()) + 1, int(ys_all.min()), int(ys_all.max()) + 1
                foot = (ref_info[fam]["cx"], ref_info[fam]["foot_y"])
            fw, fh = round((x1 - x0) * sc * sh), round((y1 - y0) * sc * sh)
            n = len(keyed)
            cols = max(1, min(n, 4096 // fw))
            rows = -(-n // cols)
            sheet = Image.new("RGBA", (cols * fw, rows * fh), (0, 0, 0, 0))
            for i, k in enumerate(keyed):
                c = resize_rgba(np.ascontiguousarray(k[y0:y1, x0:x1]), fw, fh)
                sheet.paste(Image.fromarray(c), ((i % cols) * fw, (i // cols) * fh))
            outp = os.path.join(A, "sheets", aid + ".webp")
            os.makedirs(os.path.dirname(outp), exist_ok=True)
            sheet.save(outp, "WEBP", lossless=True, quality=100, method=6)
            fps = SRC_FPS / step
            ax, ay = (foot[0] - x0) * sc * sh, (foot[1] - y0) * sc * sh
            if fam == "fireflies":
                ax, ay = fw / 2, fh / 2
            atlas["anims"][aid] = {"src": "sheets/%s.webp" % aid, "fw": fw, "fh": fh, "n": n, "cols": cols, "fps": round(fps, 3),
                                   "scale": sh, "ax": round(ax), "ay": round(ay), "mode": "loop",
                                   "blend": "add" if fam == "fireflies" else "normal", "fade": 4 if fam == "fireflies" else 0}
            manifest.append({"id": aid, "kind": "animation", "purpose": f"{fam} animation", "output": rel(outp), "source": "animations/" + wp,
                             "steps": f"ffmpeg decode 30fps > {'luminance-to-alpha (additive)' if mode == 'lum' else 'flood-fill key on exact-black bg (tol 14)'} > frames {s}..{e-1} step {step} (loop seam chosen by min frame difference) > union crop {x1-x0}x{y1-y0} > resize x{sc*sh:.4f} > grid sheet",
                             "size_px": f"{fw*cols}x{fh*rows} ({n} frames of {fw}x{fh})", "logical": f"{fw/sh:.1f}x{fh/sh:.1f} per frame @{fps:.1f}fps",
                             "status": "ok", "notes": "Source WebM is opaque yuv420p on pure black; alpha generated here, not recovered from the video. Real decoded frames only; no frame is duplicated or synthesised."})
            print(f"  {aid}: {n} frames {fw}x{fh} sheet {os.path.getsize(outp)//1024} KB")
    finally:
        shutil.rmtree(tmpbase, ignore_errors=True)


# ----------------------------------------------------------------------------------------------- not used / reference
NOT_WIRED = [
    ("VFX_001_PARTICLE_VARIATIONS_SHEET_SOURCE.png", "Reference sheet of particle variants with no defined frame order; not a spritesheet. Kept for P6 ambient particles."),
    ("animations/environment/ENV_002_BERRY_BUSH/berry_bush_with_fireflies.webm", "Composite of bush + fireflies on black; superseded by bush_sway + separate additive fireflies layer."),
]


def main():
    for row in STILLS:
        build_still(*row)
    build_derived()
    print("animations:")
    build_anims()
    import build_p05  # P5: front/back walk + chop/mine pre-impact clips (reads assets/master/characters/CHR_001_PLAYER_P05)
    build_p05.build(atlas, manifest)
    atlas["version"] = "P5"
    with open(os.path.join(A, "atlas.js"), "w") as f:
        f.write("/* generated by tools/build_assets.py - do not edit */\nwindow.PW_ATLAS=" + json.dumps(atlas, separators=(",", ":")) + ";\n")
    with open(os.path.join(A, "PROCESSED_MANIFEST.json"), "w") as f:
        json.dump({"generated_by": "tools/build_assets.py", "entries": manifest, "not_wired": [{"asset": a, "reason": r} for a, r in NOT_WIRED]}, f, indent=1)
    with open(os.path.join(A, "PROCESSED_MANIFEST.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["id", "kind", "purpose", "output", "source", "steps", "size_px", "logical", "status", "notes"])
        w.writeheader(); w.writerows(manifest)
    print("ok:", len(manifest), "entries")


if __name__ == "__main__":
    main()
