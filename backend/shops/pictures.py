"""Product photos, logos and icons, made ready for any of the platforms before they go to the shop."""

from io import BytesIO

from PIL import Image, ImageOps

from config.pictures import has_alpha, open_picture

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
# The longer side; enough for the zoom on a product page.
SIZE = 2048
# Some shops refuse uploads over 2 MB; a busy photo is saved a little less sharp instead.
MAX_BYTES = 1_900_000
QUALITIES = (88, 80, 70, 60)


# A logo fits in this; big enough for sharp screens, themes show it smaller.
LOGO_SIZE = (800, 300)
# How big a shop shows it, for the platforms that keep the size apart.
LOGO_SHOWN = (240, 80)
ICON_SIZE = 512
ICO_SIZES = [(16, 16), (32, 32), (48, 48)]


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


def logo(upload) -> bytes:
    """A PNG keeping the transparency, without metadata. Raises InvalidPicture."""
    image = _bare(upload)
    image.thumbnail(LOGO_SIZE, Image.Resampling.LANCZOS)
    return _png(image)


def icon(upload) -> bytes:
    """A square PNG; a picture that isn't square gets transparent sides. Raises InvalidPicture."""
    image = ImageOps.contain(_bare(upload), (ICON_SIZE, ICON_SIZE), Image.Resampling.LANCZOS)
    square = Image.new("RGBA", (ICON_SIZE, ICON_SIZE), (0, 0, 0, 0))
    square.paste(image, ((ICON_SIZE - image.width) // 2, (ICON_SIZE - image.height) // 2))
    return _png(square)


def ico(picture: bytes) -> bytes:
    """An icon's PNG as the .ico file some shops want."""
    output = BytesIO()
    Image.open(BytesIO(picture)).save(output, "ICO", sizes=ICO_SIZES)
    return output.getvalue()


def on_white(picture: bytes) -> bytes:
    """A JPEG of a logo's PNG as big as it's shown, for printouts that don't take transparency."""
    image = Image.open(BytesIO(shown(picture))).convert("RGBA")
    background = Image.new("RGB", image.size, "white")
    background.paste(image, mask=image.getchannel("A"))
    output = BytesIO()
    background.save(output, "JPEG", quality=90)
    return output.getvalue()


def shown_size(picture: bytes) -> tuple[int, int]:
    """(width, height) a logo is shown at, in CSS pixels."""
    image = Image.open(BytesIO(picture))
    scale = min(1, LOGO_SHOWN[0] / image.width, LOGO_SHOWN[1] / image.height)
    return max(1, round(image.width * scale)), max(1, round(image.height * scale))


def shown(picture: bytes) -> bytes:
    """A logo as big as it's shown, for e-mails, which show a picture in its own size."""
    return _png(Image.open(BytesIO(picture)).convert("RGBA").resize(shown_size(picture), Image.Resampling.LANCZOS))


def _bare(upload):
    """Opened, RGBA, without the file's details (EXIF, comments)."""
    image = open_picture(upload, max_bytes=MAX_UPLOAD_BYTES, shrink_to=max(LOGO_SIZE)).convert("RGBA")
    clean = Image.new("RGBA", image.size)
    clean.paste(image)
    return clean


def _png(image):
    # Without transparency the file is smaller and every shop takes it.
    if image.getchannel("A").getextrema() == (255, 255):
        image = image.convert("RGB")
    output = BytesIO()
    image.save(output, "PNG", optimize=True)
    return output.getvalue()
