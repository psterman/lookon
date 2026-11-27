"""Rasterize the Lookon mark (same geometry as icons/logo.svg) to crisp PNGs.

Chrome toolbar/action icons must be PNG — SVG is not allowed there.
Sidepanel/FAB use logo.svg (or inline SVG) directly.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "icons"
GREEN_TOP = (34, 197, 94, 255)
GREEN_BOT = (21, 128, 61, 255)
WHITE = (255, 255, 255, 255)
SIZES = (16, 32, 48, 128)
MASTER = 512


def _lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(4))


def draw_logo(size: int, *, bold: bool = False) -> Image.Image:
    """Paint the same mark as logo.svg into a size×size RGBA image."""
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = 1 if size >= 32 else 0.5
    for y in range(size):
        t = y / max(1, size - 1)
        col = _lerp(GREEN_TOP, GREEN_BOT, t)
        d.line([(0, y), (size, y)], fill=col)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((pad, pad, size - 1 - pad, size - 1 - pad), fill=255)
    clear = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    im = Image.composite(im, clear, mask)

    # Soft highlight (logo.svg circle 46,38 r=26 @ .14)
    hi = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    hx, hy, hr = 46 * size / 128, 38 * size / 128, 26 * size / 128
    ImageDraw.Draw(hi).ellipse((hx - hr, hy - hr, hx + hr, hy + hr), fill=(255, 255, 255, 36))
    im = Image.alpha_composite(im, hi)
    d = ImageDraw.Draw(im)

    s = size / 128.0
    # logo.svg: capsule 34,14 60×100 rx=30 sw=10; eye rx22 ry15 sw=9; pupil r=8.5
    cap_sw = (12 if bold else 10) * s
    eye_sw = (11 if bold else 9) * s
    pupil_r = (9.5 if bold else 8.5) * s

    x0, y0, w, h = 34 * s, 14 * s, 60 * s, 100 * s
    d.rounded_rectangle(
        (x0, y0, x0 + w, y0 + h),
        radius=30 * s,
        outline=WHITE,
        width=max(1, round(cap_sw)),
    )
    ex, ey, rx, ry = 64 * s, 64 * s, 22 * s, 15 * s
    d.ellipse(
        (ex - rx, ey - ry, ex + rx, ey + ry),
        outline=WHITE,
        width=max(1, round(eye_sw)),
    )
    d.ellipse(
        (ex - pupil_r, ey - pupil_r, ex + pupil_r, ey + pupil_r),
        fill=WHITE,
    )
    return im


def main() -> None:
    master = draw_logo(MASTER, bold=False)
    bold_master = draw_logo(MASTER, bold=True)
    for s in SIZES:
        src = bold_master if s <= 32 else master
        out = src.resize((s, s), Image.Resampling.LANCZOS)
        out.save(ICONS / f"icon{s}.png", optimize=True)
        print(f"wrote icon{s}.png{' (bold)' if s <= 32 else ''}")
    print("done")


if __name__ == "__main__":
    main()
