import threading

from PIL import Image

import inference

_lock = threading.Lock()


def load() -> None:
    inference.load_model()


def run(image: Image.Image) -> dict:
    with _lock:
        return inference.predict(image)
