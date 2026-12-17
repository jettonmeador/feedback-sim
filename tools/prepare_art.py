"""Prepare the scene art for the web.

Reads the original illustrations in assets/source/ and writes:

  assets/room.png               the empty meeting room, resized and compressed
  assets/marcus-<mood>.png      Marcus cut out of his own background and placed
                                at the desk on a transparent canvas the same
                                size as the room, so every layer lines up

The page stacks room.png and one marcus-*.png on top of each other and
crossfades between moods. Because every Marcus layer is a full-size canvas,
the CSS never needs per-image positions.

Usage (needs Python 3.10+):
  pip install "rembg[cpu]" pillow
  python tools/prepare_art.py             # all images
  python tools/prepare_art.py --no-cutout # skip background removal and use
                                          # the source images as they are

The first run downloads the isnet-general-use model (about 180 MB) from
GitHub. To replace a mood, drop a new square source image into assets/source
with the same name and run this again.
"""
import argparse
import pathlib

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "source"
OUT = ROOT / "assets"
MOODS = ["neutral", "defensive", "frustrated", "thoughtful", "relieved", "surprised"]

WIDTH = 1600  # output width; the room keeps its 16:9 shape

# Where Marcus sits, in the coordinates of the 2000 x 1125 room source.
SCALE = 0.56   # how much to shrink a 2000px Marcus source
CENTER_X = 1330  # his body's centre lines up with the chair
DESK_Y = 840     # his forearms rest on the desk top here
SOURCE_DESK_Y = 1640  # the matching desk line in the Marcus sources


def save_png(img, path, colors=256):
    """Palette-quantize to keep PNGs small. Grain survives well at 256 colors."""
    if img.mode == "RGBA":
        q = img.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
    else:
        q = img.convert("RGB").quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    q.save(path, optimize=True)
    print(f"  {path.relative_to(ROOT)}  {path.stat().st_size // 1024} KB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-cutout", action="store_true")
    args = ap.parse_args()

    room = Image.open(SRC / "room.webp").convert("RGBA")
    rw, rh = room.size
    out_size = (WIDTH, round(WIDTH * rh / rw))
    save_png(room.resize(out_size, Image.LANCZOS), OUT / "room.png")

    session = None
    if not args.no_cutout:
        from rembg import new_session
        session = new_session("isnet-general-use")

    for mood in MOODS:
        src = Image.open(SRC / f"marcus-{mood}.webp").convert("RGB")
        if session is None:
            # Fallback: the full scene, cropped to the room's shape.
            w, h = src.size
            crop_h = round(w * rh / rw)
            top = max(0, min(h - crop_h, round(h * 0.2)))
            layer = src.crop((0, top, w, top + crop_h)).convert("RGBA")
        else:
            from rembg import remove
            cut = remove(src, session=session)
            s = SCALE * 2000 / src.width
            cut = cut.resize((round(cut.width * s), round(cut.height * s)), Image.LANCZOS)
            layer = Image.new("RGBA", (rw, rh), (0, 0, 0, 0))
            x = round(CENTER_X - (src.width / 2) * s)
            y = round(DESK_Y - SOURCE_DESK_Y * s)
            layer.paste(cut, (x, y), cut)
        save_png(layer.resize(out_size, Image.LANCZOS), OUT / f"marcus-{mood}.png")


if __name__ == "__main__":
    main()
