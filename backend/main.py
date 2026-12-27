import csv
import io
import json
import logging
import os
import secrets
import threading
import zipfile
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from pathlib import Path, PurePosixPath
from typing import Optional

import cv2
import numpy as np
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from fastapi.security import OAuth2PasswordRequestForm
from starlette.concurrency import run_in_threadpool

from .auth import create_access_token, decode_access_token, get_current_user, hash_password, verify_password
from .db import Base, DATABASE_URL, get_db
from .models import AuditLog, BatchJob, Inspection, User
from .routes_extras import router as extras_router

logger = logging.getLogger(__name__)
ROOT_DIR = Path(__file__).resolve().parent.parent
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_BATCH_IMAGES = 100
MAX_BATCH_BYTES = 100 * 1024 * 1024
ALLOWED_SUFFIXES = {".jpg", ".jpeg", ".png"}
VALID_VERDICTS = {"Accepted", "Rework", "Rejected"}
CLASSIFIER_DEFAULT = os.getenv("CLASSIFIER_WEIGHTS", "models/classifier_retrained_nov12.pth")
DETECTOR_DEFAULT = os.getenv("DETECTOR_WEIGHTS", "models/detector.pt")
JOBS: dict[str, dict] = {}

# ---------------------------------------------------------------------------
# Login rate-limiting: max 10 attempts per IP per 5-minute window.
# ---------------------------------------------------------------------------
_LOGIN_WINDOW_SECONDS = 300    # 5 minutes
_LOGIN_MAX_ATTEMPTS   = 10
_login_lock   = threading.Lock()
_login_counts: dict[str, list] = defaultdict(list)   # ip → list[float timestamps]


def _check_login_rate_limit(ip: str) -> None:
    """Raise 429 if the IP has exceeded the failed-login threshold."""
    now = datetime.utcnow().timestamp()
    cutoff = now - _LOGIN_WINDOW_SECONDS
    with _login_lock:
        attempts = _login_counts[ip]
        # Drop timestamps outside the rolling window
        _login_counts[ip] = [t for t in attempts if t > cutoff]
        if len(_login_counts[ip]) >= _LOGIN_MAX_ATTEMPTS:
            raise HTTPException(
                status_code=429,
                detail=f"Too many login attempts. Please wait {_LOGIN_WINDOW_SECONDS // 60} minutes.",
                headers={"Retry-After": str(_LOGIN_WINDOW_SECONDS)},
            )


def _record_failed_login(ip: str) -> None:
    now = datetime.utcnow().timestamp()
    with _login_lock:
        _login_counts[ip].append(now)


def _clear_login_attempts(ip: str) -> None:
    with _login_lock:
        _login_counts.pop(ip, None)


class ReviewUpdate(BaseModel):
    verdict: str
    reviewer_note: Optional[str] = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


def _inspection_json(item: Inspection) -> dict:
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


def _media_url(path: Optional[str]) -> Optional[str]:
    if not path:
        return None
    return "/media/" + Path(path).parent.name + "/" + Path(path).name


def _valid_image(data: bytes, filename: str) -> str:
    suffix = Path(filename or "").suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        raise HTTPException(status_code=415, detail="Choose a JPG or PNG image.")
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Each image must be 10 MB or smaller.")
    is_png = data.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpeg = data.startswith(b"\xff\xd8\xff")
    if not ((suffix == ".png" and is_png) or (suffix in {".jpg", ".jpeg"} and is_jpeg)):
        raise HTTPException(status_code=415, detail="The file contents do not match a JPG or PNG image.")
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None or image.size == 0:
        raise HTTPException(status_code=400, detail="This image could not be opened.")
    return ".png" if is_png else ".jpg"


def _save_upload(data: bytes, suffix: str, upload_dir: Path) -> Path:
    upload_dir.mkdir(parents=True, exist_ok=True)
    path = upload_dir / f"{secrets.token_hex(16)}{suffix}"
    path.write_bytes(data)
    return path


def _persist_result(
    db: Session,
    runner,
    image_path: Path,
    user: User,
    batch_id: Optional[str],
    shift: Optional[str],
    note: Optional[str],
) -> Inspection:
    try:
        result = runner.run(str(image_path), image_path.parent)
    except Exception as exc:
        logger.exception("Model inference failed for inspection image")
        raise HTTPException(status_code=500, detail="Inspection could not be completed. Check the image and model setup.") from exc

    record = Inspection(
        inspector=user.username,
        coil_or_batch_id=batch_id,
        line_or_shift=shift,
        image_path=str(image_path),
        predicted_class=result["predicted_class"],
        confidence=float(result["confidence"]),
        is_ambiguous=1 if result.get("is_ambiguous") else 0,
        uncertainty_warning=result.get("uncertainty_warning"),
        num_boxes=len(result["boxes"]),
        boxes_json=json.dumps(result["boxes"]),
        gradcam_path=result["gradcam_path"],
        annotated_path=result["annotated_path"],
        inspection_note=note,
        model_versions=result.get("model_versions", ""),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def create_app(
    *,
    load_models_on_startup: bool = True,
    database_url: Optional[str] = None,
    storage_dir: Optional[Path] = None,
    inference_runner=None,
) -> FastAPI:
    app = FastAPI(title="Steel Surface Inspection API", version="1.0.0")
    cors_origins = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
        if origin.strip()
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.storage_dir = Path(storage_dir or ROOT_DIR / "backend" / "storage")
    app.state.upload_dir = app.state.storage_dir / "uploads"
    app.state.report_dir = app.state.storage_dir / "reports"
    app.state.upload_dir.mkdir(parents=True, exist_ok=True)
    app.state.database_url = database_url or DATABASE_URL
    app.state.engine = None
    app.state.SessionLocal = None
    app.state.inference = inference_runner

    @app.on_event("startup")
    def startup():
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker

        app.state.engine = create_engine(
            app.state.database_url,
            connect_args={"check_same_thread": False} if app.state.database_url.startswith("sqlite") else {},
        )
        app.state.SessionLocal = sessionmaker(bind=app.state.engine, autoflush=False, autocommit=False)
        Base.metadata.create_all(bind=app.state.engine)
        with app.state.SessionLocal() as db:
            defaults = (
                (
                    os.getenv("DEFAULT_SUPERVISOR_USERNAME", "admin"),
                    os.getenv("DEFAULT_SUPERVISOR_PASSWORD", "admin12345"),
                    "supervisor",
                ),
                (
                    os.getenv("DEFAULT_INSPECTOR_USERNAME", "inspector"),
                    os.getenv("DEFAULT_INSPECTOR_PASSWORD", "inspector12345"),
                    "inspector",
                ),
            )
            for username, password, role in defaults:
                if db.query(User).filter(User.username == username).first() is None:
                    db.add(User(username=username, password_hash=hash_password(password), role=role))
            db.commit()
        if load_models_on_startup and app.state.inference is None:
            from .inference import InferenceEngine

            device = "cuda" if _cuda_available() else "cpu"
            app.state.inference = InferenceEngine(device)

    @app.on_event("shutdown")
    def shutdown():
        if app.state.engine is not None:
            app.state.engine.dispose()

    @app.get("/media/{folder}/{filename}")
    def get_media_file(
        folder: str,
        filename: str,
        token: Optional[str] = Query(None),
        authorization: Optional[str] = Header(None),
        db: Session = Depends(get_db),
    ):
        if folder not in {"uploads", "reports"}:
            raise HTTPException(status_code=400, detail="Invalid media folder.")
        if ".." in filename or "/" in filename or "\\" in filename:
            raise HTTPException(status_code=400, detail="Invalid filename.")

        file_path = (app.state.storage_dir / folder / filename).resolve()
        if not str(file_path).startswith(str(app.state.storage_dir.resolve())):
            raise HTTPException(status_code=403, detail="Access denied.")
        if not file_path.is_file():
            raise HTTPException(status_code=404, detail="Media file not found.")

        auth_token = None
        if authorization and authorization.lower().startswith("bearer "):
            auth_token = authorization[7:].strip()
        elif token:
            auth_token = token

        if not auth_token:
            raise HTTPException(
                status_code=401,
                detail="Authentication required to view media files.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        claims = decode_access_token(auth_token)
        user = db.query(User).filter(User.username == claims.get("sub")).first()
        if user is None:
            raise HTTPException(status_code=401, detail="User account no longer exists.")

        media_type = (
            "image/png" if file_path.suffix.lower() == ".png"
            else "image/jpeg" if file_path.suffix.lower() in {".jpg", ".jpeg"}
            else "application/pdf" if file_path.suffix.lower() == ".pdf"
            else "text/csv" if file_path.suffix.lower() == ".csv"
            else "application/octet-stream"
        )
        return FileResponse(file_path, media_type=media_type)

    sample_dir = ROOT_DIR / "data" / "NEU-DET" / "images"
    if sample_dir.is_dir():
        app.mount("/samples", StaticFiles(directory=str(sample_dir)), name="samples")

    @app.post("/api/auth/login")
    def login(request: Request, form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
        client_ip = request.client.host if request.client else "unknown"
        _check_login_rate_limit(client_ip)
        user = db.query(User).filter(User.username == form_data.username).first()
        if user is None or not verify_password(form_data.password, user.password_hash):
            _record_failed_login(client_ip)
            raise HTTPException(status_code=401, detail="Username or password is not correct.", headers={"WWW-Authenticate": "Bearer"})
        _clear_login_attempts(client_ip)
        return {
            "access_token": create_access_token(user.username, user.role),
            "token_type": "bearer",
            "username": user.username,
            "role": user.role,
        }

    @app.get("/api/auth/me")
    def who_am_i(user: User = Depends(get_current_user)):
        return {"username": user.username, "role": user.role}

    @app.post("/api/auth/change-password")
    def change_password(
        request_body: ChangePasswordRequest,
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ):
        if not verify_password(request_body.current_password, user.password_hash):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
        if len(request_body.new_password) < 8:
            raise HTTPException(status_code=422, detail="New password must be at least 8 characters.")
        if len(request_body.new_password.encode("utf-8")) > 72:
            raise HTTPException(status_code=422, detail="New password is too long (maximum 72 bytes).")
        db_user = db.query(User).filter(User.username == user.username).first()
        db_user.password_hash = hash_password(request_body.new_password)
        db.commit()
        return {"detail": "Password changed successfully."}

    @app.post("/api/inspect")
    async def inspect_image(
        file: UploadFile = File(...),
        batch_id: Optional[str] = Form(None),
        shift: Optional[str] = Form(None),
        note: Optional[str] = Form(None),
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ):
        data = await file.read(MAX_IMAGE_BYTES + 1)
        suffix = _valid_image(data, file.filename or "")
        image_path = _save_upload(data, suffix, app.state.upload_dir)
        if app.state.inference is None:
            raise HTTPException(status_code=503, detail="Inspection models are not ready. Please contact the system administrator.")
        record = await run_in_threadpool(
            _persist_result, db, app.state.inference, image_path, user, batch_id, shift, note
        )
        response = _inspection_json(record)
        response["inspection_id"] = record.id
        return response

    @app.post("/api/inspect/batch", status_code=202)
    async def inspect_batch(
        background_tasks: BackgroundTasks,
        files: list[UploadFile] = File(default=[]),
        zip_file: Optional[UploadFile] = File(None),
        batch_id: Optional[str] = Form(None),
        shift: Optional[str] = Form(None),
        user: User = Depends(get_current_user),
    ):
        queued: list[tuple[str, bytes, str]] = []
        total_bytes = 0
        for upload in files:
            if len(queued) >= MAX_BATCH_IMAGES:
                raise HTTPException(status_code=413, detail="A batch can contain up to 100 images.")
            data = await upload.read(MAX_IMAGE_BYTES + 1)
            suffix = _valid_image(data, upload.filename or "")
            if total_bytes + len(data) > MAX_BATCH_BYTES:
                raise HTTPException(status_code=413, detail="A batch can contain up to 100 MB in total.")
            queued.append((upload.filename or "image", data, suffix))
            total_bytes += len(data)
        if zip_file is not None:
            archive_data = await zip_file.read(MAX_BATCH_BYTES + 1)
            if len(archive_data) > MAX_BATCH_BYTES:
                raise HTTPException(status_code=413, detail="The ZIP file must be 100 MB or smaller.")
            try:
                with zipfile.ZipFile(io.BytesIO(archive_data)) as archive:
                    for entry in archive.infolist():
                        if entry.is_dir() or Path(entry.filename).suffix.lower() not in ALLOWED_SUFFIXES:
                            continue
                        if len(queued) >= MAX_BATCH_IMAGES:
                            raise HTTPException(status_code=413, detail="A batch can contain up to 100 images.")
                        if entry.file_size > MAX_IMAGE_BYTES:
                            raise HTTPException(status_code=413, detail="Each image in a batch must be 10 MB or smaller.")
                        safe_name = PurePosixPath(entry.filename).name
                        data = archive.read(entry)
                        suffix = _valid_image(data, safe_name)
                        if total_bytes + len(data) > MAX_BATCH_BYTES:
                            raise HTTPException(status_code=413, detail="A batch can contain up to 100 MB in total.")
                        queued.append((safe_name, data, suffix))
                        total_bytes += len(data)
            except zipfile.BadZipFile as exc:
                raise HTTPException(status_code=400, detail="The ZIP file could not be opened.") from exc
        if not queued:
            raise HTTPException(status_code=400, detail="Choose one or more JPG/PNG images or a ZIP file.")
        if len(queued) > MAX_BATCH_IMAGES or total_bytes > MAX_BATCH_BYTES:
            raise HTTPException(status_code=413, detail="A batch can contain up to 100 images and 100 MB in total.")
        if app.state.inference is None:
            raise HTTPException(status_code=503, detail="Inspection models are not ready. Please contact the system administrator.")

        job_id = secrets.token_hex(12)
        JOBS[job_id] = {"status": "queued", "total": len(queued), "completed": 0, "results": [], "errors": []}
        if app.state.SessionLocal:
            try:
                with app.state.SessionLocal() as db_session:
                    db_session.add(BatchJob(
                        id=job_id,
                        username=user.username,
                        status="queued",
                        total=len(queued),
                        completed=0,
                        results_json="[]",
                        errors_json="[]",
                    ))
                    db_session.commit()
            except Exception:
                logger.exception("Could not create BatchJob record in DB")
        background_tasks.add_task(
            _process_batch,
            job_id,
            queued,
            user.username,
            batch_id,
            shift,
            app.state.SessionLocal,
            app.state.inference,
            app.state.upload_dir,
        )
        return {"job_id": job_id, "status": "queued", "total": len(queued)}

    @app.get("/api/jobs/{job_id}")
    def get_job(job_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
        job = JOBS.get(job_id)
        if job is not None:
            return {"job_id": job_id, **job}
        db_job = db.query(BatchJob).filter(BatchJob.id == job_id).first()
        if db_job is None:
            raise HTTPException(status_code=404, detail="Batch job not found.")
        return {
            "job_id": db_job.id,
            "status": db_job.status,
            "total": db_job.total,
            "completed": db_job.completed,
            "results": json.loads(db_job.results_json or "[]"),
            "errors": json.loads(db_job.errors_json or "[]"),
        }

    @app.get("/api/inspections")
    def list_inspections(
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
        defect_class: Optional[str] = None,
        verdict: Optional[str] = None,
        batch_id: Optional[str] = None,
        shift: Optional[str] = None,
        search: Optional[str] = None,
        page: int = Query(1, ge=1),
        page_size: int = Query(20, ge=1, le=100),
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ):
        query = db.query(Inspection)
        if date_from:
            query = query.filter(Inspection.created_at >= datetime.combine(date_from, time.min))
        if date_to:
            query = query.filter(Inspection.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
        if defect_class:
            query = query.filter(Inspection.predicted_class == defect_class)
        if verdict:
            query = query.filter(Inspection.verdict == verdict)
        if batch_id:
            query = query.filter(Inspection.coil_or_batch_id == batch_id)
        if shift:
            query = query.filter(Inspection.line_or_shift == shift)
        if search:
            term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    Inspection.coil_or_batch_id.ilike(term),
                    Inspection.line_or_shift.ilike(term),
                    Inspection.inspector.ilike(term),
                    Inspection.predicted_class.ilike(term),
                    Inspection.verdict.ilike(term),
                )
            )
        total = query.count()
        items = query.order_by(Inspection.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
        return {"items": [_inspection_json(item) for item in items], "total": total, "page": page, "page_size": page_size}

    @app.get("/api/inspections/{inspection_id}")
    def inspection_detail(inspection_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
        item = db.query(Inspection).filter(Inspection.id == inspection_id).first()
        if item is None:
            raise HTTPException(status_code=404, detail="Inspection not found.")
        return _inspection_json(item)

    @app.patch("/api/inspections/{inspection_id}")
    def review_inspection(
        inspection_id: int,
        update: ReviewUpdate,
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ):
        if user.role not in ("supervisor", "admin"):
            raise HTTPException(status_code=403, detail="Only a supervisor or admin can save a verdict.")
        if update.verdict not in VALID_VERDICTS:
            raise HTTPException(status_code=422, detail="Choose Accepted, Rework, or Rejected.")
        item = db.query(Inspection).filter(Inspection.id == inspection_id).first()
        if item is None:
            raise HTTPException(status_code=404, detail="Inspection not found.")
        item.verdict = update.verdict
        item.reviewer_note = update.reviewer_note
        db.commit()
        db.refresh(item)
        return _inspection_json(item)

    @app.delete("/api/inspections/{inspection_id}")
    def delete_inspection(
        inspection_id: int,
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ):
        item = _get_inspection(db, inspection_id)
        file_paths = (item.image_path, item.gradcam_path, item.annotated_path)
        predicted_class = item.predicted_class
        db.delete(item)
        db.add(
            AuditLog(
                username=user.username,
                action="delete_inspection",
                target=str(inspection_id),
                details=f"class={predicted_class}",
            )
        )
        db.commit()
        for path_str in file_paths:
            _safe_delete_storage_file(path_str, app.state.storage_dir)
        return {"status": "deleted", "id": inspection_id}

    @app.get("/api/inspections/{inspection_id}/report.csv")
    def inspection_csv(inspection_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
        item = _get_inspection(db, inspection_id)
        report_module = _report_module()
        boxes, class_ids, scores = _report_box_parts(item)
        path = report_module.generate_csv_report(
            image_path=item.image_path,
            pred_class=item.predicted_class,
            confidence=item.confidence,
            boxes=boxes,
            class_ids=class_ids,
            scores=scores,
            output_dir=str(app.state.report_dir),
        )
        return FileResponse(path, media_type="text/csv", filename=f"inspection-{inspection_id}.csv")

    @app.get("/api/inspections/{inspection_id}/report.pdf")
    def inspection_pdf(inspection_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
        item = _get_inspection(db, inspection_id)
        annotated = cv2.imread(item.annotated_path, cv2.IMREAD_COLOR) if item.annotated_path else None
        if annotated is None:
            raise HTTPException(status_code=404, detail="The annotated image for this inspection is unavailable.")
        report_module = _report_module()
        boxes, class_ids, scores = _report_box_parts(item)
        path = report_module.generate_pdf_report(
            original_path=item.image_path,
            annotated_img=annotated,
            pred_class=item.predicted_class,
            confidence=item.confidence,
            boxes=boxes,
            class_ids=class_ids,
            scores=scores,
            output_dir=str(app.state.report_dir),
        )
        return FileResponse(path, media_type="application/pdf", filename=f"inspection-{inspection_id}.pdf")

    @app.get("/api/export.csv")
    def export_csv(
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
        defect_class: Optional[str] = None,
        verdict: Optional[str] = None,
        batch_id: Optional[str] = None,
        shift: Optional[str] = None,
        search: Optional[str] = None,
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ):
        query = _apply_inspection_filters(db.query(Inspection), date_from, date_to, defect_class, verdict, batch_id, shift)
        if search:
            term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    Inspection.coil_or_batch_id.ilike(term),
                    Inspection.line_or_shift.ilike(term),
                    Inspection.inspector.ilike(term),
                    Inspection.predicted_class.ilike(term),
                    Inspection.verdict.ilike(term),
                )
            )
        output = io.StringIO()
        fields = ["id", "created_at", "inspector", "coil_or_batch_id", "line_or_shift", "predicted_class", "confidence", "num_boxes", "verdict", "reviewer_note"]
        writer = csv.DictWriter(output, fieldnames=fields)
        writer.writeheader()
        for item in query.order_by(Inspection.created_at.desc()).all():
            writer.writerow({field: getattr(item, field) for field in fields})
        return StreamingResponse(iter([output.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=inspections.csv"})

    @app.get("/api/stats")
    def stats(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
        total = db.query(func.count(Inspection.id)).scalar() or 0
        avg_conf = db.query(func.avg(Inspection.confidence)).scalar()

        # 1. Class counts using SQL GROUP BY
        class_rows = (
            db.query(Inspection.predicted_class, func.count(Inspection.id))
            .group_by(Inspection.predicted_class)
            .all()
        )
        class_counts = {cls_name: cnt for cls_name, cnt in class_rows}

        # 2. Daily counts using SQL GROUP BY on date (supports SQLite date())
        day_rows = (
            db.query(func.date(Inspection.created_at), func.count(Inspection.id))
            .group_by(func.date(Inspection.created_at))
            .order_by(func.date(Inspection.created_at).asc())
            .all()
        )
        defects_per_day = [{"date": str(d), "count": cnt} for d, cnt in day_rows if d]

        # 3. Weekly counts for last 7 days using SQL GROUP BY
        seven_days_ago = datetime.utcnow() - timedelta(days=7)
        weekly_rows = (
            db.query(Inspection.predicted_class, func.count(Inspection.id))
            .filter(Inspection.created_at >= seven_days_ago)
            .group_by(Inspection.predicted_class)
            .all()
        )
        weekly_counts = {cls_name: cnt for cls_name, cnt in weekly_rows}
        most_common_week = max(weekly_counts, key=weekly_counts.get) if weekly_counts else None

        # 4. Verdict counts using SQL GROUP BY
        verdict_counts = {value: 0 for value in VALID_VERDICTS}
        v_rows = (
            db.query(Inspection.verdict, func.count(Inspection.id))
            .filter(Inspection.verdict.isnot(None))
            .group_by(Inspection.verdict)
            .all()
        )
        for v, cnt in v_rows:
            if v in verdict_counts:
                verdict_counts[v] = cnt

        shift_rows = (
            db.query(Inspection.line_or_shift, func.count(Inspection.id))
            .filter(Inspection.line_or_shift.isnot(None))
            .filter(Inspection.line_or_shift != "")
            .group_by(Inspection.line_or_shift)
            .all()
        )
        shift_counts = {shift_name: cnt for shift_name, cnt in shift_rows}

        defect_count = sum(cnt for cls_name, cnt in class_counts.items() if cls_name != "No_Defect")
        return {
            "total_inspected": total,
            "average_confidence": float(avg_conf) if avg_conf is not None else None,
            "defect_rate": (defect_count / total) if total else 0,
            "most_common_defect_this_week": most_common_week,
            "most_common_defect_count_this_week": weekly_counts.get(most_common_week, 0) if most_common_week else 0,
            "class_counts": class_counts,
            "shift_counts": shift_counts,
            "defects_per_day": defects_per_day,
            "verdict_counts": verdict_counts,
            "verdict_ratios": {key: (value / total if total else 0) for key, value in verdict_counts.items()},
        }

    app.include_router(extras_router)

    @app.get("/api/model-info")
    def model_info(user: User = Depends(get_current_user)):
        metrics_path = Path(__file__).resolve().parent / "model_metrics.json"
        try:
            metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            logger.exception("Could not read model metrics file")
            raise HTTPException(status_code=500, detail="Model evaluation information could not be loaded.") from exc
        return {
            "classifier_filename": Path(os.getenv("CLASSIFIER_WEIGHTS", CLASSIFIER_DEFAULT)).name,
            "detector_filename": Path(os.getenv("DETECTOR_WEIGHTS", DETECTOR_DEFAULT)).name,
            "dataset": "NEU-DET",
            "metrics": metrics,
        }

    return app


def _cuda_available() -> bool:
    import torch

    return torch.cuda.is_available()


def _get_inspection(db: Session, inspection_id: int) -> Inspection:
    item = db.query(Inspection).filter(Inspection.id == inspection_id).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Inspection not found.")
    return item


def _safe_delete_storage_file(path_str: Optional[str], storage_dir: Path) -> None:
    if not path_str:
        return
    try:
        storage_root = storage_dir.resolve()
        candidate = Path(path_str).resolve()
        if candidate.is_relative_to(storage_root) and candidate.is_file():
            candidate.unlink()
    except OSError:
        logger.warning("Could not remove stored file during inspection delete: %s", path_str)


def _report_module():
    from src import report

    return report


def _report_box_parts(item: Inspection):
    boxes = json.loads(item.boxes_json or "[]")
    return (
        [box["xyxy"] for box in boxes],
        [int(box["class_id"]) for box in boxes],
        [float(box["confidence"]) for box in boxes],
    )


def _apply_inspection_filters(query, date_from, date_to, defect_class, verdict, batch_id, shift):
    if date_from:
        query = query.filter(Inspection.created_at >= datetime.combine(date_from, time.min))
    if date_to:
        query = query.filter(Inspection.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    if defect_class:
        query = query.filter(Inspection.predicted_class == defect_class)
    if verdict:
        query = query.filter(Inspection.verdict == verdict)
    if batch_id:
        query = query.filter(Inspection.coil_or_batch_id == batch_id)
    if shift:
        query = query.filter(Inspection.line_or_shift == shift)
    return query


def _process_batch(job_id, queued, username, batch_id, shift, session_local, runner, upload_dir):
    job = JOBS[job_id]
    job["status"] = "processing"
    db = session_local()
    try:
        db_job = db.query(BatchJob).filter(BatchJob.id == job_id).first()
        if db_job:
            db_job.status = "processing"
            db.commit()
        user = db.query(User).filter(User.username == username).first()
        if user is None:
            raise RuntimeError("The batch inspector account no longer exists.")
        for filename, data, suffix in queued:
            try:
                path = _save_upload(data, suffix, upload_dir)
                item = _persist_result(db, runner, path, user, batch_id, shift, None)
                job["results"].append(_inspection_json(item))
            except Exception as exc:
                logger.exception("Batch item failed: %s", filename)
                job["errors"].append({"filename": filename, "message": str(exc)})
            finally:
                job["completed"] += 1
        job["status"] = "completed"
    except Exception as exc:
        logger.exception("Batch job failed")
        job["status"] = "failed"
        job["errors"].append({"message": str(exc)})
    finally:
        try:
            db_job = db.query(BatchJob).filter(BatchJob.id == job_id).first()
            if db_job:
                db_job.status = job["status"]
                db_job.completed = job["completed"]
                db_job.results_json = json.dumps(job["results"])
                db_job.errors_json = json.dumps(job["errors"])
                db.commit()
        except Exception:
            logger.exception("Failed to persist BatchJob to database")
        db.close()


app = create_app()
