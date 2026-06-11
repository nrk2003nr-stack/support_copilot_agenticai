from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from auth.models import User, UserRole
from auth.schemas import UserOut
from core.config import settings
from core.database import get_db
from core.security import hash_password, require_role
from tickets.models import Ticket
from services.proactive import detect_patterns

admin_router = APIRouter(prefix="/admin", tags=["admin"])


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str
    password: str
    role: UserRole = UserRole.agent


class UserUpdate(BaseModel):
    full_name: str | None = None
    role: UserRole | None = None
    is_active: bool | None = None


@admin_router.get("/users", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), _=Depends(require_role("admin"))):
    return db.query(User).order_by(User.created_at.desc()).all()


@admin_router.post("/users", response_model=UserOut, status_code=201)
def create_user(req: UserCreate, db: Session = Depends(get_db), _=Depends(require_role("admin"))):
    if db.query(User).filter(User.email == req.email).first():
        raise HTTPException(status_code=400, detail="Email already exists")
    user = User(
        email=req.email,
        full_name=req.full_name,
        hashed_password=hash_password(req.password),
        role=req.role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@admin_router.patch("/users/{user_id}", response_model=UserOut)
def update_user(user_id: int, req: UserUpdate, db: Session = Depends(get_db), _=Depends(require_role("admin"))):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    for key, value in req.model_dump(exclude_unset=True).items():
        setattr(user, key, value)
    db.commit()
    db.refresh(user)
    return user


@admin_router.get("/dashboard")
def dashboard(db: Session = Depends(get_db), _=Depends(require_role("admin"))):
    return {
        "users": db.query(User).count(),
        "active_users": db.query(User).filter(User.is_active == True).count(),
        "tickets": db.query(Ticket).count(),
    }


@admin_router.get("/config")
def config(_=Depends(require_role("admin"))):
    return {
        "features": {
            "openai": bool(settings.OPENAI_API_KEY),
            "mock_channels": True,
            "voice_upload": True,
            "vision_upload": True,
            "kb_review_required": True,
        },
        "sla_hours": {"urgent": 4, "high": 12, "medium": 24, "low": 72},
    }


@admin_router.get("/alerts")
def proactive_alerts(db: Session = Depends(get_db), _=Depends(require_role("admin"))):
    alerts = detect_patterns(db)
    return {
        "alerts": alerts,
        "alert_count": len(alerts),
        "has_critical": any(a.get("severity") == "high" for a in alerts),
    }
