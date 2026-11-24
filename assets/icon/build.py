#!/usr/bin/env python3
"""
The app's icon, and the five other files it has to be at the same time.

`mascot.svg` is the drawing, exactly as it comes out of Figma. Everything in
`assets/images/` that shows the mascot is rendered from it, so there is one place
to change the icon rather than eight PNGs to keep in step.

The variants are not different drawings; they are the same one painted again. iOS
asks for a light, a dark and a tinted icon, and Android for a foreground, a
background and a monochrome layer that its launcher masks. Only the colours and
how much of the artboard is shown differ:

- dark lays the ground in the line colour, so the body falls back into it and what
  is left is the outline, the eyes and the sparks — the same shape read at night.
- tinted is drawn in greys from the start. iOS keeps luminance and throws hue
  away, so leaving it to the system means it guesses.
- the Android layers show the whole mascot rather than the crop, because a
  launcher cuts the corners off whatever it is given and the crop's own edges
  would be cut twice.

Run it with rsvg-convert on the path (`brew install librsvg`):

    python3 assets/icon/build.py assets/images
"""

import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = (HERE / "mascot.svg").read_text()

# The drawing's own colours, named for what they are in it.
TOKENS = {
    "#F0E4FC": "__BG__",
    "#C59AF0": "__BODY__",
    "#4B2C78": "__LINE__",
    '"white"': '"__EYEWHITE__"',
    "#FFFFFF": "__EYEWHITE__",
    "#FFBA00": "__SPARK__",
}

TEMPLATE = SRC
for colour, token in TOKENS.items():
    TEMPLATE = TEMPLATE.replace(colour, token)

LIGHT = {"BG": "#F0E4FC", "BODY": "#C59AF0", "LINE": "#4B2C78", "EYEWHITE": "#FFFFFF", "SPARK": "#FFBA00"}
DARK = {"BG": "#4B2C78", "BODY": "#4B2C78", "LINE": "#FFFFFF", "EYEWHITE": "#4B2C78", "SPARK": "#FFBA00"}
TINTED = {"BG": "#000000", "BODY": "#000000", "LINE": "#FFFFFF", "EYEWHITE": "#000000", "SPARK": "#9B9B9B"}
ANDROID_FG = {"BG": "none", "BODY": "#C59AF0", "LINE": "#4B2C78", "EYEWHITE": "#FFFFFF", "SPARK": "#FFBA00"}
MONO = {"BG": "none", "BODY": "#000000", "LINE": "#000000", "EYEWHITE": "#FFFFFF", "SPARK": "#000000"}

# The whole mascot with room around it, for the layers a launcher masks.
WHOLE = "-72 -21 361 361"


def painted(paint, view_box=None):
    out = TEMPLATE
    for key, value in paint.items():
        out = out.replace(f"__{key}__", value)
    if view_box:
        out = out.replace('viewBox="0 0 256 256"', f'viewBox="{view_box}"', 1)
        # Showing the whole mascot means not cutting it at the artboard.
        out = re.sub(r' clip-path="url\(#clip0_0_10\)"', "", out)
    return out


def render(out_dir, name, paint, size, view_box=None):
    svg_path = Path(tempfile.gettempdir()) / f"memq-icon-{name}.svg"
    svg_path.write_text(painted(paint, view_box))
    subprocess.run(
        ["rsvg-convert", "-w", str(size), "-h", str(size), "-o", str(out_dir / f"{name}.png"), str(svg_path)],
        check=True,
    )


def main(out_dir):
    out_dir.mkdir(parents=True, exist_ok=True)
    render(out_dir, "icon", LIGHT, 1024)
    render(out_dir, "icon-ios-light", LIGHT, 1024)
    render(out_dir, "icon-ios-dark", DARK, 1024)
    render(out_dir, "icon-ios-tinted", TINTED, 1024)
    render(out_dir, "android-icon-foreground", ANDROID_FG, 1024, WHOLE)
    render(out_dir, "android-icon-monochrome", MONO, 1024, WHOLE)
    render(out_dir, "favicon", LIGHT, 196)

    # A flat ground under the mask, in the drawing's own background colour.
    flat = Path(tempfile.gettempdir()) / "memq-icon-background.svg"
    flat.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">'
                    '<rect width="256" height="256" fill="#F0E4FC"/></svg>')
    subprocess.run(["rsvg-convert", "-w", "1024", "-h", "1024",
                    "-o", str(out_dir / "android-icon-background.png"), str(flat)], check=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "out")
