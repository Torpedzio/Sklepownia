import uuid
from io import BytesIO

from django.core.files.base import ContentFile
from PIL import Image, ImageOps

from config.pictures import has_alpha, open_picture

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
SIZE = 512


def process_avatar(upload) -> ContentFile:
    """Centre-crops to a SIZE square and drops metadata (EXIF, GPS). Raises InvalidPicture."""
    image = open_picture(upload, max_bytes=MAX_UPLOAD_BYTES)
    image = image.convert("RGBA" if has_alpha(image) else "RGB")
    image = ImageOps.fit(image, (SIZE, SIZE), Image.Resampling.LANCZOS)

    output = BytesIO()
    image.save(output, "WEBP", quality=85, method=4)
    # Fresh name per picture, so it can be cached forever and old links stop working.
    return ContentFile(output.getvalue(), name=f"{uuid.uuid4().hex}.webp")
