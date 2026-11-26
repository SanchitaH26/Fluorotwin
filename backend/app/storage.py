import uuid
from io import BytesIO

from PIL import Image, UnidentifiedImageError

from app.config import settings

MAX_UPLOAD_BYTES = 10 * 1024 * 1024


class InvalidImage(Exception):
    pass


def open_image(data: bytes) -> Image.Image:
    if len(data) > MAX_UPLOAD_BYTES:
        raise InvalidImage("Image is larger than 10 MB")
    try:
        img = Image.open(BytesIO(data))
        img.verify()
        img = Image.open(BytesIO(data))
        return img.convert("RGB")
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise InvalidImage("File is not a readable image") from exc


def save_image(img: Image.Image) -> str:
    """Re-encodes as JPEG, which drops EXIF metadata such as GPS location."""
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.jpg"
    img.save(settings.upload_dir / name, format="JPEG", quality=92)
    return name
