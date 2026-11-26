import asyncio
from contextlib import contextmanager

import pytest
from starlette.websockets import WebSocketDisconnect

from app.database import SessionLocal
from app.models import Device
from app.services import push
from app.services.events import hub
from tests.conftest import DOCTOR, PATIENT, auth
from tests.test_cases import upload

EXPO_TOKEN = "ExponentPushToken[abc123XYZ]"
OTHER_DOCTOR = {**DOCTOR, "email": "doc3@example.com", "licence_number": "LIC-777"}


@pytest.fixture
def sent(monkeypatch):
    """Captures Expo push messages instead of calling the network."""
    messages: list[dict] = []

    def fake_send(batch):
        messages.extend(batch)
        return [{"status": "ok"} for _ in batch]

    monkeypatch.setattr(push, "send_expo", fake_send)
    return messages


@pytest.fixture
def people(client):
    doctor = client.post("/auth/register", json=DOCTOR).json()
    patient = client.post("/auth/register", json=PATIENT).json()
    other = client.post("/auth/register", json=OTHER_DOCTOR).json()
    child = client.post(
        "/children",
        json={"name": "Asha", "date_of_birth": "2019-03-01"},
        headers=auth(patient["access_token"]),
    ).json()
    return {
        "doctor_token": doctor["access_token"],
        "doctor_id": doctor["user"]["id"],
        "patient_token": patient["access_token"],
        "other_token": other["access_token"],
        "child_id": child["id"],
    }


@contextmanager
def _connect(client, token):
    with client.websocket_connect("/ws") as session:
        session.send_json({"type": "auth", "token": token})
        yield session


def test_ws_rejects_bad_token_and_wrong_first_message(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "auth", "token": "not-a-jwt"})
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "hello"})
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()


def test_token_is_not_in_url(client, people):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "auth", "token": people["doctor_token"]})
        assert ws.receive_json() == {"type": "connected"}


def test_new_case_reaches_assigned_doctor(client, people):
    with _connect(client, people["doctor_token"]) as session:
        assert session.receive_json() == {"type": "connected"}
        r = upload(client, people["patient_token"], people["child_id"], people["doctor_id"], image="early.jpeg")
        assert r.status_code == 201
        event = session.receive_json()
        assert event == {"type": "new_case", "case_id": r.json()["id"]}


def test_case_responded_reaches_patient(client, people):
    r = upload(client, people["patient_token"], people["child_id"], people["doctor_id"])
    case_id = r.json()["id"]
    with _connect(client, people["patient_token"]) as session:
        session.receive_json()
        client.post(
            f"/cases/{case_id}/response",
            json={"response_type": "advice", "message": "Brush twice daily."},
            headers=auth(people["doctor_token"]),
        )
        assert session.receive_json() == {"type": "case_responded", "case_id": case_id}


def test_hub_delivers_only_to_target_user():
    async def run():
        loop = asyncio.get_running_loop()
        a = hub.subscribe(101, loop)
        b = hub.subscribe(202, loop)
        try:
            hub.publish(101, {"type": "new_case", "case_id": 1})
            await asyncio.sleep(0)
            assert a.queue.qsize() == 1
            assert b.queue.qsize() == 0
        finally:
            hub.unsubscribe(101, a)
            hub.unsubscribe(202, b)

    asyncio.run(run())


def test_register_device_requires_expo_token_format(client, people):
    headers = auth(people["doctor_token"])
    bad = client.post("/devices", json={"token": "not-an-expo-token", "platform": "android"}, headers=headers)
    assert bad.status_code == 422
    good = client.post("/devices", json={"token": EXPO_TOKEN, "platform": "android"}, headers=headers)
    assert good.status_code == 204


def test_device_endpoints_require_auth(client):
    assert client.post("/devices", json={"token": EXPO_TOKEN, "platform": "android"}).status_code == 401


def test_unregister_only_own_device(client, people):
    client.post("/devices", json={"token": EXPO_TOKEN, "platform": "android"}, headers=auth(people["doctor_token"]))
    other = client.post("/devices/unregister", json={"token": EXPO_TOKEN}, headers=auth(people["other_token"]))
    assert other.status_code == 404
    own = client.post("/devices/unregister", json={"token": EXPO_TOKEN}, headers=auth(people["doctor_token"]))
    assert own.status_code == 204


def test_new_case_push_goes_to_doctor_without_patient_name(client, people, sent):
    client.post("/devices", json={"token": EXPO_TOKEN, "platform": "android"}, headers=auth(people["doctor_token"]))
    upload(client, people["patient_token"], people["child_id"], people["doctor_id"])

    assert len(sent) == 1
    message = sent[0]
    assert message["to"] == EXPO_TOKEN
    assert message["data"]["type"] == "new_case"
    text = f"{message['title']} {message['body']}"
    assert "Parent" not in text and "Asha" not in text


def test_response_push_goes_to_patient(client, people, sent):
    client.post("/devices", json={"token": "ExponentPushToken[patient1]", "platform": "android"}, headers=auth(people["patient_token"]))
    case_id = upload(client, people["patient_token"], people["child_id"], people["doctor_id"]).json()["id"]
    sent.clear()
    client.post(
        f"/cases/{case_id}/response",
        json={"response_type": "advice", "message": "Brush twice daily."},
        headers=auth(people["doctor_token"]),
    )
    assert len(sent) == 1
    assert sent[0]["to"] == "ExponentPushToken[patient1]"
    assert sent[0]["body"] == "Dr Two responded to your case."
    assert sent[0]["data"] == {"type": "case_responded", "case_id": case_id}


def test_dead_device_token_is_removed(client, people, monkeypatch):
    client.post("/devices", json={"token": EXPO_TOKEN, "platform": "android"}, headers=auth(people["doctor_token"]))
    monkeypatch.setattr(
        push,
        "send_expo",
        lambda batch: [{"status": "error", "details": {"error": "DeviceNotRegistered"}} for _ in batch],
    )
    upload(client, people["patient_token"], people["child_id"], people["doctor_id"])
    with SessionLocal() as db:
        assert db.query(Device).filter(Device.token == EXPO_TOKEN).count() == 0


def test_push_disabled_sends_nothing(client, people, sent, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "push_enabled", False)
    client.post("/devices", json={"token": EXPO_TOKEN, "platform": "android"}, headers=auth(people["doctor_token"]))
    upload(client, people["patient_token"], people["child_id"], people["doctor_id"])
    assert sent == []
