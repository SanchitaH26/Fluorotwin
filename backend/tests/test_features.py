from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app.config import settings
from app.database import SessionLocal
from app.models import PasswordReset, User
from app.routers import password as password_router
from app.services import ai_suggestions
from tests.conftest import DOCTOR, PATIENT, auth
from tests.test_cases import upload

NEW_PASSWORD = "Brand-New-Pass2"


@pytest.fixture
def codes(monkeypatch):
    """Captures reset codes instead of printing them."""
    sent: dict[str, str] = {}

    def capture(email, code):
        sent[email] = code

    monkeypatch.setattr(password_router, "_deliver_code", capture)
    return sent


@pytest.fixture
def people(client):
    doctor = client.post("/auth/register", json=DOCTOR).json()
    patient = client.post("/auth/register", json=PATIENT).json()
    child = client.post(
        "/children",
        json={"name": "Asha", "date_of_birth": "2019-03-01"},
        headers=auth(patient["access_token"]),
    ).json()
    return {
        "doctor_token": doctor["access_token"],
        "doctor_id": doctor["user"]["id"],
        "patient_token": patient["access_token"],
        "child_id": child["id"],
    }


# ── Password rules ────────────────────────────────────────────────────────────

@pytest.mark.parametrize(
    "password, missing",
    [
        ("Short1!", "at least 8 characters"),
        ("alllowercase1!", "an uppercase letter"),
        ("ALLUPPERCASE1!", "a lowercase letter"),
        ("NoNumbersHere!", "a number"),
        ("NoSymbols1234", "a symbol"),
    ],
)
def test_register_rejects_weak_password(client, password, missing):
    r = client.post("/auth/register", json={**PATIENT, "password": password})
    assert r.status_code == 422
    assert missing in r.text


def test_register_accepts_strong_password(client):
    assert client.post("/auth/register", json={**PATIENT, "password": NEW_PASSWORD}).status_code == 201


# ── Forgot / reset password ──────────────────────────────────────────────────

def test_forgot_password_reply_is_same_for_unknown_email(client, codes):
    known = client.post("/auth/forgot-password", json={"email": PATIENT["email"]})
    client.post("/auth/register", json=PATIENT)
    known = client.post("/auth/forgot-password", json={"email": PATIENT["email"]})
    unknown = client.post("/auth/forgot-password", json={"email": "nobody@example.com"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert "nobody@example.com" not in codes


def test_reset_password_full_flow(client, codes):
    client.post("/auth/register", json=PATIENT)
    client.post("/auth/forgot-password", json={"email": PATIENT["email"]})
    code = codes[PATIENT["email"]]

    wrong = "000000" if code != "000000" else "111111"
    assert client.post("/auth/reset-password", json={"email": PATIENT["email"], "code": wrong, "new_password": NEW_PASSWORD}).status_code == 400

    ok = client.post("/auth/reset-password", json={"email": PATIENT["email"], "code": code, "new_password": NEW_PASSWORD})
    assert ok.status_code == 200

    assert client.post("/auth/login", json={"email": PATIENT["email"], "password": NEW_PASSWORD}).status_code == 200
    assert client.post("/auth/login", json={"email": PATIENT["email"], "password": PATIENT["password"]}).status_code == 401
    # A used code can't be reused.
    again = client.post("/auth/reset-password", json={"email": PATIENT["email"], "code": code, "new_password": "Another-Pass3"})
    assert again.status_code == 400


def test_reset_rejects_weak_new_password(client, codes):
    client.post("/auth/register", json=PATIENT)
    client.post("/auth/forgot-password", json={"email": PATIENT["email"]})
    r = client.post("/auth/reset-password", json={"email": PATIENT["email"], "code": codes[PATIENT["email"]], "new_password": "weakpass"})
    assert r.status_code == 422


def test_reset_code_expires(client, codes):
    client.post("/auth/register", json=PATIENT)
    client.post("/auth/forgot-password", json={"email": PATIENT["email"]})
    with SessionLocal() as db:
        row = db.query(PasswordReset).one()
        row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
    r = client.post("/auth/reset-password", json={"email": PATIENT["email"], "code": codes[PATIENT["email"]], "new_password": NEW_PASSWORD})
    assert r.status_code == 400


def test_reset_code_locks_after_five_wrong_tries(client, codes):
    client.post("/auth/register", json=PATIENT)
    client.post("/auth/forgot-password", json={"email": PATIENT["email"]})
    code = codes[PATIENT["email"]]
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        client.post("/auth/reset-password", json={"email": PATIENT["email"], "code": wrong, "new_password": NEW_PASSWORD})
    # Even the right code is refused now.
    r = client.post("/auth/reset-password", json={"email": PATIENT["email"], "code": code, "new_password": NEW_PASSWORD})
    assert r.status_code == 400


def test_new_request_invalidates_old_code(client, codes):
    client.post("/auth/register", json=PATIENT)
    client.post("/auth/forgot-password", json={"email": PATIENT["email"]})
    old = codes[PATIENT["email"]]
    client.post("/auth/forgot-password", json={"email": PATIENT["email"]})
    new = codes[PATIENT["email"]]
    if old != new:
        assert client.post("/auth/reset-password", json={"email": PATIENT["email"], "code": old, "new_password": NEW_PASSWORD}).status_code == 400
    assert client.post("/auth/reset-password", json={"email": PATIENT["email"], "code": new, "new_password": NEW_PASSWORD}).status_code == 200


# ── AI care suggestions ──────────────────────────────────────────────────────

SAMPLE = {
    "summary": "Early signs of tooth decay were detected. Simple daily habits can help.",
    "daily_care": ["Brush twice a day with fluoride toothpaste."],
    "precautions": ["Limit sugary and fizzy drinks."],
    "improvement_steps": ["Drink water after meals."],
    "recovery_plan": ["Book a check-up in the next few months."],
    "when_to_see_dentist": "If the tooth hurts or looks darker.",
}


@pytest.fixture
def groq_on(monkeypatch):
    sent: list[str] = []

    def fake(user_message):
        sent.append(user_message)
        return dict(SAMPLE)

    monkeypatch.setattr(settings, "groq_api_key", "test-key")
    monkeypatch.setattr(ai_suggestions, "call_groq", fake)
    return sent


def test_suggestion_is_ready_for_patient_and_hidden_from_doctor(client, people, groq_on):
    r = upload(client, people["patient_token"], people["child_id"], people["doctor_id"], image="early.jpeg", drinking_water_source="borewell")
    case_id = r.json()["id"]

    patient_view = client.get(f"/cases/{case_id}", headers=auth(people["patient_token"])).json()["suggestion"]
    assert patient_view["status"] == "ready"
    assert patient_view["daily_care"] == SAMPLE["daily_care"]
    assert "not a dentist's diagnosis" in patient_view["warning"]

    doctor_view = client.get(f"/cases/{case_id}", headers=auth(people["doctor_token"])).json()
    assert doctor_view["suggestion"] is None


def test_suggestion_prompt_has_no_name_note_or_photo(client, people, groq_on):
    upload(client, people["patient_token"], people["child_id"], people["doctor_id"], patient_note="secret note xyz")
    message = groq_on[0]
    assert "Asha" not in message
    assert "Parent One" not in message
    assert "secret note xyz" not in message
    assert "early" in message or "advanced" in message or "healthy" in message


def test_suggestion_unavailable_when_groq_fails(client, people, monkeypatch):
    monkeypatch.setattr(settings, "groq_api_key", "test-key")

    def boom(_):
        raise httpx.ConnectError("no network")

    monkeypatch.setattr(ai_suggestions, "call_groq", boom)
    case_id = upload(client, people["patient_token"], people["child_id"], people["doctor_id"]).json()["id"]
    s = client.get(f"/cases/{case_id}", headers=auth(people["patient_token"])).json()["suggestion"]
    assert s["status"] == "unavailable"
    assert s["daily_care"] == []


def test_suggestion_unavailable_without_api_key(client, people, monkeypatch):
    monkeypatch.setattr(settings, "groq_api_key", "")
    case_id = upload(client, people["patient_token"], people["child_id"], people["doctor_id"]).json()["id"]
    s = client.get(f"/cases/{case_id}", headers=auth(people["patient_token"])).json()["suggestion"]
    assert s["status"] == "unavailable"
    assert "not set up" in s["message"]


def test_suggestion_output_is_capped(client, people, monkeypatch):
    monkeypatch.setattr(settings, "groq_api_key", "test-key")
    long_list = [f"item {i} " + "x" * 300 for i in range(10)]
    monkeypatch.setattr(ai_suggestions, "call_groq", lambda _: {**SAMPLE, "daily_care": long_list})
    case_id = upload(client, people["patient_token"], people["child_id"], people["doctor_id"]).json()["id"]
    s = client.get(f"/cases/{case_id}", headers=auth(people["patient_token"])).json()["suggestion"]
    assert len(s["daily_care"]) == 4
    assert all(len(item) <= 200 for item in s["daily_care"])
