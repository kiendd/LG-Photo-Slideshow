#!/usr/bin/env python3
"""Deterministic generator for LG Slideshow webOS brand assets and preview sheet.

Generates:
  - assets/brand/logo.svg             (white vector mark on transparent background)
  - assets/brand/favicon.svg          (LG Heritage Red rounded badge + white mark)
  - assets/brand/icon.png             (80x80 RGBA transparent PNG)
  - assets/brand/largeIcon.png        (130x130 RGBA transparent PNG)
  - assets/brand/splashBackground.png (1920x1080 dark gradient launch screen)
  - Optional --preview <path>         (1600x980 composite visual review sheet)
"""

from __future__ import annotations

import argparse
import math
import random
from pathlib import Path
from typing import Tuple

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "brand"
FONT_PATH = ROOT / "tv-native" / "assets" / "font.ttf"

# Official LG Heritage Red
LG_RED = (165, 0, 52)
LG_RED_HEX = "#A50034"

# Canonical 1024x1024 coordinate space geometry
VIEWBOX = 1024.0

# Subtle stacked photo deck tab peeking cleanly behind the top edge
BACK_DECK = (232.0, 182.0, 792.0, 268.0, 38.0)
BACK_DECK_CLIP_Y = 238.0  # unified 36px transparent gap above main row (y=274)
BACK_DECK_ALPHA = 0.42

# Main bento photo collage tiles
LEFT_TILE = (144.0, 274.0, 592.0, 826.0, 56.0)   # 448x552 solid white
TOP_RIGHT = (628.0, 274.0, 880.0, 532.0, 48.0)   # 252x258 white 88%
BOT_RIGHT = (628.0, 568.0, 880.0, 826.0, 48.0)   # 252x258 white 62%
TOP_RIGHT_ALPHA = 0.88
BOT_RIGHT_ALPHA = 0.62

# Rounded Play triangle cutout inside the left photo tile (optically centered)
PLAY_VERTICES = (
    (306.0, 456.0),
    (472.0, 550.0),
    (306.0, 644.0),
)
PLAY_CORNER_RADIUS = 22.0


def rounded_triangle_geometry(
    vertices: Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]],
    radius: float,
):
    """Return fillet circles (cx, cy, r) and tangent polygon vertices for a rounded triangle."""
    pts = list(vertices)
    centers = []
    tangents = []
    for i in range(3):
        p_prev = pts[(i - 1) % 3]
        p_curr = pts[i]
        p_next = pts[(i + 1) % 3]

        v1 = (p_prev[0] - p_curr[0], p_prev[1] - p_curr[1])
        v2 = (p_next[0] - p_curr[0], p_next[1] - p_curr[1])
        len1 = math.hypot(*v1)
        len2 = math.hypot(*v2)
        u1 = (v1[0] / len1, v1[1] / len1)
        u2 = (v2[0] / len2, v2[1] / len2)

        dot = max(-1.0, min(1.0, u1[0] * u2[0] + u1[1] * u2[1]))
        angle = math.acos(dot)
        half = angle / 2.0
        tan_dist = radius / math.tan(half)
        center_dist = radius / math.sin(half)

        bisector = (u1[0] + u2[0], u1[1] + u2[1])
        b_len = math.hypot(*bisector)
        ub = (bisector[0] / b_len, bisector[1] / b_len)

        cx = p_curr[0] + ub[0] * center_dist
        cy = p_curr[1] + ub[1] * center_dist
        t1 = (p_curr[0] + u1[0] * tan_dist, p_curr[1] + u1[1] * tan_dist)
        t2 = (p_curr[0] + u2[0] * tan_dist, p_curr[1] + u2[1] * tan_dist)
        centers.append((cx, cy, radius))
        tangents.append((t1, t2))
    return centers, tangents


def rounded_triangle_svg_path(
    vertices: Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]],
    radius: float,
) -> str:
    """Build an exact SVG path string with circular arc fillets."""
    centers, tangents = rounded_triangle_geometry(vertices, radius)
    # Determine orientation (positive = CW in screen y-down coords)
    x0, y0 = vertices[0]
    x1, y1 = vertices[1]
    x2, y2 = vertices[2]
    cross = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
    sweep = 1 if cross > 0 else 0

    parts = [f"M {tangents[0][0][0]:.2f} {tangents[0][0][1]:.2f}"]
    for i in range(3):
        _, t2 = tangents[i]
        t1_next = tangents[(i + 1) % 3][0]
        parts.append(f"A {radius:.2f} {radius:.2f} 0 0 {sweep} {t2[0]:.2f} {t2[1]:.2f}")
        parts.append(f"L {t1_next[0]:.2f} {t1_next[1]:.2f}")
    parts.append("Z")
    return " ".join(parts)


def draw_rounded_triangle_mask(size: int, scale: float) -> Image.Image:
    """Draw a smooth single-channel ('L') mask of the rounded Play triangle."""
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    scaled_verts = tuple((x * scale, y * scale) for x, y in PLAY_VERTICES)
    centers, tangents = rounded_triangle_geometry(scaled_verts, PLAY_CORNER_RADIUS * scale)

    # Central hexagon connecting all tangent points
    hex_pts = []
    for t1, t2 in tangents:
        hex_pts.append(t1)
        hex_pts.append(t2)
    draw.polygon(hex_pts, fill=255)

    # Rounded corner fillet circles
    for cx, cy, r in centers:
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)

    return mask


def render_brand_mark(target_size: int, supersample: int = 8) -> Image.Image:
    """Render the transparent white bento collage + Play cutout mark at target_size."""
    hi = target_size * supersample
    scale = hi / VIEWBOX

    canvas = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))

    # 1. Back stacked photo deck tab (clipped cleanly at BACK_DECK_CLIP_Y)
    back_layer = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    back_draw = ImageDraw.Draw(back_layer)
    x0, y0, x1, y1, r = BACK_DECK
    back_draw.rounded_rectangle(
        (x0 * scale, y0 * scale, x1 * scale, y1 * scale),
        radius=r * scale,
        fill=(255, 255, 255, round(255 * BACK_DECK_ALPHA)),
    )
    clip_y_px = int(round(BACK_DECK_CLIP_Y * scale))
    clear_box = Image.new("RGBA", (hi, hi - clip_y_px), (0, 0, 0, 0))
    back_layer.paste(clear_box, (0, clip_y_px))
    canvas = Image.alpha_composite(canvas, back_layer)

    # 2. Primary left tile with true transparent Play triangle cutout
    left_alpha = Image.new("L", (hi, hi), 0)
    left_draw = ImageDraw.Draw(left_alpha)
    x0, y0, x1, y1, r = LEFT_TILE
    left_draw.rounded_rectangle(
        (x0 * scale, y0 * scale, x1 * scale, y1 * scale),
        radius=r * scale,
        fill=255,
    )
    play_mask = draw_rounded_triangle_mask(hi, scale)
    left_alpha = ImageChops.subtract(left_alpha, play_mask)
    left_layer = Image.new("RGBA", (hi, hi), (255, 255, 255, 255))
    left_layer.putalpha(left_alpha)
    canvas = Image.alpha_composite(canvas, left_layer)

    # 3. Top-right photo tile
    tr_layer = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    tr_draw = ImageDraw.Draw(tr_layer)
    x0, y0, x1, y1, r = TOP_RIGHT
    tr_draw.rounded_rectangle(
        (x0 * scale, y0 * scale, x1 * scale, y1 * scale),
        radius=r * scale,
        fill=(255, 255, 255, round(255 * TOP_RIGHT_ALPHA)),
    )
    canvas = Image.alpha_composite(canvas, tr_layer)

    # 4. Bottom-right photo tile
    br_layer = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    br_draw = ImageDraw.Draw(br_layer)
    x0, y0, x1, y1, r = BOT_RIGHT
    br_draw.rounded_rectangle(
        (x0 * scale, y0 * scale, x1 * scale, y1 * scale),
        radius=r * scale,
        fill=(255, 255, 255, round(255 * BOT_RIGHT_ALPHA)),
    )
    canvas = Image.alpha_composite(canvas, br_layer)

    out = canvas.resize((target_size, target_size), Image.Resampling.LANCZOS)

    # Strict RGBA corner transparency check
    for pt in ((0, 0), (target_size - 1, 0), (0, target_size - 1), (target_size - 1, target_size - 1)):
        if out.getpixel(pt)[3] != 0:
            raise RuntimeError(f"Expected transparent corner at {pt}, got {out.getpixel(pt)}")
    return out


def build_logo_svg() -> str:
    play_d = rounded_triangle_svg_path(PLAY_VERTICES, PLAY_CORNER_RADIUS)
    bx0, by0, bx1, by1, br = BACK_DECK
    lx0, ly0, lx1, ly1, lr = LEFT_TILE
    tx0, ty0, tx1, ty1, tr = TOP_RIGHT
    rx0, ry0, rx1, ry1, rr = BOT_RIGHT
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" fill="none">
  <defs>
    <clipPath id="deck-clip">
      <rect x="0" y="0" width="1024" height="{BACK_DECK_CLIP_Y:.0f}" />
    </clipPath>
    <mask id="play-cutout">
      <rect x="0" y="0" width="1024" height="1024" fill="#FFFFFF" />
      <path d="{play_d}" fill="#000000" />
    </mask>
  </defs>
  <rect x="{bx0:.0f}" y="{by0:.0f}" width="{bx1 - bx0:.0f}" height="{by1 - by0:.0f}" rx="{br:.0f}" fill="#FFFFFF" fill-opacity="{BACK_DECK_ALPHA:.2f}" clip-path="url(#deck-clip)" />
  <rect x="{lx0:.0f}" y="{ly0:.0f}" width="{lx1 - lx0:.0f}" height="{ly1 - ly0:.0f}" rx="{lr:.0f}" fill="#FFFFFF" mask="url(#play-cutout)" />
  <rect x="{tx0:.0f}" y="{ty0:.0f}" width="{tx1 - tx0:.0f}" height="{ty1 - ty0:.0f}" rx="{tr:.0f}" fill="#FFFFFF" fill-opacity="{TOP_RIGHT_ALPHA:.2f}" />
  <rect x="{rx0:.0f}" y="{ry0:.0f}" width="{rx1 - rx0:.0f}" height="{ry1 - ry0:.0f}" rx="{rr:.0f}" fill="#FFFFFF" fill-opacity="{BOT_RIGHT_ALPHA:.2f}" />
</svg>
"""


def build_favicon_svg() -> str:
    play_d = rounded_triangle_svg_path(PLAY_VERTICES, PLAY_CORNER_RADIUS)
    bx0, by0, bx1, by1, br = BACK_DECK
    lx0, ly0, lx1, ly1, lr = LEFT_TILE
    tx0, ty0, tx1, ty1, tr = TOP_RIGHT
    rx0, ry0, rx1, ry1, rr = BOT_RIGHT
    # Scale the 1024 mark slightly inward (0.80) so it breathes cleanly inside the rounded badge
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" fill="none">
  <defs>
    <clipPath id="deck-clip">
      <rect x="0" y="0" width="1024" height="{BACK_DECK_CLIP_Y:.0f}" />
    </clipPath>
  </defs>
  <rect x="0" y="0" width="1024" height="1024" rx="220" fill="{LG_RED_HEX}" />
  <g transform="translate(512 512) scale(0.82) translate(-512 -512)">
    <rect x="{bx0:.0f}" y="{by0:.0f}" width="{bx1 - bx0:.0f}" height="{by1 - by0:.0f}" rx="{br:.0f}" fill="#FFFFFF" fill-opacity="{BACK_DECK_ALPHA:.2f}" clip-path="url(#deck-clip)" />
    <rect x="{lx0:.0f}" y="{ly0:.0f}" width="{lx1 - lx0:.0f}" height="{ly1 - ly0:.0f}" rx="{lr:.0f}" fill="#FFFFFF" />
    <path d="{play_d}" fill="{LG_RED_HEX}" />
    <rect x="{tx0:.0f}" y="{ty0:.0f}" width="{tx1 - tx0:.0f}" height="{ty1 - ty0:.0f}" rx="{tr:.0f}" fill="#FFFFFF" fill-opacity="{TOP_RIGHT_ALPHA:.2f}" />
    <rect x="{rx0:.0f}" y="{ry0:.0f}" width="{rx1 - rx0:.0f}" height="{ry1 - ry0:.0f}" rx="{rr:.0f}" fill="#FFFFFF" fill-opacity="{BOT_RIGHT_ALPHA:.2f}" />
  </g>
</svg>
"""


def make_radial_bg(width: int, height: int, cx: float, cy: float, radius: float,
                   inner_rgb: Tuple[int, int, int], outer_rgb: Tuple[int, int, int],
                   seed: int = 42) -> Image.Image:
    """Create a smooth band-free radial gradient image computed on a half-res grid + dither."""
    gw, gh = width // 2, height // 2
    rng = random.Random(seed)
    px_data = bytearray(gw * gh * 3)
    idx = 0
    cx_g = cx / 2.0
    cy_g = cy / 2.0
    rad_g = radius / 2.0
    dr = inner_rgb[0] - outer_rgb[0]
    dg = inner_rgb[1] - outer_rgb[1]
    db = inner_rgb[2] - outer_rgb[2]

    for y in range(gh):
        dy = y - cy_g
        dy2 = dy * dy
        for x in range(gw):
            dx = x - cx_g
            dist = math.sqrt(dx * dx + dy2) / rad_g
            if dist >= 1.0:
                t = 0.0
            else:
                # Smooth cosine ease-out glow
                t = 0.5 * (1.0 + math.cos(math.pi * dist))
                t = t * t
            jitter = (rng.random() - 0.5) * 0.9
            px_data[idx] = max(0, min(255, int(round(outer_rgb[0] + dr * t + jitter))))
            px_data[idx + 1] = max(0, min(255, int(round(outer_rgb[1] + dg * t + jitter))))
            px_data[idx + 2] = max(0, min(255, int(round(outer_rgb[2] + db * t + jitter))))
            idx += 3

    small = Image.frombytes("RGB", (gw, gh), bytes(px_data))
    return small.resize((width, height), Image.Resampling.BICUBIC)


def load_font(size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_PATH), size=size)


def render_splash_background() -> Image.Image:
    """Render minimal 1920x1080 dark launch screen with centered LG Red emblem."""
    W, H = 1920, 1080
    bg = make_radial_bg(
        W, H,
        cx=960.0, cy=485.0, radius=880.0,
        inner_rgb=(46, 8, 22),   # subtle deep crimson glow
        outer_rgb=(10, 12, 18),  # deep charcoal #0A0C12
    ).convert("RGBA")

    # Secondary gentle edge vignette
    emblem_size = 216
    emblem_r = 46
    ex = (W - emblem_size) // 2
    ey = 445 - emblem_size // 2

    # Soft ambient drop shadow beneath emblem
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    s_draw = ImageDraw.Draw(shadow)
    s_draw.rounded_rectangle(
        (ex, ey + 18, ex + emblem_size, ey + emblem_size + 18),
        radius=emblem_r,
        fill=(0, 0, 0, 130),
    )
    s_draw.rounded_rectangle(
        (ex - 6, ey + 2, ex + emblem_size + 6, ey + emblem_size + 14),
        radius=emblem_r + 4,
        fill=(165, 0, 52, 62),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=28))
    bg = Image.alpha_composite(bg, shadow)

    # Rounded square LG Heritage Red emblem with subtle vertical sheen
    emblem_hi = emblem_size * 4
    emblem_r_hi = emblem_r * 4
    emblem_mask = Image.new("L", (emblem_hi, emblem_hi), 0)
    ImageDraw.Draw(emblem_mask).rounded_rectangle(
        (0, 0, emblem_hi - 1, emblem_hi - 1),
        radius=emblem_r_hi,
        fill=255,
    )

    emblem_grad = Image.new("RGBA", (emblem_hi, emblem_hi), (*LG_RED, 255))
    g_draw = ImageDraw.Draw(emblem_grad)
    # Very gentle top-to-bottom illumination mimicking webOS cards
    for y in range(emblem_hi):
        frac = y / max(1, emblem_hi - 1)
        boost = max(0.0, 1.0 - frac * 1.45)
        r = min(255, int(round(LG_RED[0] + 18 * boost)))
        g = min(255, int(round(LG_RED[1] + 6 * boost)))
        b = min(255, int(round(LG_RED[2] + 10 * boost)))
        g_draw.line([(0, y), (emblem_hi, y)], fill=(r, g, b, 255))

    # Subtle inner top-edge border highlight
    stroke_layer = Image.new("RGBA", (emblem_hi, emblem_hi), (0, 0, 0, 0))
    ImageDraw.Draw(stroke_layer).rounded_rectangle(
        (2, 2, emblem_hi - 3, emblem_hi - 3),
        radius=emblem_r_hi - 2,
        outline=(255, 255, 255, 36),
        width=6,
    )
    emblem_grad = Image.alpha_composite(emblem_grad, stroke_layer)
    emblem_grad.putalpha(emblem_mask)
    emblem = emblem_grad.resize((emblem_size, emblem_size), Image.Resampling.LANCZOS)

    bg.alpha_composite(emblem, (ex, ey))

    # Crisp white transparent mark centered inside emblem
    mark_size = 160
    mark = render_brand_mark(mark_size, supersample=8)
    bg.alpha_composite(mark, (ex + (emblem_size - mark_size) // 2, ey + (emblem_size - mark_size) // 2))

    # Clean typography "LG Slideshow"
    draw = ImageDraw.Draw(bg)
    title_font = load_font(54)
    title = "LG Slideshow"
    bbox = draw.textbbox((0, 0), title, font=title_font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = (W - tw) // 2 - bbox[0]
    ty = 594 - bbox[1] - th // 4
    draw.text((tx, ty), title, font=title_font, fill=(248, 250, 252, 255))

    # Minimalist LG Heritage Red accent bar
    bar_w, bar_h = 72, 5
    bx = (W - bar_w) // 2
    by = 668
    draw.rounded_rectangle((bx, by, bx + bar_w, by + bar_h), radius=2.5, fill=(*LG_RED, 255))

    return bg.convert("RGB")


def draw_checkerboard(w: int, h: int, cell: int = 12,
                      c1: Tuple[int, int, int] = (226, 232, 240),
                      c2: Tuple[int, int, int] = (148, 163, 184)) -> Image.Image:
    board = Image.new("RGBA", (w, h), (*c1, 255))
    draw = ImageDraw.Draw(board)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            if ((x // cell) + (y // cell)) % 2 == 1:
                draw.rectangle((x, y, x + cell - 1, y + cell - 1), fill=(*c2, 255))
    return board


def render_preview(icon80: Image.Image, icon130: Image.Image, splash: Image.Image, out_path: Path) -> None:
    """Create a 1600x980 composite visual preview sheet for quick review."""
    PW, PH = 1600, 980
    sheet = Image.new("RGBA", (PW, PH), (12, 15, 22, 255))
    draw = ImageDraw.Draw(sheet)

    f_title = load_font(26)
    f_sub = load_font(16)
    f_label = load_font(15)
    f_card = load_font(17)
    f_card_lg = load_font(19)

    # Header
    draw.text((40, 24), "LG Slideshow — Bộ nhận diện webOS 5.0", font=f_title, fill=(248, 250, 252, 255))
    draw.text((40, 60), "Icon nền trong suốt màu trắng trên thẻ đỏ rượu LG #A50034  •  Splash 1920×1080", font=f_sub, fill=(148, 163, 184, 255))

    # --- Panel 1 (Top-Left): Realistic LG webOS Home Launcher Ribbon ---
    p1 = (40, 98, 940, 430)
    draw.rounded_rectangle(p1, radius=20, fill=(20, 25, 36, 255), outline=(42, 52, 68, 255), width=2)
    # Soft ambient living-room glow behind ribbon
    ribbon_bg = make_radial_bg(896, 328, cx=450, cy=180, radius=460, inner_rgb=(42, 34, 48), outer_rgb=(17, 21, 30))
    mask1 = Image.new("L", (896, 328), 0)
    ImageDraw.Draw(mask1).rounded_rectangle((0, 0, 895, 327), radius=18, fill=255)
    sheet.paste(ribbon_bg, (42, 100), mask1)
    draw = ImageDraw.Draw(sheet)

    draw.text((64, 118), "1. MÔ PHỎNG THANH HOME LAUNCHER — LG WEBOS 5.0", font=f_label, fill=(203, 213, 225, 255))

    # Ribbon cards aligned bottom-edge like webOS blade cards
    ribbon_cards = [
        ("YouTube", (185, 28, 28), 118, 148, False),
        ("Netflix", (28, 28, 32), 118, 148, False),
        ("LG Slideshow", LG_RED, 144, 178, True),
        ("Photo & Video", (47, 84, 150), 118, 148, False),
        ("Settings", (68, 76, 88), 118, 148, False),
    ]
    base_bottom = 358
    gap = 20
    total_w = sum(c[2] for c in ribbon_cards) + gap * (len(ribbon_cards) - 1)
    cur_x = 40 + (900 - total_w) // 2

    for name, color, cw, ch, active in ribbon_cards:
        cy0 = base_bottom - ch
        if active:
            glow = Image.new("RGBA", (PW, PH), (0, 0, 0, 0))
            ImageDraw.Draw(glow).rounded_rectangle(
                (cur_x - 8, cy0 - 6, cur_x + cw + 8, base_bottom + 8),
                radius=22,
                fill=(165, 0, 52, 120),
            )
            glow = glow.filter(ImageFilter.GaussianBlur(radius=14))
            sheet.alpha_composite(glow)
            draw = ImageDraw.Draw(sheet)

        draw.rounded_rectangle(
            (cur_x, cy0, cur_x + cw, base_bottom),
            radius=16,
            fill=(*color, 255),
            outline=(255, 255, 255, 190 if active else 38),
            width=3 if active else 1,
        )

        if active:
            sheet.alpha_composite(icon130, (cur_x + (cw - 130) // 2, cy0 + (ch - 130) // 2))
            draw = ImageDraw.Draw(sheet)
            bb = draw.textbbox((0, 0), name, font=f_card_lg)
            tw = bb[2] - bb[0]
            draw.text((cur_x + (cw - tw) // 2, base_bottom + 14), name, font=f_card_lg, fill=(255, 255, 255, 255))
        else:
            # Minimal subtle placeholder glyphs so neighboring cards feel realistic
            cx_mid, cy_mid = cur_x + cw // 2, cy0 + ch // 2
            if name == "YouTube":
                draw.rounded_rectangle((cx_mid - 26, cy_mid - 18, cx_mid + 26, cy_mid + 18), radius=8, fill=(255, 255, 255, 210))
                draw.polygon([(cx_mid - 7, cy_mid - 9), (cx_mid + 11, cy_mid), (cx_mid - 7, cy_mid + 9)], fill=color)
            elif name == "Netflix":
                draw.text((cx_mid - 16, cy_mid - 24), "N", font=load_font(44), fill=(229, 9, 20, 255))
            elif name == "Photo & Video":
                draw.rounded_rectangle((cx_mid - 24, cy_mid - 18, cx_mid + 24, cy_mid + 18), radius=6, outline=(255, 255, 255, 180), width=3)
                draw.ellipse((cx_mid - 10, cy_mid - 10, cx_mid + 10, cy_mid + 10), outline=(255, 255, 255, 180), width=3)
            else:
                draw.ellipse((cx_mid - 18, cy_mid - 18, cx_mid + 18, cy_mid + 18), outline=(255, 255, 255, 175), width=5)
                draw.ellipse((cx_mid - 6, cy_mid - 6, cx_mid + 6, cy_mid + 6), fill=(255, 255, 255, 175))

            bb = draw.textbbox((0, 0), name, font=f_card)
            tw = bb[2] - bb[0]
            draw.text((cur_x + (cw - tw) // 2, base_bottom + 16), name, font=f_card, fill=(148, 163, 184, 255))

        cur_x += cw + gap

    # --- Panel 2 (Top-Right): Real 130x130 & 80x80 icons + Transparency proof ---
    p2 = (964, 98, 1560, 430)
    draw.rounded_rectangle(p2, radius=20, fill=(20, 25, 36, 255), outline=(42, 52, 68, 255), width=2)
    draw.text((990, 118), "2. KÍCH THƯỚC THẬT & KÊNH TRONG SUỐT RGBA", font=f_label, fill=(203, 213, 225, 255))

    # Row A: On LG Red #A50034
    rx_a = 1002
    ry_a = 166
    draw.rounded_rectangle((rx_a, ry_a, rx_a + 148, ry_a + 148), radius=24, fill=(*LG_RED, 255))
    sheet.alpha_composite(icon130, (rx_a + 9, ry_a + 9))
    draw = ImageDraw.Draw(sheet)
    draw.text((rx_a + 8, ry_a + 158), "largeIcon 130×130", font=f_label, fill=(226, 232, 240, 255))
    draw.text((rx_a + 24, ry_a + 178), "trên #A50034", font=f_sub, fill=(148, 163, 184, 255))

    # Icon 80x80 on #A50034
    rx_b = 1180
    ry_b = 190
    draw.rounded_rectangle((rx_b, ry_b, rx_b + 100, ry_b + 100), radius=18, fill=(*LG_RED, 255))
    sheet.alpha_composite(icon80, (rx_b + 10, ry_b + 10))
    draw = ImageDraw.Draw(sheet)
    draw.text((rx_b + 4, ry_b + 134), "icon 80×80", font=f_label, fill=(226, 232, 240, 255))
    draw.text((rx_b + 2, ry_b + 154), "trên #A50034", font=f_sub, fill=(148, 163, 184, 255))

    # Transparency checkerboard proof (130x130)
    rx_c = 1320
    ry_c = 166
    checker = draw_checkerboard(148, 148, cell=12, c1=(71, 85, 105), c2=(41, 52, 68))
    c_mask = Image.new("L", (148, 148), 0)
    ImageDraw.Draw(c_mask).rounded_rectangle((0, 0, 147, 147), radius=24, fill=255)
    sheet.paste(checker, (rx_c, ry_c), c_mask)
    sheet.alpha_composite(icon130, (rx_c + 9, ry_c + 9))
    draw = ImageDraw.Draw(sheet)
    draw.rounded_rectangle((rx_c, ry_c, rx_c + 148, ry_c + 148), radius=24, outline=(100, 116, 139, 255), width=2)
    draw.text((rx_c + 4, ry_c + 158), "Nền trong suốt RGBA", font=f_label, fill=(226, 232, 240, 255))
    draw.text((rx_c + 24, ry_c + 178), "lỗ Play alpha = 0", font=f_sub, fill=(148, 163, 184, 255))

    # Small dark swatch note
    draw.rounded_rectangle((1002, 382, 1522, 414), radius=8, fill=(15, 20, 30, 255))
    draw.rounded_rectangle((1012, 390, 1030, 406), radius=4, fill=(*LG_RED, 255))
    draw.text((1040, 388), "LG Heritage Red: #A50034   •   4 góc icon: alpha = 0   •   8× supersampled", font=f_label, fill=(203, 213, 225, 255))

    # --- Panel 3 (Bottom): Scaled 1920x1080 Splash Screen inside TV frame ---
    p3 = (40, 456, 1560, 958)
    draw.rounded_rectangle(p3, radius=20, fill=(20, 25, 36, 255), outline=(42, 52, 68, 255), width=2)
    draw.text((64, 476), "3. MÀN HÌNH CHỜ KHỞI ĐỘNG TV (splashBackground.png — 1920×1080)", font=f_label, fill=(203, 213, 225, 255))

    tv_w, tv_h = 720, 405
    tv_x = (PW - tv_w) // 2
    tv_y = 508
    draw.rounded_rectangle((tv_x - 10, tv_y - 10, tv_x + tv_w + 10, tv_y + tv_h + 10), radius=14, fill=(6, 8, 12, 255), outline=(60, 70, 86, 255), width=3)
    splash_scaled = splash.resize((tv_w, tv_h), Image.Resampling.LANCZOS)
    sheet.paste(splash_scaled, (tv_x, tv_y))
    draw = ImageDraw.Draw(sheet)
    # Subtle TV stand base
    draw.rectangle((tv_x + tv_w // 2 - 48, tv_y + tv_h + 10, tv_x + tv_w // 2 + 48, tv_y + tv_h + 18), fill=(52, 60, 74, 255))
    draw.rounded_rectangle((tv_x + tv_w // 2 - 140, tv_y + tv_h + 18, tv_x + tv_w // 2 + 140, tv_y + tv_h + 26), radius=4, fill=(40, 48, 60, 255))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path, format="PNG", optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate LG Slideshow webOS brand assets")
    parser.add_argument("--preview", type=Path, default=None, help="Optional path for composite preview PNG")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    logo_svg = build_logo_svg()
    favicon_svg = build_favicon_svg()
    (OUT_DIR / "logo.svg").write_text(logo_svg, encoding="utf-8")
    (OUT_DIR / "favicon.svg").write_text(favicon_svg, encoding="utf-8")

    icon80 = render_brand_mark(80, supersample=8)
    icon130 = render_brand_mark(130, supersample=8)
    splash = render_splash_background()

    icon80.save(OUT_DIR / "icon.png", format="PNG", optimize=True)
    icon130.save(OUT_DIR / "largeIcon.png", format="PNG", optimize=True)
    splash.save(OUT_DIR / "splashBackground.png", format="PNG", optimize=True)

    if args.preview is not None:
        render_preview(icon80, icon130, splash, args.preview)
        print(f"Preview written to: {args.preview}")

    print(f"Generated brand assets in {OUT_DIR}:")
    for fname in ("logo.svg", "favicon.svg", "icon.png", "largeIcon.png", "splashBackground.png"):
        p = OUT_DIR / fname
        print(f"  - {fname} ({p.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
