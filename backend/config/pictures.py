"""Pictures people upload, checked and opened before anything is done with them."""

from PIL import Image, ImageOps, UnidentifiedImageError

# A small file can still unpack into a huge bitmap; refuse those before decoding.
MAX_PIXELS = 40_000_000
FORMATS = {"JPEG", "PNG", "WEBP", "GIF"}


class InvalidPicture(ValueError):
    """The message is for the person who sent it."""


def open_picture(upload, *, max_bytes, shrink_to=None):
    """
    The decoded picture, the right way up. `shrink_to` (pixels) is the size it will be fitted into: a JPEG is then
    decoded already reduced, so a 48 Mpx photo from a phone takes little memory.
    """
    if upload.size > max_bytes:
        raise InvalidPicture(f"Zdjęcie jest za duże. Wybierz plik do {max_bytes // (1024 * 1024)} MB.")
    try:
        image = Image.open(upload)
        if image.format not in FORMATS:
            raise InvalidPicture("Wybierz zdjęcie JPG, PNG, WebP albo GIF.")
        if shrink_to is not None:
            # Does nothing to other formats; never goes below the size asked for.
            image.draft("RGB", (shrink_to, shrink_to))
        if image.width * image.height > MAX_PIXELS:
            raise InvalidPicture("Zdjęcie ma za dużą rozdzielczość.")
        image.load()
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError):
        raise InvalidPicture("To nie jest zdjęcie albo plik jest uszkodzony.") from None
    # Phones store the rotation in EXIF; apply it before the metadata is dropped.
    return ImageOps.exif_transpose(image)


def has_alpha(image) -> bool:
    return image.mode in ("RGBA", "LA", "PA") or (image.mode == "P" and "transparency" in image.info)
