import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status

from app.database import SessionLocal
from app.models import User
from app.security import decode_access_token
from app.services.events import hub

router = APIRouter(tags=["realtime"])

AUTH_TIMEOUT_SECONDS = 10


def _user_id_from_token(token: str) -> int | None:
    try:
        user_id = int(decode_access_token(token)["sub"])
    except Exception:
        return None
    with SessionLocal() as db:
        return user_id if db.get(User, user_id) is not None else None


async def _authenticate(websocket: WebSocket) -> int | None:
    # The token travels in the first message, not the URL, so it never reaches access logs.
    try:
        message = await asyncio.wait_for(websocket.receive_json(), timeout=AUTH_TIMEOUT_SECONDS)
    except (asyncio.TimeoutError, WebSocketDisconnect, ValueError, RuntimeError):
        return None
    if not isinstance(message, dict) or message.get("type") != "auth":
        return None
    return _user_id_from_token(str(message.get("token", "")))


@router.websocket("/ws")
async def realtime(websocket: WebSocket) -> None:
    await websocket.accept()
    user_id = await _authenticate(websocket)
    if user_id is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    sub = hub.subscribe(user_id, asyncio.get_running_loop())

    async def pump() -> None:
        await websocket.send_json({"type": "connected"})
        while True:
            event = await sub.queue.get()
            await websocket.send_json(event)

    async def listen() -> None:
        # Client messages after auth are ignored. Reading here lets us notice a disconnect.
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                return

    tasks = [asyncio.create_task(pump()), asyncio.create_task(listen())]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    except WebSocketDisconnect:
        pass
    finally:
        for task in tasks:
            task.cancel()
        hub.unsubscribe(user_id, sub)
