from datetime import date

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_patient
from app.models import Child, User
from app.schemas import ChildCreate, ChildOut

router = APIRouter(prefix="/children", tags=["children"])


def age_years(dob: date, today: date | None = None) -> int:
    today = today or date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def to_out(child: Child) -> ChildOut:
    return ChildOut(
        id=child.id,
        name=child.name,
        date_of_birth=child.date_of_birth,
        age_years=age_years(child.date_of_birth),
    )


@router.post("", response_model=ChildOut, status_code=status.HTTP_201_CREATED)
def create_child(body: ChildCreate, user: User = Depends(require_patient), db: Session = Depends(get_db)) -> ChildOut:
    child = Child(patient_id=user.id, name=body.name, date_of_birth=body.date_of_birth)
    db.add(child)
    db.commit()
    db.refresh(child)
    return to_out(child)


@router.get("", response_model=list[ChildOut])
def list_children(user: User = Depends(require_patient), db: Session = Depends(get_db)) -> list[ChildOut]:
    children = db.scalars(select(Child).where(Child.patient_id == user.id).order_by(Child.id))
    return [to_out(c) for c in children]
