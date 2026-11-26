"""
FLUOROTWIN — INFERENCE ENGINE
===============================
Loads the dual-head CNN model and predicts:
  - Caries risk   : advanced / early / healthy
  - Fluorosis risk: NOT YET TRAINED — see warning below

⚠️ FLUOROSIS HEAD STATUS:
  This checkpoint's fluorosis head was frozen during training
  (loss_weight=0) while the caries head was fixed and retrained.
  Its predictions are NOT meaningful yet — essentially random
  weights. Do not present fluorosis output from this model as a
  real result until that head is actually trained.

PREPROCESSING NOTE (IMPORTANT — READ BEFORE CHANGING THIS FILE):
  EfficientNetB3 has its own built-in Rescaling + Normalization
  layers as the FIRST layers of the backbone — it expects raw
  0-255 pixel values and scales them itself internally.
  Training for this specific checkpoint (caries_phase2_best.keras)
  used NO manual rescale in the data generator, on purpose — an
  earlier version that divided by 255 in the generator caused the
  model to collapse to predicting a single class every time
  (confirmed and fixed during Phase 2 debugging).
  DO NOT divide by 255 here. Feed raw 0-255 float values.

CLASS ORDER (confirmed from training generator's class_indices,
printed during the actual Kaggle training run):
  caries folders: advanced, early, healthy   → index 0, 1, 2
"""

import os
import numpy as np
from PIL import Image
import tensorflow as tf

# ── MODEL PATH ──
MODEL_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models", "caries_phase2_best.keras")
IMG_SIZE   = (224, 224)

# ── CLASS NAMES (must match training generator's class_indices) ──
CARIES_CLASSES    = ["advanced", "early", "healthy"]
FLUOROSIS_CLASSES = ["advanced", "mild", "normal"]   # untrained head — see warning above

# ── Risk level config for UI colour coding ──
CARIES_RISK_LEVEL = {
    "advanced": ("high",   "#D32F2F"),   # red
    "early":    ("medium", "#F57C00"),   # orange
    "healthy":  ("low",    "#388E3C"),   # green
}
FLUOROSIS_RISK_LEVEL = {
    "advanced": ("high",   "#D32F2F"),
    "mild":     ("medium", "#F57C00"),
    "normal":   ("low",    "#388E3C"),
}

FLUOROSIS_HEAD_TRAINED = False   # flip to True once you actually train that head

_model = None


def _find_model(path):
    """
    Try to find the model file. Accepts .keras, .h5, or a directory.
    Returns the path that exists, or raises FileNotFoundError with a helpful message.
    """
    candidates = [
        path,
        path.replace(".keras", ".h5"),
        path.replace(".h5", ".keras"),
        os.path.splitext(path)[0],   # directory (unzipped keras)
    ]
    for c in candidates:
        if os.path.exists(c):
            return c

    raise FileNotFoundError(
        f"\n\nModel not found. Tried:\n"
        + "\n".join(f"  {c}" for c in candidates)
    )


def load_model(path=MODEL_PATH):
    global _model
    if _model is None:
        actual_path = _find_model(path)
        print(f"Loading model from: {actual_path}")
        _model = tf.keras.models.load_model(actual_path, compile=False)
        print("Model loaded")
    return _model


def preprocess_image(pil_img):
    """
    Resize to 224x224, convert to float32, RAW 0-255 range.
    Do NOT divide by 255 -- EfficientNetB3's own built-in Rescaling
    layer does that internally. Doing it here too caused the
    double-rescaling collapse bug fixed during Phase 2 training.
    """
    img = pil_img.convert("RGB").resize(IMG_SIZE, Image.LANCZOS)
    arr = np.array(img, dtype=np.float32)          # 0-255, no /255 here
    return np.expand_dims(arr, axis=0)              # shape: (1, 224, 224, 3)


def predict(pil_img, model_path=MODEL_PATH):
    """
    Run inference on a PIL image.

    Returns:
    {
      "caries": {
          "label": "early",
          "confidence": 0.87,
          "risk_level": "medium",
          "color": "#F57C00",
          "all_probs": {"advanced": 0.05, "early": 0.87, "healthy": 0.08}
      },
      "fluorosis": { ... same structure, but NOT MEANINGFUL YET ... }
    }
    """
    model = load_model(model_path)
    arr   = preprocess_image(pil_img)

    outputs = model.predict(arr, verbose=0)
    # Output order follows model.output_names: [caries_output, fluorosis_output]
    caries_probs    = outputs[0][0]
    fluorosis_probs = outputs[1][0]

    def _format(probs, class_names, risk_map):
        idx   = int(np.argmax(probs))
        label = class_names[idx]
        level, color = risk_map[label]
        return {
            "label":      label,
            "confidence": float(probs[idx]),
            "risk_level": level,
            "color":      color,
            "all_probs":  {class_names[i]: float(probs[i]) for i in range(len(class_names))},
        }

    return {
        "caries":    _format(caries_probs,    CARIES_CLASSES,    CARIES_RISK_LEVEL),
        "fluorosis": {
            **_format(fluorosis_probs, FLUOROSIS_CLASSES, FLUOROSIS_RISK_LEVEL),
            "model_trained": FLUOROSIS_HEAD_TRAINED,
        },
    }