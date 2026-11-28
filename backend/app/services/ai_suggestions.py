import json
import logging

import httpx

from app.config import settings
from app.database import SessionLocal
from app.models import Case, CaseSuggestion, CASE_PENDING
from app.routers.children import age_years
from app.services.events import hub

logger = logging.getLogger("fluorotwin.suggestions")

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
WARNING = (
    "This is AI-generated general advice, not a dentist's diagnosis or prescription. "
    "Do not follow it on its own. Speak to a dental professional before acting on it."
)
UNAVAILABLE_MESSAGE = "Suggestions are not available right now. The dentist's response is the main guidance."

SYSTEM_PROMPT = """You are an assistant giving general oral-health information to a parent about their child's teeth.
You receive an automated screening result and some habit answers. You do not diagnose.
Rules:
- Use plain language a parent understands.
- Give general care, prevention and lifestyle advice only.
- Do not name medicines, brands or doses. Do not tell the parent to start or stop any treatment.
- Each list has at most 4 items, and each item is under 200 characters.
- Reply with a single JSON object with these keys:
  "summary" (string), "daily_care" (list of strings), "precautions" (list of strings),
  "improvement_steps" (list of strings), "recovery_plan" (list of strings),
  "when_to_see_dentist" (string)."""

HABIT_LABELS = {
    "drinking_water_source": {"piped": "piped water", "borewell": "borewell water", "packaged_ro": "packaged or RO water", "unsure": "unknown water source"},
    "sugary_drink_frequency": {"daily": "sugary drinks daily", "few_times_a_week": "sugary drinks a few times a week", "rarely": "sugary drinks rarely"},
    "carbonated_drink_frequency": {"daily": "fizzy drinks daily", "few_times_a_week": "fizzy drinks a few times a week", "rarely": "fizzy drinks rarely"},
}


def build_user_message(case: Case) -> str:
    """Only the screening result, child age and habit answers. No name, note or photo is sent."""
    caries = case.ai_result["caries"]
    habits = [HABIT_LABELS[k][v] for k, v in (case.habit_answers or {}).items() if k in HABIT_LABELS and v in HABIT_LABELS[k]]
    lines = [
        f"Automated caries screening: {caries['label']} (confidence {round(caries['confidence'] * 100)}%, risk {caries['risk_level']}).",
        f"Child's age: {age_years(case.child.date_of_birth)} years.",
        "Habits: " + (", ".join(habits) if habits else "not reported") + ".",
    ]
    return "\n".join(lines)


def call_groq(user_message: str) -> dict:
    response = httpx.post(
        GROQ_URL,
        headers={"Authorization": f"Bearer {settings.groq_api_key}", "Content-Type": "application/json"},
        json={
            "model": settings.groq_model,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_message},
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.3,
            "max_completion_tokens": 1500,
        },
        timeout=settings.groq_timeout_seconds,
    )
    response.raise_for_status()
    return json.loads(response.json()["choices"][0]["message"]["content"])


def _clean_list(value: object) -> list[str]:
    if not isinstance(value, list):
        return []
    items = [str(item).strip()[:200] for item in value if str(item).strip()]
    return items[:4]


def clean_content(raw: dict) -> dict:
    return {
        "summary": str(raw.get("summary", "")).strip()[:400],
        "daily_care": _clean_list(raw.get("daily_care")),
        "precautions": _clean_list(raw.get("precautions")),
        "improvement_steps": _clean_list(raw.get("improvement_steps")),
        "recovery_plan": _clean_list(raw.get("recovery_plan")),
        "when_to_see_dentist": str(raw.get("when_to_see_dentist", "")).strip()[:300],
    }


def generate_for_case(case_id: int) -> None:
    """Background task: fills in the suggestion row that was created with the case."""
    with SessionLocal() as db:
        case = db.get(Case, case_id)
        row = db.get(CaseSuggestion, case_id) if case else None
        if case is None or row is None:
            return

        if not settings.groq_api_key:
            row.status = "unavailable"
            row.message = "AI suggestions are not set up on this server."
        else:
            try:
                content = clean_content(call_groq(build_user_message(case)))
                if not content["summary"]:
                    raise ValueError("empty summary")
                row.status = "ready"
                row.content = content
                row.message = None
                row.model = settings.groq_model
            except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
                # Log the error type and HTTP status only, never the prompt or the reply.
                status_code = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else "-"
                logger.warning("Suggestion generation failed for case %s: %s (status %s)", case_id, type(exc).__name__, status_code)
                row.status = "unavailable"
                row.message = UNAVAILABLE_MESSAGE
        db.commit()
        patient_id = case.patient_id

    hub.publish(patient_id, {"type": "suggestion_ready", "case_id": case_id})


def pending_row(case_id: int) -> CaseSuggestion:
    return CaseSuggestion(case_id=case_id, status=CASE_PENDING)
