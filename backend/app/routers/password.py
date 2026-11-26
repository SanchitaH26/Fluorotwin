from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import PasswordReset, User
from app.schemas import ForgotPasswordRequest, ResetPasswordRequest
from app.security import generate_reset_code, hash_password, hash_reset_code

router = APIRouter(prefix="/auth", tags=["auth"])

MAX_ATTEMPTS = 5
GENERIC_MESSAGE = "If that email is registered, a reset code has been sent."


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _deliver_code(email: str, code: str) -> None:
    # Email delivery is not configured yet. In development the code is printed to the backend window.
    # Set FLUOROTWIN_DEV_PRINT_RESET_CODES=false once an email sender is added.
    if settings.dev_print_reset_codes:
        print(f"[FluoroTwin dev] Password reset code for {email}: {code} (valid {settings.reset_code_minutes} min)")


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(body: ForgotPasswordRequest, db: Session = Depends(get_db)) -> dict:
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if user is not None:
        db.execute(update(PasswordReset).where(PasswordReset.user_id == user.id).values(used=True))
        code = generate_reset_code()
        db.add(
            PasswordReset(
                user_id=user.id,
                code_hash=hash_reset_code(code),
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.reset_code_minutes),
            )
        )
        db.commit()
        _deliver_code(user.email, code)
    # Same reply whether or not the email exists, so the endpoint can't be used to find accounts.
    return {"message": GENERIC_MESSAGE}


@router.post("/reset-password")
def reset_password(body: ResetPasswordRequest, db: Session = Depends(get_db)) -> dict:
    invalid = HTTPException(status.HTTP_400_BAD_REQUEST, "The code is invalid or has expired. Request a new code.")
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if user is None:
        raise invalid

    reset = db.scalar(
        select(PasswordReset)
        .where(PasswordReset.user_id == user.id, PasswordReset.used.is_(False))
        .order_by(PasswordReset.id.desc())
    )
    if reset is None or _aware(reset.expires_at) < datetime.now(timezone.utc) or reset.attempts >= MAX_ATTEMPTS:
        raise invalid

    if reset.code_hash != hash_reset_code(body.code):
        reset.attempts += 1
        db.commit()
        raise invalid

    reset.used = True
    user.password_hash = hash_password(body.new_password)
    db.execute(update(PasswordReset).where(PasswordReset.user_id == user.id).values(used=True))
    db.commit()
    return {"message": "Your password has been reset. Sign in with the new password."}
