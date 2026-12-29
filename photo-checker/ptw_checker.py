from __future__ import annotations

import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

import config
from ptw_extract import DOCS, Reader, Unreadable
from ptw_rules import LABELS, Permit, check_document, cross_check, expiry, finding, to_date, to_num, worst
from supabase_io import MYT, Supabase

log = logging.getLogger("photo-checker")

RUNNING_MINUTES = 10
MAX_DOCS = 30

SHOWN = {
    "machine_type": "Machine", "crane_model": "Model", "pma_no": "PMA No.", "registration_no": "Registration No.",
    "serial_no": "Serial No.", "expiry_date": "Expiry Date", "safe_working_load_tonnes": "Safe Working Load (t)",
    "max_capacity_tonnes": "Maximum Capacity (t)", "crane_capacity_tonnes": "Crane Capacity (t)",
    "last_service_date": "Last Service", "next_service_date": "Next Service", "last_entry_date": "Latest Entry",
    "crane_operator": "Crane Operator", "total_lifting_weight": "Total Lifting Weight", "safe_lifting_weight": "Safe Lifting Weight",
    "test_date": "Test Date", "tester_name": "Tested By", "oxygen_lowest_percent": "Oxygen, Lowest (%)",
    "oxygen_highest_percent": "Oxygen, Highest (%)", "flammable_highest_percent_lel": "Flammable Gas (% LEL)",
    "co_highest_ppm": "Carbon Monoxide (ppm)", "h2s_highest_ppm": "Hydrogen Sulphide (ppm)",
    "calibration_valid_until": "Calibration Valid Until", "total_volume_m3": "Volume (m³)",
    "total_flow_rate_m3_per_hour": "Air Flow (m³/hr)", "agt_registration_no": "AGT Registration No.",
    "prepared_by": "Prepared By", "verified_by": "Verified By",
}

_active: set[str] = set()
_active_lock = threading.Lock()

def _now() -> datetime:
    return datetime.now(timezone.utc)

def _myt_day(ts) -> date | None:
    try:
        return datetime.fromisoformat(str(ts).replace("Z", "+00:00")).astimezone(MYT).date()
    except ValueError:
        return None

def permit_dates(row: dict, today: date) -> Permit:
    start = to_date(row.get("issue_date")) or _myt_day(row.get("valid_from")) or today
    return Permit(
        today=today,
        start=start,
        end=_myt_day(row.get("valid_to")) or start + timedelta(days=7),
        load=to_num(row.get("lifting_tonnes")),
        calibration=to_date(row.get("calibration_validity")),
    )

def documents_of(row: dict) -> list[dict]:
    docs = []
    for kind, doc in (row.get("documents") or {}).items():
        if kind in DOCS and isinstance(doc, dict) and doc.get("path"):
            docs.append({"key": kind, "kind": kind, "name": doc.get("name") or "", "path": doc["path"], "worker": ""})
    seen = {d["path"] for d in docs}
    for w in row.get("aesp_workers") or []:
        cert = w.get("certificate") if isinstance(w, dict) else None
        if isinstance(cert, dict) and cert.get("path") and cert["path"] not in seen:
            seen.add(cert["path"])
            docs.append({"key": f"aesp:{w.get('id')}", "kind": "aesp", "name": cert.get("name") or "", "path": cert["path"], "worker": w.get("name") or ""})
    return docs[:MAX_DOCS]

def _shown_values(kind: str, values: dict) -> list[dict]:
    if values.get("holders"):
        out = []
        for h in values["holders"]:
            parts = [h.get("role"), h.get("certificate_no")]
            out.append({"label": h.get("name") or "Name not readable", "value": " · ".join(x for x in parts if x) or "-"})
        return out
    out = []
    for key, label in SHOWN.items():
        v = str(values.get(key) or "").strip()
        if not v:
            continue
        d = to_date(v) if key.endswith(("_date", "_until")) else None
        unit = values.get(f"{key}_unit")
        out.append({"label": label, "value": d.strftime("%d-%m-%Y") if d else f"{v} {unit}" if unit else v})
    return out

def _check_one(db: Supabase, reader: Reader, doc: dict, permit: Permit) -> tuple[dict, dict | None]:
    label = f"AESP Certificate: {doc['worker']}" if doc["worker"] else LABELS[doc["kind"]]
    result = {"key": doc["key"], "label": label, "name": doc["name"], "path": doc["path"], "values": [], "note": ""}
    values = None
    try:
        if "://" in doc["path"] or doc["path"].startswith("//"):
            raise Unreadable("The file is not in the app storage.")
        data = db.download(config.PTW_BUCKET, doc["path"])
        values, result["note"] = reader.read(doc["kind"], data)
        result["values"] = _shown_values(doc["kind"], values)
        findings = check_document(doc["kind"], values, permit, doc["worker"])
        if values.get("legibility") == "unreadable" or not values.get("matches_expected_type"):
            values = None
    except Unreadable as exc:
        findings = [finding("check", f"{exc} Open the document and check it yourself.")]
    except Exception:
        log.exception("Could not check %s", doc["path"])
        findings = [finding("check", "The checker could not read this document. Open it and check it yourself.")]
        result["failed"] = True
    result["findings"] = findings
    result["level"] = worst(findings)
    return result, values

def check_permit(db: Supabase, permit_id: str, force: bool = False, reader: Reader | None = None, today: date | None = None) -> dict:
    row = db.get_permit(permit_id)
    if not row:
        return {"outcome": "not_found", "permit_id": permit_id}
    permit_id = str(row["id"])
    docs = documents_of(row)
    if not docs:
        return {"outcome": "skipped", "reason": "no documents", "permit_id": permit_id}

    load = to_num(row.get("lifting_tonnes"))
    sources = {"documents": {d["key"]: d["path"] for d in docs}, "lifting_tonnes": load}
    old = db.get_ptw_check(permit_id)
    if old and not force and old.get("status") == "done" and old.get("sources") == sources:
        return {**old, "outcome": "unchanged"}

    with _active_lock:
        if permit_id in _active:
            return {"outcome": "running", "permit_id": permit_id}
        _active.add(permit_id)
    try:
        base = {"permit_id": permit_id, "permit_no": row.get("permit_no"), "site": row.get("site"), "sources": sources}
        db.save_ptw_check({**base, "status": "running", "started_at": _now().isoformat(), "error": None})
        try:
            reader = reader or Reader()
            permit = permit_dates(row, today or datetime.now(MYT).date())
            with ThreadPoolExecutor(max_workers=3) as pool:
                pairs = list(pool.map(lambda d: _check_one(db, reader, d, permit), docs))
            results = [r for r, _ in pairs]
            if all(r.get("failed") for r in results):
                raise RuntimeError("none of the documents could be read")

            general = cross_check({d["key"]: v for d, (_, v) in zip(docs, pairs) if v and d["key"] == d["kind"]})
            if permit.calibration:
                general.append(expiry(permit.calibration.isoformat(), permit, "Gas detector calibration on the form"))
            if permit.load is None and row.get("category") == "Lifting":
                general.append(finding("check", "The permit has no lifting load, so capacities were not compared."))

            every = [f for r in results for f in r["findings"]] + general
            saved = db.save_ptw_check({
                **base,
                "status": "done",
                "level": worst(every),
                "problems": sum(f["level"] == "problem" for f in every),
                "checks": sum(f["level"] == "check" for f in every),
                "documents": results,
                "general": general,
                "model": getattr(reader, "model", None),
                "checked_at": _now().isoformat(),
                "error": None,
            })
        except Exception:
            db.save_ptw_check({**base, "status": "error", "error": "The documents could not be checked. Try again later.", "checked_at": _now().isoformat()})
            raise
        log.info("PTW %s -> %s (%s problems)", row.get("permit_no"), saved.get("level"), saved.get("problems"))
        return {**saved, "outcome": "checked"}
    finally:
        with _active_lock:
            _active.discard(permit_id)

def _needs_check(old: dict | None) -> bool:
    if not old or old.get("status") == "error":
        return True
    if old.get("status") == "running":
        started = datetime.fromisoformat(str(old["started_at"]).replace("Z", "+00:00"))
        return _now() - started > timedelta(minutes=RUNNING_MINUTES)
    return False

def scan_permits(db: Supabase) -> dict:
    summary = {"waiting": 0, "checked": 0, "errors": 0}
    for row in db.permits_waiting():
        if not documents_of(row):
            continue
        summary["waiting"] += 1
        permit_id = str(row["id"])
        try:
            if not _needs_check(db.get_ptw_check(permit_id)):
                continue
            summary["checked"] += check_permit(db, permit_id).get("outcome") == "checked"
        except Exception as exc:
            summary["errors"] += 1
            log.warning("PTW check failed for %s: %s", permit_id, exc)
    return summary