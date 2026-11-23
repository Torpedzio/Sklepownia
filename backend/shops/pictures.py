"""Product photos, made ready for any of the platforms before they go to the shop."""

from io import BytesIO

from PIL import Image

from config.pictures import has_alpha, open_picture

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
# The longer side; enough for the zoom on a product page.
SIZE = 2048
# Some shops refuse uploads over 2 MB; a busy photo is saved a little less sharp instead.
MAX_BYTES = 1_900_000
QUALITIES = (88, 80, 70, 60)


def product_photo(upload) -> bytes:
    """
    A JPEG, which every platform takes, the right way up and without metadata (EXIF, GPS of the owner's home).
    Raises InvalidPicture.
    """
    image = open_picture(upload, max_bytes=MAX_UPLOAD_BYTES, shrink_to=SIZE)
    if has_alpha(image):
        # JPEG has no transparency; shops show products on white.
        image = image.convert("RGBA")
        background = Image.new("RGB", image.size, "white")
        background.paste(image, mask=image.getchannel("A"))
        image = background
    else:
        image = image.convert("RGB")
    image.thumbnail((SIZE, SIZE), Image.Resampling.LANCZOS)
    # A plain copy: the opened file's details (EXIF, comments) stay behind.
    clean = Image.new("RGB", image.size)
    clean.paste(image)
    for quality in QUALITIES:
        output = BytesIO()
        clean.save(output, "JPEG", quality=quality, optimize=True, progressive=True)
        if output.tell() <= MAX_BYTES:
            break
    return output.getvalue()
