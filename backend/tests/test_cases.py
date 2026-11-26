from pathlib import Path

import pytest

from tests.conftest import DOCTOR, PATIENT, auth

FIXTURES = Path(__file__).parent / "fixtures"

OTHER_DOCTOR = {**DOCTOR, "email": "doc2@example.com", "licence_number": "LIC-999"}
OTHER_PATIENT = {**PATIENT, "email": "parent2@example.com"}


@pytest.fixture
def doctor_id(client, doctor_token):
    return client.get("/auth/me", headers=auth(doctor_token)).json()["id"]


@pytest.fixture
def child_id(client, patient_token):
    r = client.post(
        "/children",
        json={"name": "Asha", "date_of_birth": "2019-03-01"},
        headers=auth(patient_token),
    )
    return r.json()["id"]


@pytest.fixture
def other_doctor_token(client):
    return client.post("/auth/register", json=OTHER_DOCTOR).json()["access_token"]


@pytest.fixture
def other_patient_token(client):
    return client.post("/auth/register", json=OTHER_PATIENT).json()["access_token"]


def upload(client, token, child_id, doctor_id, image="advanced.jpeg", **extra):
    with open(FIXTURES / image, "rb") as f:
        return client.post(
            "/cases",
            files={"image": (image, f, "image/jpeg")},
            data={"child_id": str(child_id), "doctor_id": str(doctor_id), **extra},
            headers=auth(token),
        )


@pytest.fixture
def case_id(client, patient_token, child_id, doctor_id):
    r = upload(client, patient_token, child_id, doctor_id, patient_note="sensitive tooth", drinking_water_source="borewell")
    assert r.status_code == 201, r.text
    return r.json()["id"]


# ── Real model ────────────────────────────────────────────────────────────────

@pytest.mark.parametrize(
    "image, expected",
    [("advanced.jpeg", "advanced"), ("early.jpeg", "early"), ("healthy.jpeg", "healthy")],
)
def test_upload_runs_real_model_and_predicts_fixture_class(client, patient_token, child_id, doctor_id, image, expected):
    r = upload(client, patient_token, child_id, doctor_id, image=image)
    assert r.status_code == 201, r.text
    ai = r.json()["ai_result"]
    assert ai["caries"]["label"] == expected
    assert sum(ai["caries"]["all_probs"].values()) == pytest.approx(1.0, abs=1e-3)
    assert ai["fluorosis"]["model_trained"] is False
    assert ai["fluorosis"]["label"] in {"advanced", "mild", "normal"}


def test_upload_strips_exif_by_reencoding(client, patient_token, child_id, doctor_id):
    from io import BytesIO
    from PIL import Image

    buf = BytesIO()
    Image.open(FIXTURES / "healthy.jpeg").convert("RGB").save(buf, format="JPEG", exif=b"Exif\x00\x00fake-gps")
    r = client.post(
        "/cases",
        files={"image": ("x.jpg", buf.getvalue(), "image/jpeg")},
        data={"child_id": str(child_id), "doctor_id": str(doctor_id)},
        headers=auth(patient_token),
    )
    assert r.status_code == 201
    stored = Image.open(_stored_path(client, patient_token, r.json()["id"]))
    assert "exif" not in stored.info


def _stored_path(client, token, case_id):
    from app.config import settings
    from app.database import SessionLocal
    from app.models import Case

    with SessionLocal() as db:
        return settings.upload_dir / db.get(Case, case_id).image_path


# ── Upload validation ─────────────────────────────────────────────────────────

def test_upload_rejects_non_image(client, patient_token, child_id, doctor_id):
    r = client.post(
        "/cases",
        files={"image": ("x.jpg", b"not an image", "image/jpeg")},
        data={"child_id": str(child_id), "doctor_id": str(doctor_id)},
        headers=auth(patient_token),
    )
    assert r.status_code == 422


def test_upload_rejects_invalid_habit_answer(client, patient_token, child_id, doctor_id):
    r = upload(client, patient_token, child_id, doctor_id, drinking_water_source="tap-from-the-moon")
    assert r.status_code == 422


def test_upload_unknown_doctor_is_404(client, patient_token, child_id):
    assert upload(client, patient_token, child_id, 99999).status_code == 404


def test_upload_to_non_doctor_user_is_404(client, patient_token, child_id):
    other = client.post("/auth/register", json=OTHER_PATIENT).json()["user"]["id"]
    assert upload(client, patient_token, child_id, other).status_code == 404


def test_upload_for_another_patients_child_is_403(client, other_patient_token, child_id, doctor_id):
    assert upload(client, other_patient_token, child_id, doctor_id).status_code == 403


def test_upload_by_doctor_is_403(client, doctor_token, child_id, doctor_id):
    assert upload(client, doctor_token, child_id, doctor_id).status_code == 403


def test_upload_without_token_is_401(client, child_id, doctor_id):
    with open(FIXTURES / "advanced.jpeg", "rb") as f:
        r = client.post(
            "/cases",
            files={"image": ("a.jpg", f, "image/jpeg")},
            data={"child_id": str(child_id), "doctor_id": str(doctor_id)},
        )
    assert r.status_code == 401


# ── Listing and detail ────────────────────────────────────────────────────────

def test_patient_sees_only_own_cases(client, patient_token, other_patient_token, case_id, doctor_id):
    mine = client.get("/cases", headers=auth(patient_token)).json()
    assert [c["id"] for c in mine] == [case_id]
    assert client.get("/cases", headers=auth(other_patient_token)).json() == []


def test_doctor_sees_only_assigned_cases(client, doctor_token, other_doctor_token, case_id):
    assert [c["id"] for c in client.get("/cases", headers=auth(doctor_token)).json()] == [case_id]
    assert client.get("/cases", headers=auth(other_doctor_token)).json() == []


def test_list_status_filter(client, doctor_token, case_id):
    assert len(client.get("/cases?status_filter=seen", headers=auth(doctor_token)).json()) == 0
    client.get(f"/cases/{case_id}", headers=auth(doctor_token))
    assert len(client.get("/cases?status_filter=seen", headers=auth(doctor_token)).json()) == 1


def test_patient_can_read_own_case(client, patient_token, case_id):
    r = client.get(f"/cases/{case_id}", headers=auth(patient_token))
    assert r.status_code == 200
    assert r.json()["patient_note"] == "sensitive tooth"
    assert r.json()["habit_answers"] == {"drinking_water_source": "borewell", "sugary_drink_frequency": None, "carbonated_drink_frequency": None}


def test_other_patient_cannot_read_case(client, other_patient_token, case_id):
    assert client.get(f"/cases/{case_id}", headers=auth(other_patient_token)).status_code == 403


def test_other_doctor_cannot_read_case(client, other_doctor_token, case_id):
    assert client.get(f"/cases/{case_id}", headers=auth(other_doctor_token)).status_code == 403


def test_missing_case_is_404(client, patient_token):
    assert client.get("/cases/99999", headers=auth(patient_token)).status_code == 404


def test_doctor_opening_pending_case_marks_seen(client, doctor_token, case_id):
    r = client.get(f"/cases/{case_id}", headers=auth(doctor_token))
    assert r.json()["status"] == "seen"


# ── Image endpoint ────────────────────────────────────────────────────────────

def test_owner_patient_gets_image(client, patient_token, case_id):
    r = client.get(f"/cases/{case_id}/image", headers=auth(patient_token))
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/jpeg"
    assert r.headers["cache-control"] == "private, no-store"


def test_assigned_doctor_gets_image(client, doctor_token, case_id):
    assert client.get(f"/cases/{case_id}/image", headers=auth(doctor_token)).status_code == 200


def test_other_patient_and_doctor_cannot_get_image(client, other_patient_token, other_doctor_token, case_id):
    assert client.get(f"/cases/{case_id}/image", headers=auth(other_patient_token)).status_code == 403
    assert client.get(f"/cases/{case_id}/image", headers=auth(other_doctor_token)).status_code == 403


def test_image_without_token_is_401(client, case_id):
    assert client.get(f"/cases/{case_id}/image").status_code == 401


# ── Doctor response ───────────────────────────────────────────────────────────

RESPONSE = {
    "response_type": "physical_checkup_requested",
    "message": "Please bring Asha in for a check-up.",
    "followup_note": "Weekday mornings preferred",
}


def test_assigned_doctor_responds_and_patient_sees_it(client, doctor_token, patient_token, case_id):
    r = client.post(f"/cases/{case_id}/response", json=RESPONSE, headers=auth(doctor_token))
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "responded"
    assert body["response"]["response_type"] == "physical_checkup_requested"
    assert body["response"]["followup_note"] == "Weekday mornings preferred"

    mine = client.get(f"/cases/{case_id}", headers=auth(patient_token)).json()
    assert mine["status"] == "responded"
    assert mine["response"]["message"] == RESPONSE["message"]


def test_other_doctor_cannot_respond(client, other_doctor_token, case_id):
    r = client.post(f"/cases/{case_id}/response", json=RESPONSE, headers=auth(other_doctor_token))
    assert r.status_code == 403


def test_patient_cannot_respond(client, patient_token, case_id):
    assert client.post(f"/cases/{case_id}/response", json=RESPONSE, headers=auth(patient_token)).status_code == 403


def test_respond_without_token_is_401(client, case_id):
    assert client.post(f"/cases/{case_id}/response", json=RESPONSE).status_code == 401


def test_second_response_is_409(client, doctor_token, case_id):
    client.post(f"/cases/{case_id}/response", json=RESPONSE, headers=auth(doctor_token))
    assert client.post(f"/cases/{case_id}/response", json=RESPONSE, headers=auth(doctor_token)).status_code == 409


def test_invalid_response_type_is_422(client, doctor_token, case_id):
    bad = {**RESPONSE, "response_type": "prescription"}
    assert client.post(f"/cases/{case_id}/response", json=bad, headers=auth(doctor_token)).status_code == 422


def test_respond_to_missing_case_is_404(client, doctor_token):
    assert client.post("/cases/99999/response", json=RESPONSE, headers=auth(doctor_token)).status_code == 404


# ── Children and doctor directory ─────────────────────────────────────────────

def test_child_crud_is_patient_only(client, patient_token, doctor_token):
    assert client.post("/children", json={"name": "X", "date_of_birth": "2020-01-01"}, headers=auth(doctor_token)).status_code == 403
    assert client.get("/children", headers=auth(doctor_token)).status_code == 403
    assert client.get("/children", headers=auth(patient_token)).status_code == 200


def test_doctor_directory_is_patient_only_and_searchable(client, patient_token, doctor_token, doctor_id):
    assert client.get("/doctors", headers=auth(doctor_token)).status_code == 403
    listed = client.get("/doctors", headers=auth(patient_token)).json()
    assert [d["id"] for d in listed] == [doctor_id]
    assert client.get("/doctors?q=paediatric", headers=auth(patient_token)).json()[0]["id"] == doctor_id
    assert client.get("/doctors?q=nomatch", headers=auth(patient_token)).json() == []
