"""Read the adjacent colored and script words of the Planty Life package logo."""

import io
import subprocess

from PIL import Image, ImageOps


def _words(image, native_command):
    jpeg = io.BytesIO()
    image.convert("RGB").save(jpeg, format="JPEG", quality=94)
    result = subprocess.run([*native_command, "--logo"], input=jpeg.getvalue(), capture_output=True,
                            check=True, timeout=20)
    for line in result.stdout.decode().splitlines():
        word, x, y, width, height = line.split()
        yield word, float(x), float(y), float(width), float(height)


def read_planty_logo(jpeg, native_command):
    """Return the full printed name only after observing both words in the same logo."""
    with Image.open(io.BytesIO(jpeg)) as source:
        rgb = source.convert("RGB")
    # The red channel contrasts the turquoise block letters against the box.
    boxes = [(width * rgb.width, x * rgb.width, (1 - y - height) * rgb.height)
             for word, x, y, width, height in _words(rgb.getchannel("R"), native_command)
             if word == "planty" and width * rgb.width > height * rgb.height]
    if not boxes:
        return ""
    word_width, left, top = max(boxes)
    # The italic “life” overlaps the lower left of “Planty”. Inspect a small
    # region relative to the observed word so unrelated text cannot supply it.
    crop = (round(left - .07 * word_width), round(top + .18 * word_width),
            round(left + .60 * word_width), round(top + .52 * word_width))
    if crop[2] <= crop[0] or crop[3] <= crop[1]:
        return ""
    ink = ImageOps.autocontrast(rgb.getchannel("B").crop(crop), cutoff=(0, 1))
    height = max(1, round(ink.height * 240 / ink.width))
    ink = ink.resize((240, height), Image.Resampling.LANCZOS)
    # The white margin keeps Vision from discarding letters near the crop edge.
    words = _words(ImageOps.expand(ink, border=25, fill=255), native_command)
    return "Planty Life" if any(word == "life" for word, *_ in words) else ""
