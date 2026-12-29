from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from difflib import SequenceMatcher

import config

R = config.PTW_RULES
RANK = {"ok": 0, "check": 1, "problem": 2}

LABELS = {
    "pmaDocument": "PMA Document",
    "competencyDocument": "Competency Certificate",
    "maintenanceRecord": "Crane Maintenance Record",
    "liftingPlan": "Lifting Plan",
    "craneLogbook": "Crane Logbook",
    "craneLoadChart": "Crane Load Chart",
    "agt": "AGT Certificate",
    "aesp": "AESP Certificate",
    "gastest": "Gas Test Report",
    "ventilation": "Ventilation Plan",
}

@dataclass
class Permit:
    today: date
    start: date
    end: date
    load: float | None = None
    calibration: date | None = None

def finding(level: str, text: str) -> dict:
    return {"level": level, "text": text}

def worst(findings: list[dict]) -> str:
    return max((f["level"] for f in findings), key=RANK.__getitem__, default="ok")

def dmy(d: date) -> str:
    return d.strftime("%d-%m-%Y")

def to_date(v) -> date | None:
    try:
        d = date.fromisoformat(str(v or "").strip()[:10])
    except ValueError:
        return None
    return d if 1990 <= d.year <= 2100 else None

def to_num(v) -> float | None:
    m = re.search(r"-?\d+(?:\.\d+)?", str(v or "").replace(",", ""))
    return float(m.group()) if m else None

def tonnes(value, unit) -> float | None:
    n = to_num(value)
    if not n or n <= 0 or unit not in ("kg", "tonne"):
        return None
    return n / 1000 if unit == "kg" else n

def fmt(n: float) -> str:
    return f"{n:.3f}".rstrip("0").rstrip(".")

def text_of(v) -> str:
    return str(v or "").strip()

_NAME_SKIP = {"BIN", "BINTI", "BT", "BTE", "B", "AL", "AP", "A", "L", "P", "SO", "DO", "MR", "MS", "MRS", "EN", "HAJI", "HJ", "IR"}
_NAME_SAME = {"MOHD": "MUHAMMAD", "MUHD": "MUHAMMAD", "MOHAMAD": "MUHAMMAD", "MOHAMMAD": "MUHAMMAD",
              "MOHAMED": "MUHAMMAD", "MOHAMMED": "MUHAMMAD", "MD": "MUHAMMAD", "MUHAMAD": "MUHAMMAD", "ABD": "ABDUL"}

def _name_parts(name: str) -> list[str]:
    words = re.findall(r"[A-Z]+", re.sub(r"[/@.']", " ", str(name or "").upper()))
    return [_NAME_SAME.get(w, w) for w in words if w not in _NAME_SKIP]

def same_name(a: str, b: str) -> bool:
    pa, pb = _name_parts(a), _name_parts(b)
    if not pa or not pb:
        return False
    if len(pa) > len(pb):
        pa, pb = pb, pa
    if all(w == "MUHAMMAD" for w in pa) and len(pb) > len(pa):
        return False
    left = list(pb)
    for w in pa:
        hit = next((x for x in left if x == w or SequenceMatcher(None, w, x).ratio() >= 0.85), None)
        if hit is None:
            return False
        left.remove(hit)
    return True

def _code(v: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", str(v or "").upper())

def compare_code(a: str, b: str) -> str:
    ca, cb = _code(a), _code(b)
    if len(ca) < 3 or len(cb) < 3:
        return ""
    if ca == cb or (min(len(ca), len(cb)) >= 4 and (ca.endswith(cb) or cb.endswith(ca))):
        return "same"
    if len(ca) == len(cb) and sum(x != y for x, y in zip(ca, cb)) == 1:
        return "close"
    return "different"

def expiry(value, p: Permit, who: str = "", what: str = "expiry date") -> dict:
    lead = f"{who}: " if who else ""
    d = to_date(value)
    if d is None:
        return finding("check", f"{lead}No {what} could be read. Check it in the document.")
    if d < p.today:
        return finding("problem", f"{lead}Expired on {dmy(d)}.")
    if d < p.start:
        return finding("problem", f"{lead}Expires on {dmy(d)}, before the permit starts ({dmy(p.start)}).")
    if d < p.end:
        return finding("check", f"{lead}Expires on {dmy(d)}, before the permit ends ({dmy(p.end)}).")
    return finding("ok", f"{lead}Valid until {dmy(d)}.")

def capacity(value: float | None, p: Permit, what: str) -> list[dict]:
    if value is None:
        return [finding("check", f"No {what} could be read. Check it against the load of {fmt(p.load)} tonnes.")] if p.load else []
    if p.load and value < p.load:
        return [finding("problem", f"The {what} is {fmt(value)} tonnes, less than the permit load of {fmt(p.load)} tonnes.")]
    return [finding("ok", f"The {what} is {fmt(value)} tonnes.")]

def _pma(v, p):
    return [expiry(v.get("expiry_date"), p), *capacity(to_num(v.get("safe_working_load_tonnes")), p, "safe working load")]

def _holders(v, p):
    people = v.get("holders") or []
    if not people:
        return [finding("check", "No certificate holder could be read. Check the name and expiry date.")]
    out = []
    for h in people:
        name = text_of(h.get("name"))
        out.append(expiry(h.get("expiry_date"), p, name or "Name not readable"))
    return out

def _defects(v):
    text = text_of(v.get("open_defects"))
    return [finding("check", f"Open defect or comment: {text[:200]}")] if text else []

def _maintenance(v, p):
    out = []
    last, due = to_date(v.get("last_service_date")), to_date(v.get("next_service_date"))
    limit = R["maintenance_max_days"]
    if last and last > p.today:
        out.append(finding("check", f"The last service date reads {dmy(last)}, which is in the future."))
        last = None
    if due:
        if due < p.today:
            out.append(finding("problem", f"The next service was due on {dmy(due)}."))
        elif due < p.end:
            out.append(finding("check", f"The next service is due on {dmy(due)}, before the permit ends ({dmy(p.end)})."))
        else:
            out.append(finding("ok", f"The next service is due on {dmy(due)}."))
    elif last:
        days = (p.today - last).days
        level = "check" if days > limit else "ok"
        out.append(finding(level, f"Last serviced on {dmy(last)} ({days} days ago)."))
    if not last and not due and not out:
        out.append(finding("check", "No service date could be read. Check it in the document."))
    return out + _defects(v)

def _logbook(v, p):
    last = to_date(v.get("last_entry_date"))
    if not last:
        out = [finding("check", "No logbook entry date could be read. Check the latest entry.")]
    elif last > p.today:
        out = [finding("check", f"The latest entry reads {dmy(last)}, which is in the future.")]
    else:
        days = (p.today - last).days
        out = [finding("check" if days > R["logbook_max_days"] else "ok", f"The latest entry is {dmy(last)} ({days} days ago).")]
    return out + _defects(v)

def _signed(v):
    missing = [label for key, label in (("prepared_by", "Prepared By"), ("verified_by", "Verified By")) if not text_of(v.get(key))]
    return [finding("check", f"No name could be read under {' and '.join(missing)}.")] if missing else []

def _lifting_plan(v, p):
    out = []
    weight = tonnes(v.get("total_lifting_weight"), v.get("total_lifting_weight_unit"))
    safe = tonnes(v.get("safe_lifting_weight"), v.get("safe_lifting_weight_unit"))
    if weight is None:
        out.append(finding("check", "No total lifting weight could be read. Check that the plan is filled in."))
    elif p.load:
        if weight < p.load * 0.98:
            out.append(finding("problem", f"The plan is for {fmt(weight)} tonnes, less than the permit load of {fmt(p.load)} tonnes."))
        elif weight > p.load * 1.25:
            out.append(finding("check", f"The plan is for {fmt(weight)} tonnes, much more than the permit load of {fmt(p.load)} tonnes."))
        else:
            out.append(finding("ok", f"The plan is for {fmt(weight)} tonnes."))
    if weight and safe:
        margin = 100 - weight / safe * 100
        need = R["lift_margin_percent"]
        if margin <= need:
            out.append(finding("problem", f"The safety margin is {margin:.0f}%. The BME lifting plan needs more than {need:.0f}%."))
        else:
            out.append(finding("ok", f"The safety margin is {margin:.0f}%."))
    elif weight:
        out.append(finding("check", "No safe lifting weight could be read, so the safety margin was not checked."))
    cap = to_num(v.get("crane_capacity_tonnes"))
    if cap:
        out += capacity(cap, p, "crane capacity")
    return out + _signed(v)

def _load_chart(v, p):
    return capacity(to_num(v.get("max_capacity_tonnes")), p, "maximum capacity on the chart")

def _gas(v, p):
    out = []
    missing = []
    low, high = to_num(v.get("oxygen_lowest_percent")), to_num(v.get("oxygen_highest_percent"))
    low, high = low if low is not None else high, high if high is not None else low
    if low is None:
        missing.append("oxygen")
    elif low < R["o2_min"] or high > R["o2_max"]:
        bad = low if low < R["o2_min"] else high
        out.append(finding("problem", f"Oxygen is {fmt(bad)}%. The limit is {R['o2_min']}% to {R['o2_max']}%."))
    else:
        out.append(finding("ok", f"Oxygen is {fmt(low)}%." if low == high else f"Oxygen is {fmt(low)}% to {fmt(high)}%."))

    lel = to_num(v.get("flammable_highest_percent_lel"))
    if lel is None:
        missing.append("flammable gas")
    elif lel >= R["lel_entry"]:
        out.append(finding("problem", f"Flammable gas is {fmt(lel)}% LEL. No entry at {fmt(R['lel_entry'])}% LEL or more."))
    elif lel > R["lel_hot_work"]:
        out.append(finding("check", f"Flammable gas is {fmt(lel)}% LEL. Hot work must not start above {fmt(R['lel_hot_work'])}% LEL."))
    else:
        out.append(finding("ok", f"Flammable gas is {fmt(lel)}% LEL."))

    for key, label, limit in (("co_highest_ppm", "Carbon monoxide", R["co_ppm"]), ("h2s_highest_ppm", "Hydrogen sulphide", R["h2s_ppm"])):
        n = to_num(v.get(key))
        if n is None:
            missing.append(label.lower())
        elif n >= limit:
            out.append(finding("problem", f"{label} is {fmt(n)} ppm. It must be below {fmt(limit)} ppm."))
        else:
            out.append(finding("ok", f"{label} is {fmt(n)} ppm."))
    if missing:
        out.append(finding("check", f"No reading could be found for {', '.join(missing)}."))

    tested = to_date(v.get("test_date"))
    if not tested:
        out.append(finding("check", "No test date could be read."))
    elif tested > p.today:
        out.append(finding("check", f"The test date reads {dmy(tested)}, which is in the future."))
    elif tested < p.start:
        out.append(finding("check", f"The test was done on {dmy(tested)}, before the permit date. The gas must be tested again before each entry."))
    else:
        out.append(finding("ok", f"Tested on {dmy(tested)}."))

    due = to_date(v.get("calibration_valid_until"))
    if due:
        f = expiry(due.isoformat(), p, "Gas detector calibration")
        out.append(f)
        if p.calibration and p.calibration != due:
            out.append(finding("check", f"The form says the calibration is valid until {dmy(p.calibration)}, but the report says {dmy(due)}."))
    return out

def _ventilation(v, p):
    volume, flow = to_num(v.get("total_volume_m3")), to_num(v.get("total_flow_rate_m3_per_hour"))
    out = []
    if not volume or not flow:
        out.append(finding("check", "No volume or air flow could be read. Check that the plan is filled in."))
    else:
        ach = flow / volume
        need = R["min_air_changes"]
        if ach < need:
            out.append(finding("problem", f"The air flow gives {ach:.1f} air changes per hour. The plan needs at least {need:.0f}."))
        elif ach < need * 2:
            out.append(finding("check", f"The air flow gives {ach:.1f} air changes per hour: enough for cold work only."))
        elif ach < need * 3:
            out.append(finding("ok", f"The air flow gives {ach:.1f} air changes per hour: enough for cold and hot work, not for toxic gas."))
        else:
            out.append(finding("ok", f"The air flow gives {ach:.1f} air changes per hour."))
    return out + _signed(v)

RULES = {
    "pmaDocument": _pma,
    "competencyDocument": _holders,
    "maintenanceRecord": _maintenance,
    "liftingPlan": _lifting_plan,
    "craneLogbook": _logbook,
    "craneLoadChart": _load_chart,
    "agt": _holders,
    "aesp": _holders,
    "gastest": _gas,
    "ventilation": _ventilation,
}

def check_document(kind: str, values: dict, p: Permit, worker: str = "") -> list[dict]:
    if values.get("legibility") == "unreadable":
        return [finding("check", "The document is not readable. Ask for a clearer copy.")]
    if not values.get("matches_expected_type"):
        what = text_of(values.get("document_kind"))[:80] or "a different document"
        return [finding("problem", f"This does not look like the right document. It looks like: {what}.")]
    out = RULES[kind](values, p)
    if worker:
        names = [text_of(h.get("name")) for h in values.get("holders") or []]
        names = [n for n in names if n]
        if names and not any(same_name(worker, n) for n in names):
            out.append(finding("problem", f"The certificate belongs to {', '.join(names)}, not {worker}."))
    if values.get("legibility") == "partly":
        out.append(finding("check", "Parts of the document are hard to read, so compare the values with the original."))
    return out

ID_FIELDS = (("pma_no", "PMA number"), ("registration_no", "registration number"), ("serial_no", "serial number"))

def cross_check(values: dict[str, dict]) -> list[dict]:
    out = []
    cranes = [k for k in ("pmaDocument", "maintenanceRecord", "craneLogbook", "liftingPlan") if k in values]
    if "pmaDocument" in cranes:
        for k in cranes[1:]:
            results = []
            for f, label in ID_FIELDS:
                a, b = text_of(values["pmaDocument"].get(f)), text_of(values[k].get(f))
                results.append((compare_code(a, b), label, a, b))
            found = [r for r in results if r[0]]
            name = LABELS[k]
            bad = [r for r in found if r[0] == "different"]
            close = [r for r in found if r[0] == "close"]
            if bad:
                _, label, a, b = bad[0]
                out.append(finding("problem", f"The {name} looks like it is for another crane. Its {label} is {b}, but the PMA says {a}."))
            elif close:
                _, label, a, b = close[0]
                out.append(finding("check", f"The {label} on the {name} ({b}) is one character different from the PMA ({a})."))
            elif found:
                out.append(finding("ok", f"The {name} is for the same crane as the PMA ({found[0][1]} {found[0][2]})."))
            else:
                out.append(finding("check", f"The {name} could not be matched to the PMA by number. Check that both are for the same crane."))

    def holders(kind):
        return [n for n in (text_of(h.get("name")) for h in values.get(kind, {}).get("holders") or []) if n]

    operator = text_of(values.get("liftingPlan", {}).get("crane_operator"))
    people = holders("competencyDocument")
    if operator and people:
        if any(same_name(operator, n) for n in people):
            out.append(finding("ok", f"The crane operator {operator} has a competency certificate."))
        else:
            out.append(finding("problem", f"The lifting plan names {operator} as crane operator, but the certificate is for {', '.join(people)}."))

    testers = holders("agt")
    if testers:
        for kind, field, label in (("gastest", "tester_name", "gas test was done by"), ("ventilation", "prepared_by", "ventilation plan was prepared by")):
            name = text_of(values.get(kind, {}).get(field))
            if name and not any(same_name(name, t) for t in testers):
                out.append(finding("check", f"The {label} {name}, but the AGT certificate is for {', '.join(testers)}."))
    return out