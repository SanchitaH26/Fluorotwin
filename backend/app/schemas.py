from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.models import ROLE_DOCTOR, ROLE_PATIENT
from app.security import password_problems


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=120)
    role: Literal["patient", "doctor"]
    # Patient: confirms they are the parent/legal guardian and consent to sharing the photo with the chosen doctor.
    guardian_consent: bool = False
    # Doctor-only fields.
    clinic_name: str | None = Field(default=None, max_length=200)
    licence_number: str | None = Field(default=None, max_length=100)
    specialization: str | None = Field(default=None, max_length=120)

    @field_validator("password")
    @classmethod
    def check_password_rules(cls, value: str) -> str:
        problems = password_problems(value)
        if problems:
            raise ValueError("Password must include " + ", ".join(problems))
        return value

    @model_validator(mode="after")
    def check_role_fields(self):
        if self.role == ROLE_PATIENT and not self.guardian_consent:
            raise ValueError("guardian_consent must be true to register as a patient")
        if self.role == ROLE_DOCTOR:
            missing = [f for f in ("clinic_name", "licence_number", "specialization") if not getattr(self, f)]
            if missing:
                raise ValueError(f"doctor registration requires: {', '.join(missing)}")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class DoctorProfileOut(BaseModel):
    clinic_name: str
    licence_number: str
    specialization: str

    model_config = {"from_attributes": True}


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    created_at: datetime
    doctor_profile: DoctorProfileOut | None = None

    model_config = {"from_attributes": True}


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserOut


class ChildCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    date_of_birth: date


class ChildOut(BaseModel):
    id: int
    name: str
    date_of_birth: date
    age_years: int

    model_config = {"from_attributes": True}


class DoctorListItem(BaseModel):
    id: int
    full_name: str
    clinic_name: str
    specialization: str


HabitWaterSource = Literal["piped", "borewell", "packaged_ro", "unsure"]
HabitFrequency = Literal["daily", "few_times_a_week", "rarely"]


class HabitAnswers(BaseModel):
    drinking_water_source: HabitWaterSource | None = None
    sugary_drink_frequency: HabitFrequency | None = None
    carbonated_drink_frequency: HabitFrequency | None = None


class ClassResult(BaseModel):
    label: str
    confidence: float
    risk_level: str
    all_probs: dict[str, float]


class FluorosisResult(ClassResult):
    model_trained: bool


class AIResult(BaseModel):
    caries: ClassResult
    fluorosis: FluorosisResult


class ResponseCreate(BaseModel):
    response_type: Literal["advice", "medication_suggestion", "physical_checkup_requested"]
    message: str = Field(min_length=1, max_length=4000)
    followup_note: str | None = Field(default=None, max_length=1000)


class DoctorResponseOut(BaseModel):
    response_type: str
    message: str
    followup_note: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class SuggestionOut(BaseModel):
    status: Literal["pending", "ready", "unavailable"]
    summary: str | None = None
    daily_care: list[str] = []
    precautions: list[str] = []
    improvement_steps: list[str] = []
    recovery_plan: list[str] = []
    when_to_see_dentist: str | None = None
    warning: str
    message: str | None = None


class CaseOut(BaseModel):
    id: int
    status: str
    created_at: datetime
    child_id: int
    child_name: str
    child_age_years: int
    patient_name: str
    doctor_id: int
    patient_note: str | None
    habit_answers: HabitAnswers | None
    ai_result: AIResult
    response: DoctorResponseOut | None
    # Patient view only. Doctors don't receive the AI care suggestions.
    suggestion: SuggestionOut | None = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_password_rules(cls, value: str) -> str:
        problems = password_problems(value)
        if problems:
            raise ValueError("Password must include " + ", ".join(problems))
        return value
