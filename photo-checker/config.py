import os

def _env_float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return default

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
CHECKER_SECRET = os.environ.get("PHOTO_CHECKER_SECRET", "")

RESULTS_TABLE = "hse_photo_checks"
MYT_OFFSET_HOURS = 8

LOOKBACK_DAYS = max(1, int(_env_float("PHOTO_CHECK_LOOKBACK_DAYS", 1)))
MATCH_SAME_SUBMITTER = os.environ.get("PHOTO_CHECK_SAME_SUBMITTER", "true").lower() != "false"
MAX_PHOTOS_PER_RECORD = 4
MAX_COMPARISONS = 24

THRESHOLDS = {
    "duplicate": _env_float("PHOTO_CHECK_DUPLICATE_THRESHOLD", 0.85),
    "background": _env_float("PHOTO_CHECK_BACKGROUND_THRESHOLD", 0.72),
    "clothing": _env_float("PHOTO_CHECK_CLOTHING_THRESHOLD", 0.78),
}

MODULES = {
    "tbm": {
        "label": "Toolbox Meeting",
        "table": "tbm_submissions",
        "bucket": "tbm_uploads",
        "date_col": "meeting_date",
        "photo_cols": ["tbm_photo_path"],
        "area_cols": ["area"],
        "flag_on": ["duplicate", "reused"],
    },
    "ppe": {
        "label": "Weekly PPE Checklist",
        "table": "ppe_submissions",
        "bucket": "ppe_uploads",
        "date_col": "activity_date",
        "photo_cols": ["ppe_photo_path"],
        "area_cols": ["area"],
        "flag_on": ["duplicate", "reused"],
    },
    "hk": {
        "label": "Housekeeping Inspection",
        "table": "hkp_submissions",
        "bucket": "hkp_uploads",
        "date_col": "activity_date",
        "photo_cols": ["photo_paths", "hkp_photo_path"],
        "area_cols": ["area", "location"],
        "flag_on": ["duplicate"],
    },
}