from __future__ import annotations

import logging
from collections import OrderedDict
from datetime import date, datetime, timedelta, timezone

import config
from quality import assess, image_size
from similarity import Prepared, compare_prepared, prepare
from supabase_io import Supabase, normalise

log = logging.getLogger("photo-checker")

VERDICT_RANK = {"duplicate": 4, "reused": 3, "similar_background": 2, "similar_clothing": 1, "different": 0}

def _same_place(a: dict, b: dict) -> bool:
    if a["site"] != b["site"]:
        return False
    return not a["area"] or not b["area"] or a["area"] == b["area"]

def _is_candidate(rec: dict, other: dict) -> bool:
    if other["id"] == rec["id"] or not other["photos"]:
        return False
    if _same_place(rec, other):
        return True
    return config.MATCH_SAME_SUBMITTER and bool(rec["created_by"]) and other["created_by"] == rec["created_by"]

class PhotoCache:

    def __init__(self, db: Supabase, bucket: str, size: int = 60):
        self.db, self.bucket, self.size, self.items = db, bucket, size, OrderedDict()
        self.sizes: dict[str, tuple[int, int]] = {}

    def get(self, path: str) -> Prepared | None:
        if path in self.items:
            self.items.move_to_end(path)
            return self.items[path]
        try:
            data = self.db.download(self.bucket, path)
            item = prepare(data)
            self.sizes[path] = image_size(data)
        except Exception as exc:
            log.warning("Skipping photo %s: %s", path, exc)
            item = None
        self.items[path] = item
        if len(self.items) > self.size:
            self.items.popitem(last=False)
        return item

def check_quality(cache: PhotoCache, module: str, photos: list[str]) -> dict:
    results = []
    for path in photos:
        item = cache.get(path)
        if item is not None:
            results.append({"path": path, **assess(item, module, cache.sizes.get(path))})
    issues = [i for i in ("blurry", "dark", "bright", "small") if any(i in r["issues"] for r in results)]
    return {"quality_flagged": bool(issues), "quality_issues": issues, "quality": results}

def check_record(db: Supabase, module: str, record_id: str, cache: PhotoCache | None = None) -> dict:
    cfg = config.MODULES[module]
    raw = db.get_record(module, record_id)
    if not raw:
        return {"outcome": "not_found", "module": module, "record_id": record_id}
    rec = normalise(module, raw)
    base = {
        "module": module,
        "record_id": rec["id"],
        "record_date": rec["date"] or None,
        "site": rec["site"],
        "area": rec["area"] or None,
        "created_by": rec["created_by"],
        "created_by_name": rec["created_by_name"],
        "photo_bucket": cfg["bucket"],
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }
    if not rec["photos"]:
        return {"outcome": "skipped", "reason": "no photos", **base}
    if not rec["date"]:
        return {"outcome": "skipped", "reason": "no date", **base}

    day = date.fromisoformat(rec["date"][:10])
    start = day - timedelta(days=config.LOOKBACK_DAYS)
    previous = [normalise(module, r) for r in db.records_between(module, start, day - timedelta(days=1))]
    candidates = [p for p in previous if _is_candidate(rec, p)]
    candidates.sort(key=lambda p: p["date"], reverse=True)
    candidates.sort(key=lambda p: not _same_place(rec, p))

    cache = cache or PhotoCache(db, cfg["bucket"])
    base.update(check_quality(cache, module, rec["photos"]))
    best, compared = None, 0
    for other in candidates:
        for path_a in rec["photos"]:
            a = cache.get(path_a)
            if a is None:
                continue
            for path_b in other["photos"]:
                if compared >= config.MAX_COMPARISONS:
                    break
                b = cache.get(path_b)
                if b is None:
                    continue
                compared += 1
                result = compare_prepared(a, b, config.THRESHOLDS)
                result["flagged"] = result["verdict"] in cfg["flag_on"]
                key = (result["flagged"], VERDICT_RANK.get(result["verdict"], 0), result["score"])
                if best is None or key > best[0]:
                    best = (key, result, other, path_a, path_b)

    if best is None:
        row = {
            **base,
            "photo_path": rec["photos"][0],
            "compared_record_id": None,
            "compared_date": None,
            "compared_by_name": None,
            "compared_photo_path": None,
            "verdict": "no_previous",
            "score": None,
            "duplicate_score": None,
            "background_score": None,
            "clothing_score": None,
            "reasons": [],
            "details": {"candidates": len(candidates), "lookback_days": config.LOOKBACK_DAYS},
            "flagged": False,
        }
    else:
        _, result, other, path_a, path_b = best
        row = {
            **base,
            "photo_path": path_a,
            "compared_record_id": other["id"],
            "compared_date": other["date"] or None,
            "compared_by_name": other["created_by_name"],
            "compared_photo_path": path_b,
            "verdict": result["verdict"],
            "score": result["score"],
            "duplicate_score": result["duplicate_score"],
            "background_score": result["background_score"],
            "clothing_score": result["clothing_score"],
            "reasons": result["reasons"],
            "details": {
                **result["details"],
                "compared_site": other["site"],
                "compared_area": other["area"],
                "comparisons": compared,
                "candidates": len(candidates),
            },
            "flagged": result["flagged"],
        }
    saved = db.save_check(row)
    log.info("%s %s -> %s (%s)", module, record_id, row["verdict"], row["score"])
    return {**saved, "outcome": "checked"}

def scan(db: Supabase, modules: list[str], day: date) -> dict:
    summary = {}
    for module in modules:
        cache = PhotoCache(db, config.MODULES[module]["bucket"])
        rows = db.records_between(module, day, day)
        flagged = poor = errors = 0
        for raw in rows:
            try:
                res = check_record(db, module, str(raw["id"]), cache)
                flagged += bool(res.get("flagged"))
                poor += bool(res.get("quality_flagged"))
            except Exception as exc:
                errors += 1
                log.exception("Check failed for %s %s: %s", module, raw.get("id"), exc)
        summary[module] = {"records": len(rows), "flagged": flagged, "poor_quality": poor, "errors": errors}
    return {"date": day.isoformat(), "modules": summary}