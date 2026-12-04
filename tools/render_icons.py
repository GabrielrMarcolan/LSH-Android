"""Draws the phone's PNG icons from the PC app (run by hand with the PC's Python; the app
ships the PNGs, nothing at runtime needs Python):

    python -X utf8 tools/render_icons.py [path/to/ProjectConsole]

1. assets/icons/arsenal/<key>.png: each arsenal icon's line drawing (``qt_icons._DRAW``,
   the PC's RESOURCES page icons) alone, white on transparent, 96x96. The phone draws the
   tinted tile around it (src/ui/ItemIcon.tsx) and tints the glyph.
2. assets/icons/tabs/{chat,ficha,mapa,batalha,mais}.png: the tab bar glyphs, drawn in the
   same line style (40-unit box, 2-unit round pen), white on transparent, 96x96.
3. The launcher icon from the PC's icon.ico (the LSH icon): icon.png, the adaptive icon's
   foreground / background / monochrome layers, splash-icon.png and favicon.png.

Needs PySide6 and Pillow (the PC's dev environment has both).
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
PC = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else APP.parent / "ProjectConsole"
sys.path.insert(0, str(PC / "app"))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
if os.name == "nt":
    # (the offscreen platform finds no fonts by itself: the laptop's ">_" needs them)
    os.environ.setdefault("QT_QPA_FONTDIR", os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts"))

from PIL import Image, ImageChops  # noqa: E402
from PySide6.QtCore import QPointF, QRectF, Qt  # noqa: E402
from PySide6.QtGui import QColor, QGuiApplication, QImage, QPainter, QPainterPath, QPen  # noqa: E402

import qt_icons  # noqa: E402
from arsenal_icons import ICON_KEYS  # noqa: E402

SIZE = 96
WHITE = QColor("#ffffff")
APP_BG = (0x07, 0x0B, 0x09, 255)       # src/theme.ts colors.bg (app.json backgroundColor)
ASSETS = APP / "assets"


# ------------------------------------------------------------------ line drawing
def _glyph(draw, size=SIZE):
    """A size x size transparent image with ``draw(painter)`` in the arsenal icons' 40-unit box,
    white 2-unit round pen (qt_icons.arsenal_icon without the tile)."""
    image = QImage(size, size, QImage.Format.Format_ARGB32_Premultiplied)
    image.fill(Qt.GlobalColor.transparent)
    painter = QPainter(image)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
    painter.setRenderHint(QPainter.RenderHint.TextAntialiasing)
    painter.translate(size / 2, size / 2)
    painter.scale(size / 40.0, size / 40.0)
    pen = QPen(WHITE, 2.0)
    pen.setCapStyle(Qt.PenCapStyle.RoundCap)
    pen.setJoinStyle(Qt.PenJoinStyle.RoundJoin)
    painter.setPen(pen)
    painter.setBrush(Qt.BrushStyle.NoBrush)
    draw(painter)
    painter.end()
    return image


def _dot(p, x, y, r):
    p.save()
    p.setBrush(WHITE)
    p.drawEllipse(QPointF(x, y), r, r)
    p.restore()


def _tab_chat(p):
    path = QPainterPath()
    path.addRoundedRect(QRectF(-14, -12, 28, 19), 4, 4)
    tail = QPainterPath()
    tail.moveTo(-7, 6)
    tail.lineTo(-10, 13)
    tail.lineTo(-1, 6)
    p.drawPath(path.united(tail))
    for x in (-6, 0, 6):
        _dot(p, x, -2.5, 1.4)


def _tab_ficha(p):
    p.drawRoundedRect(QRectF(-15, -11, 30, 22), 3, 3)
    p.drawEllipse(QPointF(-7, -3), 3.2, 3.2)
    p.drawArc(QRectF(-12.5, 2, 11, 9), 0, 180 * 16)
    for y in (-4, 1, 6):
        p.drawLine(QPointF(3, y), QPointF(11 if y < 6 else 8, y))


def _tab_mapa(p):
    outline = QPainterPath()
    outline.moveTo(-15, -9)
    outline.lineTo(-5, -13)
    outline.lineTo(5, -9)
    outline.lineTo(15, -13)
    outline.lineTo(15, 9)
    outline.lineTo(5, 13)
    outline.lineTo(-5, 9)
    outline.lineTo(-15, 13)
    outline.closeSubpath()
    p.drawPath(outline)
    p.drawLine(QPointF(-5, -13), QPointF(-5, 9))
    p.drawLine(QPointF(5, -9), QPointF(5, -4))
    # the pin (clears the map under it so it reads at 24 dp)
    pin = QPainterPath()
    pin.moveTo(5, 9)
    pin.cubicTo(-2, 1, -1, -7, 5, -7)
    pin.cubicTo(11, -7, 12, 1, 5, 9)
    p.save()
    p.setCompositionMode(QPainter.CompositionMode.CompositionMode_Clear)
    p.setBrush(Qt.GlobalColor.black)
    p.setPen(QPen(Qt.GlobalColor.black, 5.0))
    p.drawPath(pin)
    p.restore()
    p.drawPath(pin)
    p.drawEllipse(QPointF(5, -1.5), 2.2, 2.2)


def _tab_batalha(p):
    p.drawEllipse(QPointF(0, 0), 10, 10)
    for angle in (0, 90, 180, 270):
        p.save()
        p.rotate(angle)
        p.drawLine(QPointF(5, 0), QPointF(15, 0))
        p.restore()
    _dot(p, 0, 0, 1.8)


def _tab_mais(p):
    p.drawRoundedRect(QRectF(-14, -14, 28, 28), 6, 6)
    for x in (-6.5, 0, 6.5):
        _dot(p, x, 0, 2.2)


TABS = {"chat": _tab_chat, "ficha": _tab_ficha, "mapa": _tab_mapa, "batalha": _tab_batalha, "mais": _tab_mais}


def render_glyphs():
    arsenal = ASSETS / "icons" / "arsenal"
    tabs = ASSETS / "icons" / "tabs"
    arsenal.mkdir(parents=True, exist_ok=True)
    tabs.mkdir(parents=True, exist_ok=True)
    for key in ICON_KEYS:
        draw = qt_icons._DRAW[key]
        _glyph(lambda p, draw=draw: draw(p, WHITE)).save(str(arsenal / f"{key}.png"))
    for name, draw in TABS.items():
        _glyph(draw).save(str(tabs / f"{name}.png"))
    return len(ICON_KEYS), len(TABS)


# ------------------------------------------------------------------ launcher icon
def _lsh_icon():
    """The LSH icon (icon.ico's 256x256 frame) cropped to its drawing (the disc)."""
    ico = Image.open(PC / "icon.ico")
    ico.size = (256, 256)
    icon = ico.convert("RGBA")
    return icon.crop(icon.getbbox())


def _centred(icon, canvas, side, background=(0, 0, 0, 0)):
    out = Image.new("RGBA", (canvas, canvas), background)
    scaled = icon.resize((side, round(icon.height * side / icon.width)), Image.Resampling.LANCZOS)
    out.alpha_composite(scaled, ((canvas - scaled.width) // 2, (canvas - scaled.height) // 2))
    return out


def render_launcher():
    icon = _lsh_icon()
    # legacy / store icon: the disc on the app background
    _centred(icon, 1024, 820, APP_BG).convert("RGB").save(ASSETS / "icon.png")
    # adaptive icon (108 dp = 432 px): the disc inside the 66 dp safe circle (264 px), centred
    _centred(icon, 432, 264).save(ASSETS / "android-icon-foreground.png")
    Image.new("RGB", (432, 432), APP_BG[:3]).save(ASSETS / "android-icon-background.png")
    # themed (monochrome) icon: Android tints the alpha, so keep the white drawing, not the whole disc
    fg = _centred(icon, 432, 264)
    r, g, b, a = fg.split()
    light = Image.merge("RGB", (r, g, b)).convert("L").point(lambda v: 0 if v < 110 else min(255, (v - 110) * 2))
    alpha = ImageChops.multiply(light, a)
    mono = Image.new("RGBA", (432, 432), (255, 255, 255, 0))
    mono.putalpha(alpha)
    mono.save(ASSETS / "android-icon-monochrome.png")
    _centred(icon, 200, 200).save(ASSETS / "splash-icon.png")
    _centred(icon, 48, 46).save(ASSETS / "favicon.png")


def main():
    app = QGuiApplication.instance() or QGuiApplication(sys.argv[:1])  # noqa: F841 (fonts for ">_")
    arsenal, tabs = render_glyphs()
    render_launcher()
    print(f"{arsenal} arsenal icons, {tabs} tab icons and the LSH launcher icon written under {ASSETS}")


if __name__ == "__main__":
    main()
