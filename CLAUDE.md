# FluoroTwin — Mobile App

## What this project is

FluoroTwin is a mobile app that connects **patients (parents/guardians of children)** with
**doctors/dentists** around an AI-assisted dental screening of a child's teeth.

Core flow (this is the heart of the app — build everything around it):

1. A **patient** logs in, uploads a photo of their child's tooth, and picks the doctor it should go to.
2. The backend runs the AI model on the photo (caries stage, plus fluorosis risk with a warning —
   see "Current project state") and attaches that result to the case as *assistive information*.
3. The case (photo + AI result + optional diet/habit answers + patient's note) arrives in that
   **doctor's** inbox, in real time.
4. The **doctor** reviews the photo and AI result, then writes a response: advice/medication
   suggestion, or a request for a physical check-up (optionally with a preferred date/time note).
5. The response goes back to that **same patient**, in real time, and shows up on their case.

It works like a real-life, real-time tele-dentistry app. The AI result is a screening aid for the
doctor and a preliminary indication for the patient — **never a diagnosis**. The doctor's response
is the authoritative one, and the UI must make that clear.

A secondary component logs diet/water-source habits (an "IoT" questionnaire module — currently
just a form, no actual hardware sensor yet) that contributes to the fluorosis risk picture
alongside the photo.

## Current project state — READ THIS BEFORE WRITING ANY MODEL CODE

- **Only the caries head is trained and working.** Test accuracy: 83.0%, macro-F1 0.823,
  balanced across all three classes. This is the one to actually use for predictions.
- **The fluorosis head exists in the model file but is NOT trained** (it was frozen,
  `loss_weight=0`, during training while the caries head was being fixed). Its predictions are
  close to random. **The app MUST show a clear, persistent warning wherever a fluorosis
  prediction is displayed (patient view AND doctor view)** — not a tooltip, not buried in
  settings, a visible banner next to the result. Do not let this ship looking like a real prediction.
- The model file is `caries_phase2_best.keras`. It is a standard Keras 3 saved-model zip
  archive (config.json + metadata.json + model.weights.h5 inside) — load it with
  `tf.keras.models.load_model()`, nothing special needed once the extension is correct.

## ⚠️ The single most important technical gotcha in this entire project

**Do NOT manually rescale/normalize pixel values before feeding images to the model.**

The backbone is `EfficientNetB3` from `tensorflow.keras.applications`, which has its own
built-in `Rescaling` and `Normalization` layers as the literal first layers of the network. It
expects **raw 0–255 float pixel values**, and normalizes them internally.

History: an earlier version of the training pipeline divided pixels by 255 in the data
generator (standard practice for *most* CNNs, but wrong here) — this caused the model to
collapse completely, predicting a single class for every input regardless of content, for many
training runs in a row, before the bug was found and fixed. If you reintroduce this anywhere
(mobile-side image preprocessing, a backend inference endpoint, a test script), the model will
silently produce garbage, not an error. **Always verify an inference pipeline with a quick
sanity check**: feed it a real image, confirm pixel array `min≈0, max≈255` right before it goes
into the model, and confirm the output probabilities aren't suspiciously uniform
(~0.33/0.33/0.33) or always the same class across different test images.

```python
# CORRECT
arr = np.array(pil_image.resize((224, 224)), dtype=np.float32)   # 0-255, no division

# WRONG — do not do this
arr = np.array(pil_image.resize((224, 224)), dtype=np.float32) / 255.0   # double-rescales, breaks everything
```

## Class order (confirmed from the actual training run's printed `class_indices`)

```python
CARIES_CLASSES    = ["advanced", "early", "healthy"]     # index 0, 1, 2
FLUOROSIS_CLASSES = ["advanced", "mild", "normal"]        # index 0, 1, 2 — UNTRAINED, see warning above
```

Model output order follows `model.output_names`: `['caries_output', 'fluorosis_output']` — a
list of two arrays, each shape `(1, 3)`, softmax probabilities.

## Recommended architecture

Mobile client (React Native / Expo) **should not run the TensorFlow model on-device**. The
model is an EfficientNetB3 backbone — too heavy for reliable on-device mobile inference across
a range of devices, and keeping inference server-side means the model can be improved
(especially once fluorosis is actually trained) without shipping app updates. Use a backend API.

```
┌──────────────────────┐   HTTPS + WebSocket   ┌───────────────────────┐
│  Mobile app           │ ────────────────────> │  Backend API           │
│  (React Native/Expo)   │                       │  (FastAPI, Python)     │
│                        │ <──────────────────── │                        │
│  Role: PATIENT         │  JSON + live events   │  - Auth (JWT, roles)   │
│   - upload photo       │  + push notifications │  - Loads .keras model  │
│   - pick doctor        │                       │  - Runs inference      │
│   - see doctor reply   │                       │  - Case routing        │
│  Role: DOCTOR          │                       │  - Image storage       │
│   - inbox of cases     │                       │  - DB (SQLAlchemy)     │
│   - review + respond   │                       │                        │
└──────────────────────┘                       └───────────────────────┘
```

### Backend (`/backend`)

- **FastAPI** (Python) — matches the existing model training environment, avoids a
  reimplementation/porting step.
- **Auth & roles**: email + password registration/login, passwords hashed (bcrypt/argon2),
  **JWT access tokens**, and a `role` field on the user: `patient` or `doctor`. Every endpoint
  must enforce role and ownership server-side (see "Access rules") — never trust the mobile
  client to hide things.
- **Endpoints** (all except register/login require a valid JWT):
  - `POST /auth/register` — body includes `role` (`patient` | `doctor`). Doctors also provide
    name, clinic/hospital, and registration/licence number (stored; verification is out of
    scope for v1, but keep the field).
  - `POST /auth/login`, `GET /auth/me`
  - `GET /doctors` — patient-only: list/search registered doctors to choose from.
  - `POST /children`, `GET /children` — patient-only: manage child profiles (name, age/DOB).
  - `POST /cases` — patient-only: multipart upload (image + `doctor_id` + `child_id` + optional
    note + optional habit answers). Saves the image, runs inference, stores the case, notifies
    the assigned doctor in real time.
  - `GET /cases` — patient: their own cases. Doctor: only cases assigned to them (filter by
    status).
  - `GET /cases/{id}` — case detail, only for the owning patient or the assigned doctor.
  - `POST /cases/{id}/response` — doctor-only, only for cases assigned to them: stores the
    doctor's response and notifies the patient in real time.
  - `GET /cases/{id}/image` — returns the image only to the owning patient or assigned doctor
    (authenticated, not a public URL).
  - `WS /ws` — authenticated WebSocket for live events (see "Real-time").
- **Model loading**: load once at startup (module-level singleton), not per-request — loading
  a Keras model takes real time, don't do it on every API call.
- **Database**: SQLite is fine to start (simple, no setup); use SQLAlchemy so swapping to
  Postgres later is just a connection-string change.
- Reuse the existing `inference.py` pattern from the demo package if it's in this repo already
  — it already has the correct preprocessing and class-order logic worked out. Don't
  re-derive this from scratch.

### Data model (minimum)

```
User        id, email, password_hash, role (patient|doctor), full_name, created_at
DoctorProfile  user_id, clinic_name, licence_number, specialization
Child       id, patient_id, name, date_of_birth
Case        id, patient_id, doctor_id, child_id, image_path, patient_note,
            ai_result (JSON), habit_answers (JSON), status, created_at
            status: "pending" -> "responded"   (optionally "seen" when doctor opens it)
DoctorResponse  id, case_id, doctor_id, response_type, message, followup_note, created_at
            response_type: "advice" | "medication_suggestion" | "physical_checkup_requested"
```

### Real-time

- Use a **WebSocket** (`/ws`, authenticated with the JWT) so that:
  - when a patient submits a case, the assigned doctor's open app gets a `new_case` event
    immediately and their inbox updates without a manual refresh;
  - when a doctor responds, the patient's open app gets a `case_responded` event and the case
    updates live.
- Also send **push notifications** (Expo push) for when the app is closed/backgrounded: doctor
  gets "New case from <patient>", patient gets "Dr. <name> responded to your case". Store each
  device's Expo push token against the user.
- If the WebSocket drops, the app must fall back gracefully: reconnect with backoff, and
  re-fetch `GET /cases` on reconnect so nothing is missed. Don't make correctness depend on the
  socket staying up.

### Mobile app (`/mobile`)

- **React Native with Expo** — fastest path to a real installable app without fighting native
  build tooling, and Expo's camera/image-picker/notifications APIs are solid.
- **Shared screens**: Login, Register (with role choice).
- **Patient screens**:
  1. **Home** — "New Screening" button, list of their cases with status badges
     (Pending / Doctor responded).
  2. **Add child** — name, age/DOB (a patient can have more than one child).
  3. **Capture/Upload** — camera or gallery; show a framing guide overlay since the model expects
     a reasonably close-up, well-lit tooth photo, similar to training data framing. Then choose
     the **doctor** (search/select), add an optional note, and optionally fill the short habit
     questionnaire (drinking water source: piped/borewell/packaged-RO/unsure; sugary drink and
     carbonated drink frequency: daily/few times a week/rarely — keep it SHORT).
  4. **Case detail** — the uploaded photo, the AI preliminary screening result (clearly labelled
     "automated preliminary indication, not a diagnosis"; fluorosis with the mandatory
     untrained-model warning), and the **doctor's response** once it arrives, with a
     plain-language label for its type (advice / medication suggestion / please come for a
     physical check-up).
- **Doctor screens**:
  1. **Inbox** — list of cases from *their* patients only, newest first, with filters
     (Pending / Responded). Live-updating via WebSocket.
  2. **Case review** — full-size photo (zoom), child's age, patient note, habit answers, AI
     result (caries + fluorosis with the mandatory warning). The AI result is shown as
     assistive context for the doctor, who makes the call.
  3. **Respond** — choose response type (advice / medication suggestion / physical check-up
     requested), write the message, optional follow-up note, submit. The doctor's medication
     suggestions are free text written by the doctor; the app must not auto-generate or
     auto-suggest medications.
- **State/data**: React state + a secure token store (Expo SecureStore) for the JWT;
  AsyncStorage only for non-sensitive caching. Don't reach for Redux/Zustand unless the app
  grows past what Context handles comfortably.
- **Networking**: a thin API client module (`api/client.ts`) wrapping fetch calls and attaching
  the JWT, plus a small WebSocket manager (`api/socket.ts`) with auto-reconnect. Handle the
  "backend unreachable" case gracefully — this will be demoed on unreliable venue wifi; show a
  clear retry state, don't just crash or spin forever.

## Access rules (enforce on the backend, not just in the UI)

- A **patient** can only see/modify their own children and their own cases, and cannot call any
  doctor-only endpoint.
- A **doctor** can only see cases **assigned to them**, and can only respond to cases assigned
  to them. A doctor must never see another doctor's patients' cases or images.
- Images are served only through the authenticated image endpoint — no public/guessable URLs.
- Return 403 for wrong role/ownership, 401 for missing/invalid token. Write tests for these.

## API response schema for the AI result (stored on the case, shown to both roles)

```json
{
  "caries": {
    "label": "early",
    "confidence": 0.87,
    "risk_level": "medium",
    "all_probs": { "advanced": 0.05, "early": 0.87, "healthy": 0.08 }
  },
  "fluorosis": {
    "label": "advanced",
    "confidence": 0.41,
    "risk_level": "high",
    "all_probs": { "advanced": 0.41, "mild": 0.29, "normal": 0.30 },
    "model_trained": false
  }
}
```

The `"model_trained": false` field on the fluorosis object is how both the patient and doctor
screens know to show the warning banner — don't hardcode that warning only in one place, drive
it from this field so the UI updates automatically once the fluorosis head is actually trained
later.

## Privacy and safety (this is children's health data — non-negotiable)

- Registration must include a clear consent step: the user confirms they are the parent/legal
  guardian and consents to the photo being shared with the chosen doctor.
- Store the minimum needed about the child (name + age/DOB). No unnecessary identifiers.
- Don't log image contents or personal data in server logs. Don't put patient names in push
  notification payloads beyond what's needed ("New case received" is enough).
- Never say "diagnosis" for the AI output — use "screening result" or "preliminary indication".
- Every patient-facing result screen must include a visible line recommending professional
  dental consultation, not just a disclaimer buried in settings/about.
- Color coding (red/orange/green for risk levels) is fine and expected, but pair it with plain
  text, not color alone (accessibility).

## Non-goals for this build (explicitly out of scope — don't build these unless asked)

- No real IoT hardware integration yet — the "diet/habit logging" is a software questionnaire
  form, not a connected sensor device. Don't build Bluetooth/hardware pairing code.
- No on-device ML — see architecture section above, inference is server-side.
- No payment/subscription, no video calls, no e-prescription generation, no doctor licence
  verification workflow — v1 is photo upload + doctor text response only.
- No admin panel for v1.
- No in-app chat threads beyond the single patient-case → doctor-response exchange (a doctor
  can add a follow-up note; full back-and-forth chat is a later feature).

## Suggested build order

1. Backend: auth + roles (register/login/JWT) with role/ownership enforcement and tests.
2. Backend `/cases` upload endpoint working against the real `.keras` model, verified with a
   real test image (not just "it returns JSON without erroring" — check the actual predicted
   class and confidence make sense for a known test image).
3. Backend: doctor response endpoint + case routing (assigned doctor only).
4. Mobile: Login/Register → Patient upload flow → Patient case detail (AI result + warning).
5. Mobile: Doctor inbox → case review → respond → patient sees the response.
6. Real-time: WebSocket events + push notifications, with reconnect/refetch fallback.
7. Habit questionnaire, child profiles polish, framing guide overlay, loading/error states,
   plain-language result explanations.

Build and verify each step before moving to the next — don't write every screen and the full
backend before testing that steps 1–3 actually work end-to-end with two real test accounts
(one patient, one doctor) and the real model.
## Environment notes
- Pin tensorflow==2.21.0 and keras==3.15.1 in backend requirements. The model was saved with Keras 3;
  older Keras versions fail to load it with a "quantization_config" error.

## Mobile layout requirements
- This is a phone app, not a website. Use native components only (no web-only HTML/CSS).
- Layouts must work on small and large phone screens: use SafeAreaView, KeyboardAvoidingView,
  ScrollView for long screens, and flex layouts (no fixed pixel widths).
- The phone can't reach `localhost`. Read the backend URL from an env/config value
  (e.g. http://<laptop-LAN-IP>:8000) and document that the phone and laptop must be on the same wifi.
- Test on a real phone via Expo Go, not only an emulator.