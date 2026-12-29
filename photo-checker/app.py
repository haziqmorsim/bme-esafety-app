from __future__ import annotations

import hmac
import json
import logging
from datetime import date, datetime

from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field

import config
from checker import check_record, scan
from ptw_checker import check_permit, scan_permits
from quality import assess_bytes
from similarity import compare_bytes
from supabase_io import MYT, Supabase
from uauc_assist import MAX_PHOTOS, BadInput, suggest

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("photo-checker")

app = FastAPI(title="BME Photo and Document Checker", version="2.1.0")
_db: Supabase | None = None
MAX_PHOTO_BYTES = 12 * 1024 * 1024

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

class PtwBody(BaseModel):
    permit_id: str
    force: bool = False
    wait: bool = False

class PtwScanBody(BaseModel):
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

def _run_ptw(permit_id: str, force: bool):
    try:
        return check_permit(db(), permit_id, force=force)
    except Exception as exc:
        log.exception("PTW check failed for %s", permit_id)
        return {"outcome": "error", "error": str(exc)}

def _run_ptw_scan():
    try:
        result = scan_permits(db())
        log.info("PTW scan finished: %s", result)
        return result
    except Exception as exc:
        log.exception("PTW scan failed")
        return {"outcome": "error", "error": str(exc)}

@app.get("/health")
def health():
    return {"ok": True, "ai_ready": bool(config.ANTHROPIC_API_KEY), "modules": list(config.MODULES), "lookback_days": config.LOOKBACK_DAYS}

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

@app.post("/quality", dependencies=[Depends(require_secret)])
def quality(module: str = Form(...), photo: UploadFile = File(...)):
    _module(module)
    data = photo.file.read(MAX_PHOTO_BYTES + 1)
    if len(data) > MAX_PHOTO_BYTES:
        raise HTTPException(413, "The photo is too large.")
    try:
        return assess_bytes(data, module)
    except Exception:
        raise HTTPException(400, "This file is not a photo that can be opened.")

@app.post("/ptw/check", dependencies=[Depends(require_secret)])
def ptw_check(body: PtwBody, background: BackgroundTasks):
    if not config.ANTHROPIC_API_KEY:
        raise HTTPException(503, "ANTHROPIC_API_KEY is not set on the checker service.")
    if body.wait:
        result = _run_ptw(body.permit_id, body.force)
        if result.get("outcome") == "error":
            raise HTTPException(500, result["error"])
        return result
    background.add_task(_run_ptw, body.permit_id, body.force)
    return {"outcome": "queued", "permit_id": body.permit_id}

@app.post("/ptw/scan", dependencies=[Depends(require_secret)])
def ptw_scan(body: PtwScanBody, background: BackgroundTasks):
    if not config.ANTHROPIC_API_KEY:
        raise HTTPException(503, "ANTHROPIC_API_KEY is not set on the checker service.")
    if body.wait:
        return _run_ptw_scan()
    background.add_task(_run_ptw_scan)
    return {"outcome": "queued"}

@app.post("/uauc/suggest", dependencies=[Depends(require_secret)])
def uauc_suggest(
    options: str = Form(...),
    notes: str = Form(""),
    language: str = Form("en"),
    photos: list[UploadFile] = File(default=[]),
):
    if not config.ANTHROPIC_API_KEY:
        raise HTTPException(503, "ANTHROPIC_API_KEY is not set on the checker service.")
    data = []
    for photo in photos[: MAX_PHOTOS + 1]:
        content = photo.file.read(MAX_PHOTO_BYTES + 1)
        if len(content) > MAX_PHOTO_BYTES:
            raise HTTPException(413, "The photo is too large.")
        data.append(content)
    try:
        return suggest(data, notes, language, json.loads(options))
    except (BadInput, json.JSONDecodeError) as exc:
        raise HTTPException(400, str(exc) if isinstance(exc, BadInput) else "The list of UAUC options is not valid.")
    except Exception:
        log.exception("UAUC suggestion failed")
        raise HTTPException(502, "The AI service did not answer.")