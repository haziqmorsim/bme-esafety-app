from __future__ import annotations

import hmac
import logging
from datetime import date, datetime

from fastapi import BackgroundTasks, Depends, FastAPI, File, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field

import config
from checker import check_record, scan
from similarity import compare_bytes
from supabase_io import MYT, Supabase

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("photo-checker")

app = FastAPI(title="BME Photo Similarity Checker", version="1.0.0")
_db: Supabase | None = None

def db() -> Supabase:
    global _db
    if _db is None:
        _db = Supabase()
    return _db

def require_secret(x_checker_secret: str | None = Header(default=None)):
    if not config.CHECKER_SECRET:
        raise HTTPException(500, "PHOTO_CHECKER_SECRET is not set on the checker service.")
    if not x_checker_secret or not hmac.compare_digest(x_checker_secret, config.CHECKER_SECRET):
        raise HTTPException(401, "Invalid checker secret.")

def _module(name: str) -> str:
    if name not in config.MODULES:
        raise HTTPException(400, f"Unknown module '{name}'. Use one of: {', '.join(config.MODULES)}")
    return name

class CheckBody(BaseModel):
    module: str
    record_id: str
    wait: bool = False

class ScanBody(BaseModel):
    modules: list[str] = Field(default_factory=lambda: list(config.MODULES))
    date: str | None = None
    wait: bool = False

def _run_check(module: str, record_id: str):
    try:
        return check_record(db(), module, record_id)
    except Exception as exc:
        log.exception("Check failed for %s %s", module, record_id)
        return {"outcome": "error", "error": str(exc)}

def _run_scan(modules: list[str], day: date):
    try:
        result = scan(db(), modules, day)
        log.info("Scan finished: %s", result)
        return result
    except Exception as exc:
        log.exception("Scan failed")
        return {"outcome": "error", "error": str(exc)}

@app.get("/health")
def health():
    return {"ok": True, "modules": list(config.MODULES), "lookback_days": config.LOOKBACK_DAYS}

@app.post("/check", dependencies=[Depends(require_secret)])
def check(body: CheckBody, background: BackgroundTasks):
    module = _module(body.module)
    if body.wait:
        result = _run_check(module, body.record_id)
        if result.get("outcome") == "error":
            raise HTTPException(500, result["error"])
        return result
    background.add_task(_run_check, module, body.record_id)
    return {"outcome": "queued", "module": module, "record_id": body.record_id}

@app.post("/scan", dependencies=[Depends(require_secret)])
def run_scan(body: ScanBody, background: BackgroundTasks):
    modules = [_module(m) for m in body.modules]
    try:
        day = date.fromisoformat(body.date) if body.date else datetime.now(MYT).date()
    except ValueError:
        raise HTTPException(400, "date must be YYYY-MM-DD")
    if body.wait:
        return _run_scan(modules, day)
    background.add_task(_run_scan, modules, day)
    return {"outcome": "queued", "date": day.isoformat(), "modules": modules}

@app.post("/compare", dependencies=[Depends(require_secret)])
async def compare(today: UploadFile = File(...), previous: UploadFile = File(...)):
    a, b = await today.read(), await previous.read()
    try:
        return compare_bytes(a, b, config.THRESHOLDS)
    except Exception as exc:
        raise HTTPException(400, f"Could not compare these files: {exc}")