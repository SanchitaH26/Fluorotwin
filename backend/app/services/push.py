import logging
import re

import httpx
from sqlalchemy import delete, select

from app.config import settings
from app.database import SessionLocal
from app.models import Device

logger = logging.getLogger("fluorotwin.push")

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
EXPO_TOKEN_PATTERN = re.compile(r"^Expo(nent)?PushToken\[[^\]\s]+\]$")
BATCH_SIZE = 100


def is_expo_token(token: str) -> bool:
    return bool(EXPO_TOKEN_PATTERN.match(token))


def send_expo(messages: list[dict]) -> list[dict]:
    """Sends one batch and returns Expo's per-message tickets. Never logs message content."""
    tickets: list[dict] = []
    for start in range(0, len(messages), BATCH_SIZE):
        batch = messages[start : start + BATCH_SIZE]
        try:
            response = httpx.post(
                EXPO_PUSH_URL,
                json=batch,
                headers={"Accept": "application/json", "Content-Type": "application/json"},
                timeout=10,
            )
            response.raise_for_status()
            tickets.extend(response.json().get("data", []))
        except (httpx.HTTPError, ValueError):
            logger.warning("Expo push batch failed (%d messages)", len(batch))
    return tickets


def notify_user(user_id: int, title: str, body: str, data: dict) -> None:
    """Background task. Sends a push to every device the user has registered."""
    if not settings.push_enabled:
        return
    with SessionLocal() as db:
        devices = list(db.scalars(select(Device).where(Device.user_id == user_id)))
        if not devices:
            return
        messages = [
            {"to": d.token, "title": title, "body": body, "data": data, "sound": "default"} for d in devices
        ]
        tickets = send_expo(messages)

        dead = [
            messages[i]["to"]
            for i, ticket in enumerate(tickets)
            if ticket.get("status") == "error"
            and ticket.get("details", {}).get("error") == "DeviceNotRegistered"
        ]
        if dead:
            db.execute(delete(Device).where(Device.token.in_(dead)))
            db.commit()
