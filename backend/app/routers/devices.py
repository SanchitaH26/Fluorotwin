from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import Device, User
from app.services.push import is_expo_token

router = APIRouter(prefix="/devices", tags=["devices"])


class DeviceIn(BaseModel):
    token: str = Field(min_length=10, max_length=255)
    platform: str = Field(pattern="^(android|ios)$")

    @field_validator("token")
    @classmethod
    def check_expo_token(cls, value: str) -> str:
        if not is_expo_token(value):
            raise ValueError("token must be an Expo push token")
        return value


class TokenIn(BaseModel):
    token: str = Field(min_length=10, max_length=255)


@router.post("", status_code=status.HTTP_204_NO_CONTENT)
def register_device(body: DeviceIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    device = db.scalar(select(Device).where(Device.token == body.token))
    if device is None:
        db.add(Device(user_id=user.id, token=body.token, platform=body.platform))
    else:
        device.user_id = user.id
        device.platform = body.platform
    db.commit()


@router.post("/unregister", status_code=status.HTTP_204_NO_CONTENT)
def unregister_device(body: TokenIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    result = db.execute(delete(Device).where(Device.token == body.token, Device.user_id == user.id))
    db.commit()
    if result.rowcount == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Device not registered to this user")
