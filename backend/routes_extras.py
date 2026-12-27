import json
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from .auth import get_current_user, hash_password
from .db import get_db
from .models import AppSetting, AuditLog, DemoRequest, Inspection, User

ROOT_DIR = Path(__file__).resolve().parent.parent
router = APIRouter(prefix="/api", tags=["extras"])

DEFAULT_SETTINGS = {
    "reject_rate_threshold": "0.15",
    "detector_conf_threshold": "0.45",
    "active_classifier": "classifier_retrained_nov12.pth",
    "active_detector": "detector.pt",
}


class DemoRequestBody(BaseModel):
    name: str
    mill_name: Optional[str] = None
    email: str
    phone: Optional[str] = None
    message: Optional[str] = None


class RegisterRequest(BaseModel):
    username: str
    password: str
    role: str = "inspector"


class ForgotPasswordRequest(BaseModel):
    username: str
    new_password: str
    recovery_code: str


class CreateUserRequest(BaseModel):
    username: str
    password: str
    role: str = "inspector"


class RoleUpdateRequest(BaseModel):
    role: str


class SettingsUpdateRequest(BaseModel):
    reject_rate_threshold: Optional[float] = None
    detector_conf_threshold: Optional[float] = None


class ModelSwitchRequest(BaseModel):
    classifier_filename: Optional[str] = None
    detector_filename: Optional[str] = None


class CleanupRequest(BaseModel):
    older_than_days: int = 90


class EmailReportRequest(BaseModel):
    recipient: str
    period: str = "daily"
    note: Optional[str] = None


def _require_admin(user: User) -> None:
    if user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="Admin or supervisor access required.")


def _log_audit(db: Session, username: str, action: str, target: Optional[str] = None, details: Optional[str] = None) -> None:
    db.add(AuditLog(username=username, action=action, target=target, details=details))
    db.commit()


def _get_settings_dict(db: Session) -> dict[str, str]:
    rows = db.query(AppSetting).all()
    merged = dict(DEFAULT_SETTINGS)
    for row in rows:
        merged[row.key] = row.value
    return merged


def _media_url(path: Optional[str]) -> Optional[str]:
    if not path:
        return None
    return "/media/" + Path(path).parent.name + "/" + Path(path).name


def _serialize_inspection(item: Inspection) -> dict:
    return {
        "id": item.id,
        "created_at": item.created_at.isoformat(),
        "inspector": item.inspector,
        "coil_or_batch_id": item.coil_or_batch_id,
        "line_or_shift": item.line_or_shift,
        "image_url": _media_url(item.image_path),
        "predicted_class": item.predicted_class,
        "confidence": item.confidence,
        "is_ambiguous": bool(getattr(item, "is_ambiguous", 0)),
        "uncertainty_warning": getattr(item, "uncertainty_warning", None),
        "num_boxes": item.num_boxes,
        "boxes": json.loads(item.boxes_json or "[]"),
        "gradcam_url": _media_url(item.gradcam_path),
        "annotated_url": _media_url(item.annotated_path),
        "verdict": item.verdict,
        "reviewer_note": item.reviewer_note,
        "inspection_note": item.inspection_note,
        "model_versions": item.model_versions,
    }


@router.post("/demo-request", status_code=201)
def submit_demo_request(body: DemoRequestBody, db: Session = Depends(get_db)):
    if not body.name.strip() or not body.email.strip():
        raise HTTPException(status_code=422, detail="Name and email are required.")
    req = DemoRequest(
        name=body.name.strip(),
        mill_name=(body.mill_name or "").strip() or None,
        email=body.email.strip(),
        phone=(body.phone or "").strip() or None,
        message=(body.message or "").strip() or None,
    )
    db.add(req)
    db.commit()
    return {"status": "received", "id": req.id}


@router.post("/auth/register", status_code=201)
def register_user(body: RegisterRequest, db: Session = Depends(get_db)):
    username = body.username.strip()
    if len(username) < 3:
        raise HTTPException(status_code=422, detail="Username must be at least 3 characters.")
    if len(body.password) < 8:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters.")
    role = body.role if body.role in ("inspector", "supervisor") else "inspector"
    if db.query(User).filter(User.username == username).first() is not None:
        raise HTTPException(status_code=409, detail="Username already exists.")
    user = User(username=username, password_hash=hash_password(body.password), role=role)
    db.add(user)
    db.commit()
    _log_audit(db, username, "register", username, f"role={role}")
    return {"id": user.id, "username": user.username, "role": user.role}


@router.post("/auth/forgot-password")
def forgot_password(body: ForgotPasswordRequest, db: Session = Depends(get_db)):
    # Offline rolling-mill recovery code ("MILL-RESET" or admin override)
    if body.recovery_code.strip() != "MILL-RESET":
        raise HTTPException(status_code=403, detail="Invalid plant recovery code. Contact your Mill Admin.")
    if len(body.new_password) < 8:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters.")
    user = db.query(User).filter(User.username == body.username.strip()).first()
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    _log_audit(db, user.username, "password_reset", user.username, "Reset via recovery code")
    return {"detail": "Password reset successfully. You can now sign in."}


@router.get("/coils")
def list_coils(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(
            Inspection.coil_or_batch_id,
            func.count(Inspection.id),
            func.max(Inspection.created_at),
        )
        .filter(Inspection.coil_or_batch_id.isnot(None))
        .filter(Inspection.coil_or_batch_id != "")
        .group_by(Inspection.coil_or_batch_id)
        .order_by(func.max(Inspection.created_at).desc())
        .all()
    )
    coils = []
    for coil_id, count, last_seen in rows:
        items = db.query(Inspection).filter(Inspection.coil_or_batch_id == coil_id).all()
        rejected = sum(1 for i in items if i.verdict == "Rejected")
        rework = sum(1 for i in items if i.verdict == "Rework")
        defects = sum(1 for i in items if i.predicted_class != "No_Defect")
        grade = "REJECT" if rejected > 0 else ("CONDITIONAL" if rework > 0 or defects > 0 else "PASS")
        coils.append({
            "coil_id": coil_id,
            "total_inspections": count,
            "defect_count": defects,
            "rejected_count": rejected,
            "grade": grade,
            "last_inspected_at": last_seen.isoformat() if last_seen else None,
        })
    return {"coils": coils}


@router.get("/coils/{coil_id}")
def get_coil_detail(coil_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(Inspection)
        .filter(Inspection.coil_or_batch_id == coil_id)
        .order_by(Inspection.created_at.desc())
        .all()
    )
    if not items:
        raise HTTPException(status_code=404, detail="Coil not found.")
    rejected = sum(1 for i in items if i.verdict == "Rejected")
    rework = sum(1 for i in items if i.verdict == "Rework")
    defects = sum(1 for i in items if i.predicted_class != "No_Defect")
    grade = "REJECT" if rejected > 0 else ("CONDITIONAL" if rework > 0 or defects > 0 else "PASS")
    return {
        "coil_id": coil_id,
        "grade": grade,
        "total_inspections": len(items),
        "defect_count": defects,
        "rejected_count": rejected,
        "items": [_serialize_inspection(i) for i in items],
    }


@router.get("/alerts")
def get_alerts(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    settings = _get_settings_dict(db)
    threshold = float(settings.get("reject_rate_threshold", "0.15"))
    total = db.query(func.count(Inspection.id)).scalar() or 0
    rejected = db.query(func.count(Inspection.id)).filter(Inspection.verdict == "Rejected").scalar() or 0
    reject_rate = (rejected / total) if total else 0.0
    alerts = []
    if total > 0 and reject_rate >= threshold:
        alerts.append({
            "id": "reject-rate-high",
            "level": "critical",
            "title": "Reject rate above threshold",
            "message": f"Current reject rate is {reject_rate * 100:.1f}% (threshold {threshold * 100:.1f}%).",
            "created_at": datetime.utcnow().isoformat(),
        })
    ambiguous_recent = (
        db.query(func.count(Inspection.id))
        .filter(Inspection.is_ambiguous == 1)
        .filter(Inspection.created_at >= datetime.utcnow() - timedelta(hours=24))
        .scalar()
        or 0
    )
    if ambiguous_recent > 0:
        alerts.append({
            "id": "ambiguous-24h",
            "level": "warning",
            "title": "Ambiguous detections in last 24h",
            "message": f"{ambiguous_recent} inspection(s) flagged for manual supervisor review.",
            "created_at": datetime.utcnow().isoformat(),
        })
    return {"threshold": threshold, "reject_rate": reject_rate, "alerts": alerts}


@router.get("/reports/summary")
def report_summary(
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Inspection)
    if date_from:
        query = query.filter(Inspection.created_at >= datetime.combine(date_from, time.min))
    if date_to:
        query = query.filter(Inspection.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    items = query.order_by(Inspection.created_at.desc()).limit(200).all()
    class_counts: dict[str, int] = {}
    verdict_counts = {"Accepted": 0, "Rework": 0, "Rejected": 0}
    for item in items:
        class_counts[item.predicted_class] = class_counts.get(item.predicted_class, 0) + 1
        if item.verdict in verdict_counts:
            verdict_counts[item.verdict] += 1
    return {
        "total": len(items),
        "class_counts": class_counts,
        "verdict_counts": verdict_counts,
        "items": [_serialize_inspection(i) for i in items],
    }


@router.post("/reports/email")
def email_report(body: EmailReportRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not body.recipient.strip():
        raise HTTPException(status_code=422, detail="Recipient email is required.")
    _log_audit(db, user.username, "email_report", body.recipient.strip(), f"period={body.period}; note={body.note or ''}")
    return {"status": "queued", "recipient": body.recipient.strip()}


@router.get("/admin/users")
def admin_list_users(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    users = db.query(User).order_by(User.id.asc()).all()
    return {"users": [{"id": u.id, "username": u.username, "role": u.role} for u in users]}


@router.post("/admin/users", status_code=201)
def admin_create_user(body: CreateUserRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    if body.role not in ("admin", "supervisor", "inspector"):
        raise HTTPException(status_code=422, detail="Role must be admin, supervisor, or inspector.")
    if len(body.password) < 8:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters.")
    if db.query(User).filter(User.username == body.username.strip()).first() is not None:
        raise HTTPException(status_code=409, detail="Username already exists.")
    created = User(username=body.username.strip(), password_hash=hash_password(body.password), role=body.role)
    db.add(created)
    db.commit()
    db.refresh(created)
    _log_audit(db, user.username, "create_user", created.username, f"role={created.role}")
    return {"id": created.id, "username": created.username, "role": created.role}


@router.patch("/admin/users/{user_id}/role")
def admin_update_role(user_id: int, body: RoleUpdateRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    if body.role not in ("admin", "supervisor", "inspector"):
        raise HTTPException(status_code=422, detail="Role must be admin, supervisor, or inspector.")
    target = db.query(User).filter(User.id == user_id).first()
    if target is None:
        raise HTTPException(status_code=404, detail="User not found.")
    target.role = body.role
    db.commit()
    _log_audit(db, user.username, "update_role", target.username, f"role={body.role}")
    return {"id": target.id, "username": target.username, "role": target.role}


@router.get("/admin/audit-logs")
def admin_audit_logs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(100).all()
    return {
        "logs": [
            {
                "id": l.id,
                "created_at": l.created_at.isoformat(),
                "username": l.username,
                "action": l.action,
                "target": l.target,
                "details": l.details,
            }
            for l in logs
        ]
    }


@router.get("/admin/settings")
def admin_get_settings(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    return _get_settings_dict(db)


@router.put("/admin/settings")
def admin_update_settings(body: SettingsUpdateRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    updates = {}
    if body.reject_rate_threshold is not None:
        updates["reject_rate_threshold"] = str(max(0.01, min(1.0, body.reject_rate_threshold)))
    if body.detector_conf_threshold is not None:
        updates["detector_conf_threshold"] = str(max(0.05, min(0.95, body.detector_conf_threshold)))
    for k, v in updates.items():
        row = db.query(AppSetting).filter(AppSetting.key == k).first()
        if row:
            row.value = v
        else:
            db.add(AppSetting(key=k, value=v))
    db.commit()
    _log_audit(db, user.username, "update_settings", "app_settings", json.dumps(updates))
    return _get_settings_dict(db)


@router.get("/admin/models")
def admin_list_models(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    models_dir = ROOT_DIR / "models"
    classifiers = sorted([p.name for p in models_dir.glob("*.pth")]) if models_dir.exists() else []
    detectors = sorted([p.name for p in models_dir.glob("*.pt")]) if models_dir.exists() else []
    return {"classifiers": classifiers, "detectors": detectors, "settings": _get_settings_dict(db)}


@router.post("/admin/model-switch")
def admin_model_switch(body: ModelSwitchRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    updates = {}
    if body.classifier_filename:
        updates["active_classifier"] = body.classifier_filename
    if body.detector_filename:
        updates["active_detector"] = body.detector_filename
    for k, v in updates.items():
        row = db.query(AppSetting).filter(AppSetting.key == k).first()
        if row:
            row.value = v
        else:
            db.add(AppSetting(key=k, value=v))
    db.commit()
    _log_audit(db, user.username, "model_switch", "models", json.dumps(updates))
    return {"status": "saved", "settings": _get_settings_dict(db)}


@router.post("/admin/cleanup")
def admin_cleanup(body: CleanupRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    cutoff = datetime.utcnow() - timedelta(days=max(1, body.older_than_days))
    deleted = db.query(Inspection).filter(Inspection.created_at < cutoff).delete()
    db.commit()
    _log_audit(db, user.username, "cleanup", "inspections", f"deleted={deleted}; older_than_days={body.older_than_days}")
    return {"deleted": deleted}
