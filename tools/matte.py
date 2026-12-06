"""Background removal helpers for the Pixel World asset pipeline.

All functions work on the *copy* of a source image; files under assets/master are never modified.
A subject is only separated when the background is a flat/gradient colour reachable from the image border
(flood fill). Nothing is recoloured: RGB values of kept pixels are untouched, only alpha is generated.
"""
import numpy as np
import cv2
from scipy import ndimage as ndi


def border_seeds(h, w, step=8):
    pts = []
    for x in range(0, w, step):
        pts += [(x, 0), (x, h - 1)]
    for y in range(0, h, step):
        pts += [(0, y), (w - 1, y)]
    return pts


def flood_background(rgb, tol_seed=40, tol_step=5):
    """Return boolean mask of background pixels.
    Floating-range flood fill from the whole border: a pixel joins the background if it is within
    `tol_step` of the neighbour it was reached from AND within `tol_seed` of the median border colour.
    Handles flat white and soft grey gradients; stops at the subject's outline."""
    h, w, _ = rgb.shape
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    med = np.median(border, axis=0)
    close = (np.abs(rgb.astype(np.int16) - med).max(axis=2) <= tol_seed)
    bg = np.zeros((h, w), bool)
    img = np.ascontiguousarray(rgb)
    mask = np.zeros((h + 2, w + 2), np.uint8)
    # forbid pixels that are not close to the median border colour
    mask[1:-1, 1:-1] = (~close).astype(np.uint8)
    flags = 4 | cv2.FLOODFILL_MASK_ONLY | (255 << 8)
    for (x, y) in border_seeds(h, w):
        if mask[y + 1, x + 1]:
            continue
        cv2.floodFill(img.copy(), mask, (x, y), 0, (tol_step,) * 3, (tol_step,) * 3, flags)
    bg = mask[1:-1, 1:-1] == 255
    return bg


def remove_enclosed_white(rgb, alpha, min_ch=247, min_area=40):
    """Drop enclosed near-pure-white pockets (gaps between leaves, legs, arms) that flood fill could not reach."""
    white = (rgb.min(axis=2) >= min_ch) & (alpha > 0)
    lab, n = ndi.label(white)
    if n == 0:
        return alpha
    sizes = ndi.sum(white, lab, range(1, n + 1))
    for i, s in enumerate(sizes, 1):
        if s >= min_area:
            alpha[lab == i] = 0
    return alpha


def drop_small_islands(alpha, max_area, region=None):
    """Remove tiny disconnected specks. `region` = (x0,y0,x1,y1) fractions to limit removal (e.g. a corner watermark)."""
    h, w = alpha.shape
    lab, n = ndi.label(alpha > 0)
    if n == 0:
        return alpha
    sizes = ndi.sum(alpha > 0, lab, range(1, n + 1))
    coms = ndi.center_of_mass(alpha > 0, lab, range(1, n + 1))
    for i, (s, (cy, cx)) in enumerate(zip(sizes, coms), 1):
        if s > max_area:
            continue
        if region is not None:
            x0, y0, x1, y1 = region
            if not (x0 * w <= cx <= x1 * w and y0 * h <= cy <= y1 * h):
                continue
        alpha[lab == i] = 0
    return alpha


def erode_edge(alpha, px=1):
    if px <= 0:
        return alpha
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * px + 1, 2 * px + 1))
    return cv2.erode(alpha, k)


def cutout(rgb, *, tol_seed=40, tol_step=5, erode=1, enclosed_white=True, enclosed_min_area=40,
           watermark=False, keep_largest_only=False):
    """rgb: HxWx3 uint8 -> HxWx4 uint8 with alpha. Returns (rgba, report)."""
    bg = flood_background(rgb, tol_seed, tol_step)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    # close pinholes inside the subject, then clean fringe
    alpha = remove_enclosed_white(rgb, alpha, min_area=enclosed_min_area) if enclosed_white else alpha
    if watermark:  # bottom-right 4-point sparkle stamp present on some generated images
        alpha = drop_small_islands(alpha, max_area=6000, region=(0.78, 0.80, 1.0, 1.0))
    alpha = drop_small_islands(alpha, max_area=12)  # stray specks
    if keep_largest_only:
        lab, n = ndi.label(alpha > 0)
        if n > 1:
            sizes = ndi.sum(alpha > 0, lab, range(1, n + 1))
            alpha[lab != (1 + int(np.argmax(sizes)))] = 0
    alpha = erode_edge(alpha, erode)
    rgba = np.dstack([rgb, alpha])
    rep = {"opaque_ratio": float((alpha > 0).mean()), "bg_ratio": float(bg.mean())}
    return rgba, rep


def trim(rgba, pad=0):
    a = rgba[..., 3]
    ys, xs = np.where(a > 0)
    if len(xs) == 0:
        return rgba, (0, 0, rgba.shape[1], rgba.shape[0])
    x0, x1, y0, y1 = max(xs.min() - pad, 0), min(xs.max() + 1 + pad, a.shape[1]), max(ys.min() - pad, 0), min(ys.max() + 1 + pad, a.shape[0])
    return rgba[y0:y1, x0:x1], (int(x0), int(y0), int(x1), int(y1))
