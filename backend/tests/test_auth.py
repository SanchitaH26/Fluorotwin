from tests.conftest import DOCTOR, PATIENT, auth


def test_register_patient_returns_token_and_role(client):
    r = client.post("/auth/register", json=PATIENT)
    assert r.status_code == 201
    body = r.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["role"] == "patient"
    assert body["user"]["email"] == PATIENT["email"]
    assert "password" not in body["user"]


def test_register_doctor_stores_profile(client):
    r = client.post("/auth/register", json=DOCTOR)
    assert r.status_code == 201
    assert r.json()["user"]["doctor_profile"]["licence_number"] == "LIC-123"


def test_register_patient_requires_guardian_consent(client):
    r = client.post("/auth/register", json={**PATIENT, "guardian_consent": False})
    assert r.status_code == 422


def test_register_doctor_requires_profile_fields(client):
    body = {k: v for k, v in DOCTOR.items() if k != "licence_number"}
    assert client.post("/auth/register", json=body).status_code == 422


def test_register_duplicate_email_conflicts(client):
    client.post("/auth/register", json=PATIENT)
    assert client.post("/auth/register", json=PATIENT).status_code == 409


def test_register_rejects_short_password(client):
    assert client.post("/auth/register", json={**PATIENT, "password": "short"}).status_code == 422


def test_login_success_and_wrong_password(client):
    client.post("/auth/register", json=PATIENT)
    ok = client.post("/auth/login", json={"email": PATIENT["email"], "password": PATIENT["password"]})
    assert ok.status_code == 200
    bad = client.post("/auth/login", json={"email": PATIENT["email"], "password": "wrong-password"})
    assert bad.status_code == 401


def test_me_with_valid_token(client, patient_token):
    r = client.get("/auth/me", headers=auth(patient_token))
    assert r.status_code == 200
    assert r.json()["role"] == "patient"


def test_me_without_token_is_401(client):
    assert client.get("/auth/me").status_code == 401


def test_me_with_garbage_token_is_401(client):
    assert client.get("/auth/me", headers=auth("not.a.jwt")).status_code == 401


def test_me_with_tampered_token_is_401(client, patient_token):
    tampered = patient_token[:-2] + ("AA" if patient_token[-2:] != "AA" else "BB")
    assert client.get("/auth/me", headers=auth(tampered)).status_code == 401


def test_me_with_token_for_deleted_user_is_401(client, patient_token):
    from app.database import SessionLocal
    from app.models import User

    with SessionLocal() as db:
        db.query(User).delete()
        db.commit()
    assert client.get("/auth/me", headers=auth(patient_token)).status_code == 401
