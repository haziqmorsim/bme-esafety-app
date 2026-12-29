from __future__ import annotations

import io

import cv2
import numpy as np
from PIL import Image

import config
from similarity import Prepared, prepare

PROFILES = {
    "tbm": {"bright": True, "people": True},
    "hk": {"bright": True, "people": False},
    "ppe": {"bright": False, "people": False, "blur": "blur_document"},
}

FLAG_ISSUES = {"blurry", "dark", "bright", "small"}

def blur_score(gray: np.ndarray) -> float:
    img = gray.astype(np.float32)
    size = 11
    worst = 0.0
    for axis in (0, 1):
        ksize = (1, size) if axis == 0 else (size, 1)
        again = cv2.blur(img, ksize)
        before = np.abs(np.diff(img, axis=axis))
        after = np.abs(np.diff(again, axis=axis))
        total = float(before.sum())
        if total < 1e-3:
            return 1.0
        lost = float(np.maximum(0, before - after).sum())
        worst = max(worst, (total - lost) / total)
    return worst

def _sharpest_part(gray: np.ndarray) -> float | None:
    h, w = gray.shape
    rows, cols = 4, 4
    th, tw = h // rows, w // cols
    scores = []
    for y in range(rows):
        for x in range(cols):
            tile = gray[y * th: (y + 1) * th, x * tw: (x + 1) * tw]
            if tile.std() < 8:
                continue
            scores.append(blur_score(tile))
    if len(scores) < 2:
        return None
    scores.sort()
    return float(np.mean(scores[: max(1, len(scores) // 4)]))

def assess(p: Prepared, module: str, size: tuple[int, int] | None = None) -> dict:
    profile = PROFILES[module]
    limits = config.QUALITY
    gray = cv2.cvtColor(p.content, cv2.COLOR_BGR2GRAY)
    blur = _sharpest_part(gray)
    p50, p90 = (float(v) for v in np.percentile(gray, [50, 90]))
    white = float((gray >= 250).mean())

    issues = []
    dark = p50 < limits["dark_median"] and p90 < limits["dark_p90"]
    if dark:
        issues.append("dark")
    if blur is None:
        if not dark:
            issues.append("blurry")
    elif blur >= limits[profile.get("blur", "blur")]:
        issues.append("blurry")
    if profile["bright"] and white > limits["white_share"]:
        issues.append("bright")
    if size and min(size) < limits["min_side"]:
        issues.append("small")
    if profile["people"] and not p.persons:
        issues.append("no_people")

    return {
        "issues": issues,
        "flagged": any(i in FLAG_ISSUES for i in issues),
        "blur": None if blur is None else round(blur, 3),
        "brightness": round(p50),
        "white_share": round(white, 3),
        "people": len(p.persons),
        "size": list(size) if size else None,
    }

def image_size(data: bytes) -> tuple[int, int]:
    with Image.open(io.BytesIO(data)) as im:
        return im.size

def assess_bytes(data: bytes, module: str) -> dict:
    size = image_size(data)
    return assess(prepare(data), module, size)