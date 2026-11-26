from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_patient
from app.models import ROLE_DOCTOR, DoctorProfile, User
from app.schemas import DoctorListItem

router = APIRouter(prefix="/doctors", tags=["doctors"])


@router.get("", response_model=list[DoctorListItem])
def list_doctors(
    q: str | None = Query(default=None, max_length=120),
    _: User = Depends(require_patient),
    db: Session = Depends(get_db),
) -> list[DoctorListItem]:
    stmt = (
        select(User, DoctorProfile)
        .join(DoctorProfile, DoctorProfile.user_id == User.id)
        .where(User.role == ROLE_DOCTOR)
        .order_by(User.full_name)
    )
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(
            User.full_name.ilike(like)
            | DoctorProfile.clinic_name.ilike(like)
            | DoctorProfile.specialization.ilike(like)
        )
    return [
        DoctorListItem(id=u.id, full_name=u.full_name, clinic_name=p.clinic_name, specialization=p.specialization)
        for u, p in db.execute(stmt).all()
    ]
