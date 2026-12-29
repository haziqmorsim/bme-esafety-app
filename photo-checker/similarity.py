from __future__ import annotations

import io
import json
import sys
import threading
from dataclasses import dataclass, field

import cv2
import numpy as np
from PIL import Image, ImageOps

cv2.setNumThreads(2)

WORK_SIDE = 800
MIN_SIDE = 400
BLOCK = 16

DEFAULT_THRESHOLDS = {
    "duplicate": 0.85,  # duplicate_score at/above this => "duplicate"
    "background": 0.72,  # background_score at/above this => same background
    "clothing": 0.78,  # clothing_score at/above this => same clothing
}

def load_image(data: bytes) -> np.ndarray:
    """Decode bytes (JPEG/PNG/WebP...) into a BGR array, EXIF-rotated, max 800px."""
    with Image.open(io.BytesIO(data)) as im:
        im.draft("RGB", (WORK_SIDE * 2, WORK_SIDE * 2))  # fast JPEG downscale
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((WORK_SIDE, WORK_SIDE), Image.LANCZOS)
        if max(im.size) < MIN_SIDE:  # tiny thumbnails: upscale so detectors still run
            f = MIN_SIDE / max(im.size)
            im = im.resize((max(1, round(im.width * f)), max(1, round(im.height * f))), Image.BICUBIC)
        arr = np.asarray(im)
    return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)

def watermark_rows(h: int, w: int) -> int:
    frac = min(0.22, 0.103 * w / max(h, 1) + 0.012)
    return int(round(h * frac))

@dataclass
class Prepared:
    color: np.ndarray
    gray: np.ndarray
    h: int
    w: int
    content_h: int
    torsos: list = field(default_factory=list)
    persons: list = field(default_factory=list)
    keypoints: list = field(default_factory=list)
    descriptors: np.ndarray | None = None

    @property
    def content(self) -> np.ndarray:
        return self.color[: self.content_h]

    @property
    def content_gray(self) -> np.ndarray:
        return self.gray[: self.content_h]

_FACE: cv2.CascadeClassifier | None = None
_FACE_ALT: cv2.CascadeClassifier | None = None
_HOG: cv2.HOGDescriptor | None = None
_ORB = None
_DETECT_LOCK = threading.Lock()

def _detectors():
    global _FACE, _FACE_ALT, _HOG, _ORB
    if _FACE is None:
        base = cv2.data.haarcascades
        _FACE = cv2.CascadeClassifier(base + "haarcascade_frontalface_default.xml")
        _FACE_ALT = cv2.CascadeClassifier(base + "haarcascade_profileface.xml")
        _HOG = cv2.HOGDescriptor()
        _HOG.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
        _ORB = cv2.ORB_create(nfeatures=2000, fastThreshold=12)
    return _FACE, _FACE_ALT, _HOG, _ORB

def _clip_box(x, y, w, h, max_w, max_h):
    x0, y0 = max(0, int(round(x))), max(0, int(round(y)))
    x1, y1 = min(max_w, int(round(x + w))), min(max_h, int(round(y + h)))
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None
    return (x0, y0, x1 - x0, y1 - y0)

def _iou(a, b) -> float:
    ax1, ay1, ax2, ay2 = a[0], a[1], a[0] + a[2], a[1] + a[3]
    bx1, by1, bx2, by2 = b[0], b[1], b[0] + b[2], b[1] + b[3]
    iw = max(0, min(ax2, bx2) - max(ax1, bx1))
    ih = max(0, min(ay2, by2) - max(ay1, by1))
    inter = iw * ih
    union = a[2] * a[3] + b[2] * b[3] - inter
    return inter / union if union else 0.0

def _nms(boxes: list, limit: int = 12) -> list:
    kept = []
    for box in sorted(boxes, key=lambda b: b[2] * b[3], reverse=True):
        if all(_iou(box, k) < 0.3 for k in kept):
            kept.append(box)
        if len(kept) >= limit:
            break
    return kept

def detect_people(color: np.ndarray, gray: np.ndarray, content_h: int):
    face, profile, hog, _ = _detectors()
    h, w = gray.shape
    area = gray[:content_h]
    torsos, persons = [], []

    min_face = max(16, int(min(h, w) * 0.03))
    found = []
    for cascade in (face, profile):
        rects = cascade.detectMultiScale(area, scaleFactor=1.1, minNeighbors=6, minSize=(min_face, min_face))
        found.extend(tuple(int(v) for v in r) for r in rects)
    faces = _nms(found, 20)
    for fx, fy, fw, fh in faces:
        t = _clip_box(fx + fw / 2 - fw * 1.1, fy + fh * 1.3, fw * 2.2, fh * 2.0, w, content_h)
        if t:
            torsos.append(t)
        p = _clip_box(fx + fw / 2 - fw * 1.4, fy - fh * 0.7, fw * 2.8, content_h, w, content_h)
        if p:
            persons.append(p)

    scale = min(1.0, 640 / w)
    small = cv2.resize(color[:content_h], None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale < 1 else color[:content_h]
    rects, weights = [], []
    if small.shape[0] >= 160 and small.shape[1] >= 96:
        try:
            rects, weights = hog.detectMultiScale(small, winStride=(8, 8), padding=(8, 8), scale=1.06)
        except cv2.error:
            rects, weights = [], []
    for (x, y, pw, ph), wt in zip(rects, np.ravel(weights) if len(weights) else []):
        if wt < 0.6:
            continue
        x, y, pw, ph = (v / scale for v in (x, y, pw, ph))
        if any(x <= fx + fw / 2 <= x + pw and y <= fy + fh / 2 <= y + ph * 0.5 for fx, fy, fw, fh in faces):
            continue
        p = _clip_box(x, y, pw, ph, w, content_h)
        if p:
            persons.append(p)
        t = _clip_box(x + pw * 0.25, y + ph * 0.22, pw * 0.5, ph * 0.28, w, content_h)
        if t:
            torsos.append(t)

    return _nms(torsos), _nms(persons, 30)

def prepare(data: bytes) -> Prepared:
    color = load_image(data)
    h, w = color.shape[:2]
    gray = cv2.equalizeHist(cv2.cvtColor(color, cv2.COLOR_BGR2GRAY))
    content_h = h - watermark_rows(h, w)
    with _DETECT_LOCK:
        torsos, persons = detect_people(color, gray, content_h)
        _, _, _, orb = _detectors()
        kps, desc = orb.detectAndCompute(gray[:content_h], None)
    return Prepared(color, gray, h, w, content_h, torsos, persons, list(kps or []), desc)

def _clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return float(max(lo, min(hi, v)))

def _ramp(v: float, lo: float, hi: float) -> float:
    return _clamp((v - lo) / (hi - lo))

def _zncc(a: np.ndarray, b: np.ndarray, mask: np.ndarray | None = None) -> float | None:
    a = a.astype(np.float32)
    b = b.astype(np.float32)
    if mask is not None:
        a, b = a[mask], b[mask]
    if a.size < 50:
        return None
    a = a - a.mean()
    b = b - b.mean()
    den = float(np.sqrt((a * a).sum() * (b * b).sum()))
    if den < 1e-6:
        return None
    return float((a * b).sum() / den)

def _hist_sim(h1: np.ndarray, h2: np.ndarray) -> float:
    if h1 is None or h2 is None or h1.sum() <= 0 or h2.sum() <= 0:
        return 0.0
    return 1.0 - float(cv2.compareHist(h1, h2, cv2.HISTCMP_BHATTACHARYYA))

def _person_mask(p: Prepared, grow: float = 0.08) -> np.ndarray:
    mask = np.ones((p.content_h, p.w), dtype=bool)
    for x, y, w, h in p.persons:
        gx, gy = int(w * grow), int(h * grow)
        mask[max(0, y - gy): y + h + gy, max(0, x - gx): x + w + gx] = False
    return mask

def _dhash(gray: np.ndarray) -> np.ndarray:
    small = cv2.resize(gray, (9, 8), interpolation=cv2.INTER_AREA).astype(np.int16)
    return (small[:, 1:] > small[:, :-1]).flatten()

def _phash(gray: np.ndarray) -> np.ndarray:
    small = cv2.resize(gray, (32, 32), interpolation=cv2.INTER_AREA).astype(np.float32)
    low = cv2.dct(small)[:8, :8].flatten()
    return low > np.median(low[1:])

def hash_similarity(a: Prepared, b: Prepared) -> float:
    ga, gb = a.content_gray, b.content_gray
    d = 1 - np.count_nonzero(_dhash(ga) != _dhash(gb)) / 64
    p = 1 - np.count_nonzero(_phash(ga) != _phash(gb)) / 64
    return float((d + p) / 2)

@dataclass
class Alignment:
    H: np.ndarray | None = None
    good: int = 0
    inliers: int = 0

    @property
    def ok(self) -> bool:
        return self.H is not None and self.inliers >= 20 and self.inliers / max(self.good, 1) >= 0.3

def align(a: Prepared, b: Prepared) -> Alignment:
    if a.descriptors is None or b.descriptors is None or len(a.keypoints) < 10 or len(b.keypoints) < 10:
        return Alignment()
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING)
    pairs = matcher.knnMatch(b.descriptors, a.descriptors, k=2)
    good = [m for m, *rest in pairs if rest and m.distance < 0.75 * rest[0].distance]
    if len(good) < 12:
        return Alignment(good=len(good))
    src = np.float32([b.keypoints[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
    dst = np.float32([a.keypoints[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
    H, mask = cv2.findHomography(src, dst, cv2.RANSAC, 4.0)
    if H is None:
        return Alignment(good=len(good))
    det = float(np.linalg.det(H[:2, :2]))
    if det <= 0 or not (0.05 < det < 20) or abs(H[2, 0]) > 0.002 or abs(H[2, 1]) > 0.002:
        return Alignment(good=len(good))
    return Alignment(H=H, good=len(good), inliers=int(mask.sum()))

def _warp(b: Prepared, al: Alignment, a: Prepared):
    size = (a.w, a.content_h)
    gray = cv2.warpPerspective(b.content_gray, al.H, size, flags=cv2.INTER_LINEAR)
    valid = cv2.warpPerspective(np.full(b.content_gray.shape, 255, np.uint8), al.H, size, flags=cv2.INTER_NEAREST) > 0
    bg_b = cv2.warpPerspective(_person_mask(b).astype(np.uint8) * 255, al.H, size, flags=cv2.INTER_NEAREST) > 0
    return gray, valid, bg_b

def block_agreement(ga: np.ndarray, gb: np.ndarray, region: np.ndarray) -> tuple[float | None, int]:
    ga = cv2.GaussianBlur(ga, (5, 5), 0).astype(np.float32)
    gb = cv2.GaussianBlur(gb, (5, 5), 0).astype(np.float32)
    hits = total = 0
    h, w = ga.shape
    for y in range(0, h - BLOCK + 1, BLOCK):
        for x in range(0, w - BLOCK + 1, BLOCK):
            if region[y: y + BLOCK, x: x + BLOCK].mean() < 0.9:
                continue
            pa = ga[y: y + BLOCK, x: x + BLOCK]
            if pa.std() < 6:  # flat sky / wall: says nothing
                continue
            total += 1
            z = _zncc(pa, gb[y: y + BLOCK, x: x + BLOCK])
            if z is not None and z >= 0.85:
                hits += 1
    return (hits / total if total >= 12 else None), total

GRID = 6

def _grid_features(p: Prepared, size=(320, 240)):
    img = cv2.resize(p.content, size, interpolation=cv2.INTER_AREA)
    mask = cv2.resize(_person_mask(p).astype(np.uint8), size, interpolation=cv2.INTER_NEAREST)
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    mag, ang = cv2.cartToPolar(gx, gy, angleInDegrees=True)
    ang = np.mod(ang, 180)
    cw, ch = size[0] // GRID, size[1] // GRID
    cells = []
    for gy_ in range(GRID):
        for gx_ in range(GRID):
            sl = (slice(gy_ * ch, (gy_ + 1) * ch), slice(gx_ * cw, (gx_ + 1) * cw))
            m = mask[sl]
            if m.mean() < 0.25:
                cells.append(None)
                continue
            col = cv2.calcHist([hsv[sl]], [0, 1], m, [12, 4], [0, 180, 0, 256])
            cv2.normalize(col, col, 1, 0, cv2.NORM_L1)
            sel = m.astype(bool)
            edge, _ = np.histogram(ang[sl][sel], bins=9, range=(0, 180), weights=mag[sl][sel])
            edge = edge.astype(np.float32)
            strength = float(mag[sl][sel].mean()) if sel.any() else 0.0
            edge = edge / edge.sum() if edge.sum() > 0 else None
            cells.append((col, edge, strength))
    layout = cv2.resize(gray, (32, 24), interpolation=cv2.INTER_AREA)
    lay_mask = cv2.resize(mask, (32, 24), interpolation=cv2.INTER_NEAREST).astype(bool)
    return cells, layout, lay_mask

def background_similarity(a: Prepared, b: Prepared, al: Alignment, warped=None) -> dict:
    ca, la, ma = _grid_features(a)
    cb, lb, mb = _grid_features(b)
    color_s, edge_s = [], []
    for x, y in zip(ca, cb):
        if x is None or y is None:
            continue
        color_s.append(_hist_sim(x[0], y[0]))
        if x[1] is not None and y[1] is not None and min(x[2], y[2]) > 8:
            edge_s.append(float(np.minimum(x[1], y[1]).sum()))
    if len(color_s) < 5:
        return {"score": None, "cells": len(color_s)}
    color = float(np.mean(color_s))
    edge = float(np.mean(edge_s)) if edge_s else color
    layout = _zncc(la, lb, ma & mb) or 0.0
    grid = 0.35 * _ramp(color, 0.45, 0.9) + 0.35 * _ramp(edge, 0.65, 0.95) + 0.30 * _ramp(layout, 0.1, 0.85)

    aligned = None
    if al.ok and warped is not None:
        gb, valid, bg_b = warped
        region = valid & _person_mask(a) & bg_b
        if region.mean() > 0.08:
            frac, _ = block_agreement(a.content_gray, gb, region)
            z = _zncc(cv2.GaussianBlur(a.content_gray, (7, 7), 0), cv2.GaussianBlur(gb, (7, 7), 0), region)
            if z is not None:
                aligned = 0.5 * _ramp(z, 0.3, 0.85) + 0.5 * _ramp(frac or 0.0, 0.15, 0.6)
    score = max(grid, aligned or 0.0)
    return {
        "score": round(score, 4),
        "grid": round(grid, 4),
        "aligned": None if aligned is None else round(aligned, 4),
        "color": round(color, 4),
        "edges": round(edge, 4),
        "layout": round(layout, 4),
        "cells": len(color_s),
    }

def _torso_signature(p: Prepared, box):
    x, y, w, h = box
    mx, my = int(w * 0.12), int(h * 0.1)
    crop = p.color[y + my: y + h - my, x + mx: x + w - mx]
    if crop.size == 0 or crop.shape[0] < 4 or crop.shape[1] < 4:
        return None
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    hist = cv2.calcHist([hsv], [0, 1, 2], None, [16, 4, 4], [0, 180, 0, 256, 0, 256])
    cv2.normalize(hist, hist, 1, 0, cv2.NORM_L1)
    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(np.float32)
    lab[:, 0] *= 100 / 255
    lab[:, 1:] -= 128
    return hist, np.median(lab, axis=0)

def _torso_sim(s1, s2) -> float:
    hist = _hist_sim(s1[0], s2[0])
    d = s1[1] - s2[1]
    de = float(np.sqrt((0.5 * d[0]) ** 2 + d[1] ** 2 + d[2] ** 2))
    lab = float(np.exp(-de / 18))
    return 0.5 * _ramp(hist, 0.35, 0.85) + 0.5 * lab

def clothing_similarity(a: Prepared, b: Prepared) -> dict:
    sa = [(i, _torso_signature(a, t)) for i, t in enumerate(a.torsos)]
    sb = [(j, _torso_signature(b, t)) for j, t in enumerate(b.torsos)]
    sa = [(i, s) for i, s in sa if s is not None]
    sb = [(j, s) for j, s in sb if s is not None]
    if not sa or not sb:
        return {"score": None, "people_a": len(a.torsos), "people_b": len(b.torsos), "matches": []}
    pairs = sorted(((_torso_sim(x, y), i, j) for i, x in sa for j, y in sb), reverse=True)
    used_a, used_b, matches = set(), set(), []
    for sim, i, j in pairs:  # greedy one-to-one matching, best first
        if i in used_a or j in used_b:
            continue
        used_a.add(i)
        used_b.add(j)
        matches.append({"a": i, "b": j, "similarity": round(sim, 4)})
    keep = max(1, round(len(matches) * 0.67))
    score = float(np.mean([m["similarity"] for m in matches[:keep]]))
    coverage = len(matches) / max(len(sa), len(sb))
    score *= 0.85 + 0.15 * coverage
    return {"score": round(score, 4), "people_a": len(sa), "people_b": len(sb), "matches": matches}

def _norm_boxes(p: Prepared, boxes) -> list:
    return [[round(x / p.w, 4), round(y / p.h, 4), round(w / p.w, 4), round(h / p.h, 4)] for x, y, w, h in boxes]

def compare_prepared(a: Prepared, b: Prepared, thresholds: dict | None = None) -> dict:
    t = {**DEFAULT_THRESHOLDS, **(thresholds or {})}

    hsim = hash_similarity(a, b)
    al = align(a, b)
    warped = _warp(b, al, a) if al.ok else None

    aligned_dup = 0.0
    block_frac = None
    if warped is not None:
        gb, valid, _ = warped
        people = np.zeros((a.content_h, a.w), dtype=bool)
        for x, y, w, h in a.persons:
            people[y: y + h, x: x + w] = True
        people &= valid
        block_frac = None
        if people.mean() > 0.05:
            block_frac, _ = block_agreement(a.content_gray, gb, people)
            lo, hi = 0.55, 0.85
        if block_frac is None:
            block_frac, _ = block_agreement(a.content_gray, gb, valid)
            lo, hi = 0.75, 0.95
        if block_frac is not None and valid.mean() > 0.4:
            aligned_dup = _ramp(block_frac, lo, hi)
    duplicate = max(_ramp(hsim, 0.84, 0.96), aligned_dup)

    bg = background_similarity(a, b, al, warped)
    cl = clothing_similarity(a, b)
    bg_s, cl_s = bg["score"], cl["score"]

    if duplicate >= t["duplicate"]:
        verdict, score = "duplicate", duplicate
    else:
        parts = [(0.15, duplicate)]
        if bg_s is not None:
            parts.append((0.45, bg_s))
        if cl_s is not None:
            parts.append((0.40, cl_s))
        wsum = sum(w for w, _ in parts)
        score = sum(w * v for w, v in parts) / wsum
        same_bg = bg_s is not None and bg_s >= t["background"]
        same_cl = cl_s is not None and cl_s >= t["clothing"]
        if same_bg and same_cl:
            verdict = "reused"
        elif same_bg:
            verdict = "similar_background"
        elif same_cl:
            verdict = "similar_clothing"
        else:
            verdict = "different"

    reasons = []
    if verdict == "duplicate":
        how = "feature alignment" if aligned_dup >= hsim else "image fingerprint"
        reasons.append(f"Looks like the same photo uploaded again ({round(duplicate * 100)}% match by {how}).")
    if bg_s is not None and bg_s >= t["background"]:
        reasons.append(f"Background looks the same ({round(bg_s * 100)}%).")
    if cl_s is not None and cl_s >= t["clothing"]:
        n = sum(1 for m in cl["matches"] if m["similarity"] >= t["clothing"])
        reasons.append(f"Clothing colours match for {n} {'person' if n == 1 else 'people'} ({round(cl_s * 100)}%).")
    if cl_s is None:
        reasons.append("No people could be detected in one of the photos, so clothing was not compared.")

    return {
        "verdict": verdict,
        "score": round(float(score) * 100, 1),
        "duplicate_score": round(duplicate * 100, 1),
        "background_score": None if bg_s is None else round(bg_s * 100, 1),
        "clothing_score": None if cl_s is None else round(cl_s * 100, 1),
        "reasons": reasons,
        "details": {
            "hash_similarity": round(hsim, 4),
            "feature_matches": al.good,
            "feature_inliers": al.inliers,
            "aligned_block_agreement": None if block_frac is None else round(block_frac, 4),
            "background": bg,
            "people_a": _norm_boxes(a, a.torsos),
            "people_b": _norm_boxes(b, b.torsos),
            "clothing_matches": cl["matches"],
            "thresholds": t,
        },
    }

def compare_bytes(a: bytes, b: bytes, thresholds: dict | None = None) -> dict:
    return compare_prepared(prepare(a), prepare(b), thresholds)

if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("usage: python similarity.py today.jpg yesterday.jpg")
        sys.exit(1)
    with open(sys.argv[1], "rb") as fa, open(sys.argv[2], "rb") as fb:
        print(json.dumps(compare_bytes(fa.read(), fb.read()), indent=2))