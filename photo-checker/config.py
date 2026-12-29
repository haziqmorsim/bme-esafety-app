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

QUALITY = {
    "blur": _env_float("PHOTO_QUALITY_BLUR", 0.45),  # 0 = sharp, 1 = blurred
    "blur_document": _env_float("PHOTO_QUALITY_BLUR_DOCUMENT", 0.32),  # checklists must stay readable
    "dark_median": _env_float("PHOTO_QUALITY_DARK_MEDIAN", 40),
    "dark_p90": _env_float("PHOTO_QUALITY_DARK_P90", 105),
    "white_share": _env_float("PHOTO_QUALITY_WHITE_SHARE", 0.45),
    "min_side": int(_env_float("PHOTO_QUALITY_MIN_SIDE", 480)),
}

PTW_TABLE = "hse_permits"
PTW_BUCKET = "hse_uploads"
PTW_RESULTS_TABLE = "hse_ptw_doc_checks"
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")
PTW_MODEL = os.environ.get("PTW_CHECK_MODEL") or "claude-sonnet-5-6"
PTW_MAX_PAGES = max(2, int(_env_float("PTW_CHECK_MAX_PAGES", 20)))  # pages read per PDF
PTW_MAX_FILE_MB = 12

UAUC_MODEL = os.environ.get("UAUC_ASSIST_MODEL") or "claude-sonnet-5-6"

PTW_RULES = {
    "maintenance_max_days": int(_env_float("PTW_MAINTENANCE_MAX_DAYS", 90)),
    "logbook_max_days": int(_env_float("PTW_LOGBOOK_MAX_DAYS", 30)),
    "lift_margin_percent": _env_float("PTW_LIFT_MARGIN_PERCENT", 25),
    "min_air_changes": _env_float("PTW_MIN_AIR_CHANGES", 10),
    "o2_min": 19.5,
    "o2_max": 23.5,
    "lel_entry": 10.0,
    "lel_hot_work": 1.0,
    "co_ppm": 25.0,
    "h2s_ppm": 10.0,
}

MODULES = {
    "tbm": {
        "label": "Toolbox Meeting",
        "table": "tbm_submissions",
        "bucket": "tbm_uploads",
        "date_col": "meeting_date",
        "photo_cols": ["tbm_photo_path", "attachment_paths"],
        "area_cols": ["area"],
        "flag_on": ["duplicate", "reused"],
    },
    "ppe": {
        "label": "Weekly PPE Checklist",
        "table": "ppe_submissions",
        "bucket": "ppe_uploads",
        "date_col": "activity_date",
        "photo_cols": ["ppe_photo_path", "attachment_paths"],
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