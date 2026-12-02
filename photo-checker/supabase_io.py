from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from urllib.parse import quote

import httpx

import config

MYT = timezone(timedelta(hours=config.MYT_OFFSET_HOURS))

def myt_date(ts: str | None) -> str:
    if not ts:
        return ""
    dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
    return dt.astimezone(MYT).date().isoformat()

def myt_day_start_utc(d: date) -> str:
    return datetime.combine(d, time.min, MYT).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

class Supabase:
    def __init__(self, url: str = config.SUPABASE_URL, key: str = config.SUPABASE_SERVICE_ROLE_KEY):
        if not url or not key:
            raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.")
        self.url = url
        self.http = httpx.Client(
            base_url=url,
            headers={"apikey": key, "Authorization": f"Bearer {key}"},
            timeout=httpx.Timeout(30.0, connect=10.0),
        )
        self.public = httpx.Client(timeout=30.0, follow_redirects=True)

    def _select(self, table: str, params: dict) -> list[dict]:
        res = self.http.get(f"/rest/v1/{table}", params=params)
        if res.status_code >= 400:
            raise RuntimeError(f"Supabase select {table} failed ({res.status_code}): {res.text[:300]}")
        return res.json()

    @staticmethod
    def _columns(cfg: dict) -> str:
        cols = {"id", "created_at", "created_by", "created_by_name", "site", "project_name", cfg["date_col"]}
        cols.update(cfg["photo_cols"])
        cols.update(cfg["area_cols"])
        return ",".join(sorted(cols))

    def get_record(self, module: str, record_id: str) -> dict | None:
        cfg = config.MODULES[module]
        rows = self._select(cfg["table"], {"select": self._columns(cfg), "id": f"eq.{record_id}", "limit": 1})
        return rows[0] if rows else None

    def records_between(self, module: str, start: date, end: date) -> list[dict]:
        cfg = config.MODULES[module]
        dc = cfg["date_col"]
        s_utc = myt_day_start_utc(start)
        e_utc = myt_day_start_utc(end + timedelta(days=1))
        rows, offset = [], 0
        while True:
            page = self._select(
                cfg["table"],
                {
                    "select": self._columns(cfg),
                    # timestamps contain ':' so they are double-quoted for PostgREST
                    "or": f'(and({dc}.gte.{start},{dc}.lte.{end}),and({dc}.is.null,created_at.gte."{s_utc}",created_at.lt."{e_utc}"))',
                    "order": "created_at.desc",
                    "offset": offset,
                    "limit": 1000,
                },
            )
            rows.extend(page)
            if len(page) < 1000:
                return rows
            offset += 1000

    def save_check(self, row: dict) -> dict:
        res = self.http.post(
            f"/rest/v1/{config.RESULTS_TABLE}",
            params={"on_conflict": "module,record_id"},
            json=row,
            headers={"Prefer": "resolution=merge-duplicates,return=representation"},
        )
        if res.status_code >= 400:
            raise RuntimeError(f"Saving the check failed ({res.status_code}): {res.text[:300]}")
        data = res.json()
        return data[0] if isinstance(data, list) and data else row

    def download(self, bucket: str, path: str) -> bytes:
        path = str(path)
        if path.startswith("//"):
            path = "https:" + path
        if path.lower().startswith(("http://", "https://")):  # legacy Bubble CDN links
            res = self.public.get(path)
        else:
            res = self.http.get(f"/storage/v1/object/{quote(bucket)}/{quote(path.lstrip('/'))}")
        if res.status_code >= 400:
            raise RuntimeError(f"Could not download {bucket}/{path} ({res.status_code})")
        return res.content

def normalise(module: str, row: dict) -> dict:
    cfg = config.MODULES[module]
    photos: list[str] = []
    for col in cfg["photo_cols"]:
        value = row.get(col)
        values = value if isinstance(value, list) else [value]
        for v in values:
            if v and v not in photos:
                photos.append(str(v))
    area = next((row.get(c) for c in cfg["area_cols"] if row.get(c)), "") or ""
    return {
        "id": str(row["id"]),
        "date": row.get(cfg["date_col"]) or myt_date(row.get("created_at")),
        "site": row.get("site") or row.get("project_name") or "Unspecified",
        "area": area,
        "created_by": row.get("created_by"),
        "created_by_name": row.get("created_by_name") or "",
        "photos": photos[: config.MAX_PHOTOS_PER_RECORD],
    }