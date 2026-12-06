#!/usr/bin/env python3
"""Writes the MSIX package's logos (packaging/msix/Assets) from icons/source.png: the app's
rounded square alone, without the shadow and margin a Mac icon has around it, at every scale and
target size the Start menu, the taskbar, the Store and the tiles ask for. makepri indexes them by
their names (scale-200, targetsize-24_altform-unplated), so the manifest names each logo once.
Run again after the icon changes: python3 scripts/msix-assets.py (needs Pillow)."""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "packaging" / "msix" / "Assets"
# The rounded square inside icons/source.png (1024 by 1024), shadow and margin left out.
SQUARE = (100, 100, 925, 925)
SCALES = (100, 125, 150, 200, 400)


def icon():
    return Image.open(ROOT / "icons" / "source.png").convert("RGBA").crop(SQUARE)


def square(size):
    """The icon filling a square of `size`."""
    return icon().resize((size, size), Image.LANCZOS)


def placed(width, height, share):
    """The icon centred on a transparent `width` by `height`, `share` of its height tall."""
    side = round(height * share)
    canvas = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    canvas.alpha_composite(square(side), ((width - side) // 2, (height - side) // 2))
    return canvas


def save(image, name):
    image.save(OUT / name, optimize=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.png"):
        old.unlink()
    for scale in SCALES:
        k = scale / 100
        save(square(round(44 * k)), f"Square44x44Logo.scale-{scale}.png")
        save(placed(round(150 * k), round(150 * k), 0.66), f"Square150x150Logo.scale-{scale}.png")
        save(placed(round(310 * k), round(150 * k), 0.66), f"Wide310x150Logo.scale-{scale}.png")
        save(square(round(50 * k)), f"StoreLogo.scale-{scale}.png")
    for scale in (100, 200):
        k = scale / 100
        save(placed(round(620 * k), round(300 * k), 0.66), f"SplashScreen.scale-{scale}.png")
    # The taskbar, the title bar and Explorer take these, by pixel size; the unplated ones are
    # drawn without the accent colour behind them.
    for size in (16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256):
        save(square(size), f"Square44x44Logo.targetsize-{size}.png")
        save(square(size), f"Square44x44Logo.targetsize-{size}_altform-unplated.png")
        save(square(size), f"Square44x44Logo.targetsize-{size}_altform-lightunplated.png")
    print(f"{len(list(OUT.glob('*.png')))} logos in {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
