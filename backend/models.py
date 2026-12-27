from datetime import datetime

from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text

from .db import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(80), unique=True, nullable=False, index=True)
    password_hash = Column(String(200), nullable=False)
    role = Column(String(20), nullable=False)


class Inspection(Base):
    __tablename__ = "inspections"

    id = Column(Integer, primary_key=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    inspector = Column(String(80), ForeignKey("users.username"), nullable=False)
    coil_or_batch_id = Column(String(120), nullable=True, index=True)
    line_or_shift = Column(String(120), nullable=True, index=True)
    image_path = Column(String(500), nullable=False)
    predicted_class = Column(String(80), nullable=False, index=True)
    confidence = Column(Float, nullable=False)
    is_ambiguous = Column(Integer, default=0, nullable=True)
    uncertainty_warning = Column(String(500), nullable=True)
    num_boxes = Column(Integer, nullable=False, default=0)
    boxes_json = Column(Text, nullable=False, default="[]")
    gradcam_path = Column(String(500), nullable=True)
    annotated_path = Column(String(500), nullable=True)
    verdict = Column(String(20), nullable=True, index=True)
    reviewer_note = Column(Text, nullable=True)
    model_versions = Column(String(500), nullable=False, default="")
    inspection_note = Column(Text, nullable=True)


class BatchJob(Base):
    __tablename__ = "batch_jobs"

    id = Column(String(32), primary_key=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    username = Column(String(80), nullable=False)
    status = Column(String(20), nullable=False, default="queued")
    total = Column(Integer, nullable=False, default=0)
    completed = Column(Integer, nullable=False, default=0)
    results_json = Column(Text, nullable=False, default="[]")
    errors_json = Column(Text, nullable=False, default="[]")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    username = Column(String(80), nullable=False, index=True)
    action = Column(String(80), nullable=False)
    target = Column(String(120), nullable=True)
    details = Column(Text, nullable=True)


class AppSetting(Base):
    __tablename__ = "app_settings"

    key = Column(String(80), primary_key=True)
    value = Column(String(500), nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class DemoRequest(Base):
    __tablename__ = "demo_requests"

    id = Column(Integer, primary_key=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    name = Column(String(120), nullable=False)
    mill_name = Column(String(160), nullable=True)
    email = Column(String(160), nullable=False)
    phone = Column(String(60), nullable=True)
    message = Column(Text, nullable=True)

