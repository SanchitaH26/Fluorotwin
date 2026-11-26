import os
import tempfile

_db_file = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["FLUOROTWIN_DATABASE_URL"] = f"sqlite:///{_db_file}"
os.environ["FLUOROTWIN_UPLOAD_DIR"] = tempfile.mkdtemp()

import pytest
from fastapi.testclient import TestClient

from app.database import Base, engine
from app.main import app


@pytest.fixture
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c


PATIENT = {
    "email": "parent@example.com",
    "password": "Correct-Horse-1!",
    "full_name": "Parent One",
    "role": "patient",
    "guardian_consent": True,
}
DOCTOR = {
    "email": "doc@example.com",
    "password": "Correct-Horse-2!",
    "full_name": "Dr Two",
    "role": "doctor",
    "clinic_name": "Smile Clinic",
    "licence_number": "LIC-123",
    "specialization": "Paediatric dentistry",
}


@pytest.fixture
def patient_token(client):
    return client.post("/auth/register", json=PATIENT).json()["access_token"]


@pytest.fixture
def doctor_token(client):
    return client.post("/auth/register", json=DOCTOR).json()["access_token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}
