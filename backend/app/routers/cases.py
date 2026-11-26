from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.deps import get_current_user, require_doctor, require_patient
from app.models import (
    CASE_PENDING,
    CASE_RESPONDED,
    CASE_SEEN,
    ROLE_DOCTOR,
    Case,
    Child,
    DoctorResponse,
    User,
)
from app.routers.children import age_years
from app.schemas import AIResult, CaseOut, DoctorResponseOut, HabitAnswers, ResponseCreate, SuggestionOut
from app.services import inference_service
from app.services.ai_suggestions import WARNING, generate_for_case, pending_row
from app.services.events import hub
from app.services.push import notify_user
from app.storage import InvalidImage, open_image, save_image

router = APIRouter(prefix="/cases", tags=["cases"])


def suggestion_out(row) -> SuggestionOut:
    fields = {"status": row.status, "message": row.message, "warning": WARNING}
    if row.content:
        fields.update(row.content)
    return SuggestionOut(**fields)


def to_out(case: Case, viewer: User) -> CaseOut:
    # Only the patient sees the AI care suggestions. Doctors see the screening result as before.
    suggestion = None
    if viewer.id == case.patient_id and case.suggestion is not None:
        suggestion = suggestion_out(case.suggestion)
    habit = HabitAnswers(**case.habit_answers) if case.habit_answers else None
    response = DoctorResponseOut.model_validate(case.response) if case.response else None
    return CaseOut(
        id=case.id,
        status=case.status,
        created_at=case.created_at,
        child_id=case.child_id,
        child_name=case.child.name,
        child_age_years=age_years(case.child.date_of_birth),
        patient_name=case.patient.full_name,
        doctor_id=case.doctor_id,
        patient_note=case.patient_note,
        habit_answers=habit,
        ai_result=AIResult.model_validate(case.ai_result),
        response=response,
        suggestion=suggestion,
    )


def load_case_for(user: User, case_id: int, db: Session) -> Case:
    case = db.get(Case, case_id)
    if case is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Case not found")
    if user.id not in (case.patient_id, case.doctor_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed to access this case")
    return case


@router.post("", response_model=CaseOut, status_code=status.HTTP_201_CREATED)
def create_case(
    background_tasks: BackgroundTasks,
    image: UploadFile = File(...),
    child_id: int = Form(...),
    doctor_id: int = Form(...),
    patient_note: str | None = Form(default=None, max_length=2000),
    drinking_water_source: str | None = Form(default=None),
    sugary_drink_frequency: str | None = Form(default=None),
    carbonated_drink_frequency: str | None = Form(default=None),
    user: User = Depends(require_patient),
    db: Session = Depends(get_db),
) -> CaseOut:
    child = db.get(Child, child_id)
    if child is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Child not found")
    if child.patient_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Child does not belong to you")

    doctor = db.get(User, doctor_id)
    if doctor is None or doctor.role != ROLE_DOCTOR:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Doctor not found")

    try:
        habit = HabitAnswers(
            drinking_water_source=drinking_water_source,
            sugary_drink_frequency=sugary_drink_frequency,
            carbonated_drink_frequency=carbonated_drink_frequency,
        )
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Invalid habit answer") from exc
    habit_dict = habit.model_dump(exclude_none=True) or None

    try:
        pil = open_image(image.file.read())
    except InvalidImage as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc

    ai_result = inference_service.run(pil)
    filename = save_image(pil)

    case = Case(
        patient_id=user.id,
        doctor_id=doctor.id,
        child_id=child.id,
        image_path=filename,
        patient_note=patient_note or None,
        ai_result=ai_result,
        habit_answers=habit_dict,
        status=CASE_PENDING,
    )
    db.add(case)
    db.flush()
    db.add(pending_row(case.id))
    db.commit()
    db.refresh(case)

    hub.publish(doctor.id, {"type": "new_case", "case_id": case.id})
    background_tasks.add_task(generate_for_case, case.id)
    background_tasks.add_task(
        notify_user,
        doctor.id,
        "New case received",
        "Open FluoroTwin to review it.",
        {"type": "new_case", "case_id": case.id},
    )
    return to_out(case, user)


@router.get("", response_model=list[CaseOut])
def list_cases(
    status_filter: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CaseOut]:
    stmt = select(Case).order_by(Case.created_at.desc())
    if user.role == ROLE_DOCTOR:
        stmt = stmt.where(Case.doctor_id == user.id)
    else:
        stmt = stmt.where(Case.patient_id == user.id)
    if status_filter:
        stmt = stmt.where(Case.status == status_filter)
    return [to_out(c, user) for c in db.scalars(stmt)]


@router.get("/{case_id}", response_model=CaseOut)
def get_case(case_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> CaseOut:
    case = load_case_for(user, case_id, db)
    if user.role == ROLE_DOCTOR and case.status == CASE_PENDING:
        case.status = CASE_SEEN
        db.commit()
    return to_out(case, user)


@router.get("/{case_id}/image")
def get_case_image(case_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> FileResponse:
    case = load_case_for(user, case_id, db)
    return FileResponse(
        settings.upload_dir / case.image_path,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, no-store"},
    )


@router.post("/{case_id}/response", response_model=CaseOut, status_code=status.HTTP_201_CREATED)
def respond_to_case(
    case_id: int,
    body: ResponseCreate,
    background_tasks: BackgroundTasks,
    user: User = Depends(require_doctor),
    db: Session = Depends(get_db),
) -> CaseOut:
    case = db.get(Case, case_id)
    if case is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Case not found")
    if case.doctor_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Case is not assigned to you")
    if case.response is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Case already has a response")

    db.add(
        DoctorResponse(
            case_id=case.id,
            doctor_id=user.id,
            response_type=body.response_type,
            message=body.message,
            followup_note=body.followup_note or None,
            created_at=datetime.now(timezone.utc),
        )
    )
    case.status = CASE_RESPONDED
    db.commit()
    db.refresh(case)

    hub.publish(case.patient_id, {"type": "case_responded", "case_id": case.id})
    name = user.full_name.strip()
    doctor_label = name if name.lower().startswith(("dr ", "dr.")) else f"Dr. {name}"
    background_tasks.add_task(
        notify_user,
        case.patient_id,
        "FluoroTwin",
        f"{doctor_label} responded to your case.",
        {"type": "case_responded", "case_id": case.id},
    )
    return to_out(case, user)
