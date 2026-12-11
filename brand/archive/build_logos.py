"""Build outlined EvLeaf logo SVGs from the Poppins font files."""

from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent
FONTS = ROOT / "fonts"
OUT = ROOT / "logos"

LIME = "#B6F034"
INK = "#141816"
WHITE = "#FFFFFF"
TAG = "#F4F7F2"
TAG_DARK = "#3C433C"

# Icon drawn in a 0 0 240 230 box, optically weighted for a lockup.
LEAF = "M130 12C144 50 184 100 162 152C150 178 128 198 110 186C74 158 52 108 82 56C96 38 118 40 130 12Z"
ICON = f"""
<g id="mark">
  <g transform="translate(4 10)">
    <g transform="translate(-16 -14)">
      <path fill="{{back}}" d="{LEAF}"/>
    </g>
    <path fill="{{front}}" d="{LEAF}"/>
    <path d="M114 40C106 52 108 60 116 68" fill="none" stroke="{{vein}}" stroke-width="8" stroke-linecap="round"/>
    <g transform="translate(112 162) rotate(-8)">
      <rect x="-11" y="-58" width="6.5" height="17" rx="3.2" fill="{{plug}}"/>
      <rect x="6" y="-58" width="6.5" height="17" rx="3.2" fill="{{plug}}"/>
      <rect x="-17" y="-43" width="36" height="12" rx="3.5" fill="{{plug}}"/>
      <path d="M-14-33h28v11c0 13-6 22-14 22s-14-9-14-22z" fill="{{plug}}"/>
      <path d="M0 1C-10 20-44 22-62 4" fill="none" stroke="{{cord}}" stroke-width="11" stroke-linecap="round"/>
    </g>
  </g>
</g>
"""


def load_font(name: str) -> TTFont:
    return TTFont(FONTS / name)


def text_path(font: TTFont, text: str, size: float, x: float, y: float, tracking: float = 0) -> tuple[str, float]:
    """Return an SVG path and the advance width. Y is the baseline."""
    glyph_set = font.getGlyphSet()
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    upem = font["head"].unitsPerEm
    scale = size / upem
    cursor = 0.0
    parts: list[str] = []
    for char in text:
        name = cmap[ord(char)]
        pen = SVGPathPen(glyph_set)
        transform = (scale, 0, 0, -scale, x + cursor, y)
        glyph_set[name].draw(TransformPen(pen, transform))
        commands = pen.getCommands()
        if commands:
            parts.append(commands)
        cursor += hmtx[name][0] * scale + tracking
    return " ".join(parts), cursor - (tracking if text else 0)


def icon(back: str, front: str, vein: str, cord: str, plug: str) -> str:
    return ICON.format(back=back, front=front, vein=vein, cord=cord, plug=plug)


def svg_doc(body: str, width: float, height: float) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:.1f} {height:.1f}" '
        f'width="{width:.0f}" height="{height:.0f}" role="img" aria-label="EvLeaf">\n'
        f"{body}\n</svg>\n"
    )


def horizontal(font_word, font_tag, *, ev, leaf, tag, back, front, vein, cord, plug, plate=None) -> str:
    word_size = 118
    tag_size = 30
    tracking = 3.2
    icon_scale = 1.05
    icon_w = 240 * icon_scale
    icon_h = 230 * icon_scale
    pad_x = 8
    pad_y = 10
    gap = 18

    ev_d, ev_w = text_path(font_word, "Ev", word_size, 0, 0)
    leaf_d, leaf_w = text_path(font_word, "Leaf", word_size, 0, 0)
    word_w = ev_w + leaf_w - 4
    tag_d, tag_w = text_path(font_tag, "EV Charging Station", tag_size, 0, 0, tracking)
    text_w = max(word_w, tag_w)

    width = pad_x + icon_w + gap + text_w + pad_x
    height = pad_y + max(icon_h, word_size + 18 + tag_size) + pad_y + 8

    icon_y = (height - icon_h) / 2 - 4
    text_x = pad_x + icon_w + gap
    word_y = height / 2 - 6
    tag_y = word_y + 46
    # Center the tagline under the wordmark.
    tag_x = text_x + (word_w - tag_w) / 2

    parts = []
    if plate:
        parts.append(f'<rect width="{width:.1f}" height="{height:.1f}" rx="28" fill="{plate}"/>')
    parts.append(
        f'<g transform="translate({pad_x:.1f} {icon_y:.1f}) scale({icon_scale})">'
        f"{icon(back, front, vein, cord, plug)}</g>"
    )
    parts.append(f'<path fill="{ev}" d="{ev_d}" transform="translate({text_x:.1f} {word_y:.1f})"/>')
    parts.append(
        f'<path fill="{leaf}" d="{leaf_d}" transform="translate({text_x + ev_w - 4:.1f} {word_y:.1f})"/>'
    )
    parts.append(f'<path fill="{tag}" d="{tag_d}" transform="translate({tag_x:.1f} {tag_y:.1f})"/>')
    return svg_doc("\n".join(parts), width, height)


def stacked(font_word, font_tag, *, ev, leaf, tag, back, front, vein, cord, plug) -> str:
    word_size = 92
    tag_size = 24
    tracking = 2.4
    scale = 0.92
    ev_d, ev_w = text_path(font_word, "Ev", word_size, 0, 0)
    leaf_d, leaf_w = text_path(font_word, "Leaf", word_size, 0, 0)
    word_w = ev_w + leaf_w - 3
    tag_d, tag_w = text_path(font_tag, "EV Charging Station", tag_size, 0, 0, tracking)
    icon_w = 240 * scale
    width = max(icon_w, word_w, tag_w) + 48
    height = 36 + 230 * scale + 24 + word_size + 40 + tag_size
    icon_x = (width - icon_w) / 2
    icon_y = 16
    word_x = (width - word_w) / 2
    word_y = icon_y + 230 * scale + word_size * 0.82
    tag_x = (width - tag_w) / 2
    tag_y = word_y + 40
    parts = [
        f'<g transform="translate({icon_x:.1f} {icon_y:.1f}) scale({scale})">{icon(back, front, vein, cord, plug)}</g>',
        f'<path fill="{ev}" d="{ev_d}" transform="translate({word_x:.1f} {word_y:.1f})"/>',
        f'<path fill="{leaf}" d="{leaf_d}" transform="translate({word_x + ev_w - 3:.1f} {word_y:.1f})"/>',
        f'<path fill="{tag}" d="{tag_d}" transform="translate({tag_x:.1f} {tag_y:.1f})"/>',
    ]
    return svg_doc("\n".join(parts), width, height)


def mark_only(*, back, front, vein, cord, plug, plate=None) -> str:
    pad = 16
    size = 240 + pad * 2
    body = []
    if plate:
        body.append(f'<rect width="{size}" height="{size}" rx="56" fill="{plate}"/>')
    body.append(f'<g transform="translate({pad} {pad})">{icon(back, front, vein, cord, plug)}</g>')
    return svg_doc("\n".join(body), size, size)


def wordmark(font_word, *, ev, leaf) -> str:
    size = 120
    ev_d, ev_w = text_path(font_word, "Ev", size, 0, 0)
    leaf_d, _leaf_w = text_path(font_word, "Leaf", size, 0, 0)
    width = ev_w + text_path(font_word, "Leaf", size, 0, 0)[1] + 8
    height = size * 1.15
    y = size * 0.92
    parts = [
        f'<path fill="{ev}" d="{ev_d}" transform="translate(0 {y:.1f})"/>',
        f'<path fill="{leaf}" d="{leaf_d}" transform="translate({ev_w - 4:.1f} {y:.1f})"/>',
    ]
    return svg_doc("\n".join(parts), width, height)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    word = load_font("Poppins-ExtraBold.ttf")
    tag = load_font("Poppins-SemiBold.ttf")

    green_back = "#147A30"
    green_front = "url(#leafFront)"
    # Gradient lives inside the icon group via a wrapper. Primary icon injects defs.
    files = {
        "logo-horizontal.svg": horizontal(
            word, tag,
            ev=WHITE, leaf=LIME, tag=TAG,
            back="#126E2C", front="#7EDC3A", vein=WHITE, cord=WHITE, plug=WHITE,
        ),
        "logo-horizontal-light.svg": horizontal(
            word, tag,
            ev=INK, leaf="#6FBF16", tag=TAG_DARK,
            back="#126E2C", front="#7EDC3A", vein=WHITE, cord=WHITE, plug=WHITE,
        ),
        "logo-stacked.svg": stacked(
            word, tag,
            ev=WHITE, leaf=LIME, tag=TAG,
            back="#126E2C", front="#7EDC3A", vein=WHITE, cord=WHITE, plug=WHITE,
        ),
        "logo-stacked-light.svg": stacked(
            word, tag,
            ev=INK, leaf="#6FBF16", tag=TAG_DARK,
            back="#126E2C", front="#7EDC3A", vein=WHITE, cord=WHITE, plug=WHITE,
        ),
        "logo-icon.svg": mark_only(
            back="#126E2C", front="#7EDC3A", vein=WHITE, cord=WHITE, plug=WHITE,
        ),
        "logo-icon-app.svg": mark_only(
            back="#126E2C", front="#7EDC3A", vein=WHITE, cord=WHITE, plug=WHITE,
            plate="#0C0E0D",
        ),
        "logo-mono-white.svg": horizontal(
            word, tag,
            ev=WHITE, leaf=WHITE, tag=WHITE,
            back=WHITE, front=WHITE, vein="#0C0E0D", cord=WHITE, plug=WHITE,
        ),
        "logo-wordmark.svg": wordmark(word, ev=WHITE, leaf=LIME),
        "logo-wordmark-light.svg": wordmark(word, ev=INK, leaf="#6FBF16"),
    }

    # Primary horizontal and stacked get a real leaf gradient.
    gradient = """
<defs>
  <linearGradient id="leafGrad" x1="0" y1="1" x2="1" y2="0">
    <stop offset="0" stop-color="#127A2E"/>
    <stop offset="0.48" stop-color="#5FCF38"/>
    <stop offset="1" stop-color="#D5F56A"/>
  </linearGradient>
  <linearGradient id="leafBackGrad" x1="0.2" y1="1" x2="0.9" y2="0">
    <stop offset="0" stop-color="#0C5C24"/>
    <stop offset="1" stop-color="#2F9E3C"/>
  </linearGradient>
</defs>
"""
    for name in (
        "logo-horizontal.svg",
        "logo-horizontal-light.svg",
        "logo-stacked.svg",
        "logo-stacked-light.svg",
        "logo-icon.svg",
        "logo-icon-app.svg",
    ):
        files[name] = files[name].replace('fill="#126E2C"', 'fill="url(#leafBackGrad)"', 1)
        files[name] = files[name].replace('fill="#7EDC3A"', 'fill="url(#leafGrad)"', 1)
        files[name] = files[name].replace("<g id=\"mark\">", gradient + "<g id=\"mark\">", 1)

    for name, content in files.items():
        (OUT / name).write_text(content, encoding="utf-8")
        print(name)


if __name__ == "__main__":
    main()
