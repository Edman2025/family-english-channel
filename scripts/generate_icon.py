#!/usr/bin/env python3
"""Generate app icon for Family English Studio."""
from PIL import Image, ImageDraw
import os
import shutil
import subprocess

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_PNG = os.path.join(SCRIPT_DIR, "icon.png")
ICONSET_DIR = os.path.join(SCRIPT_DIR, "FamilyEnglishChannel.iconset")
ICNS_PATH = os.path.join(SCRIPT_DIR, "FamilyEnglishChannel.icns")


def rounded_rect(draw, xy, radius, fill):
    x1, y1, x2, y2 = xy
    r = radius
    draw.rectangle([x1 + r, y1, x2 - r, y2], fill=fill)
    draw.rectangle([x1, y1 + r, x2, y2 - r], fill=fill)
    draw.pieslice([x1, y1, x1 + 2 * r, y1 + 2 * r], 180, 270, fill=fill)
    draw.pieslice([x2 - 2 * r, y1, x2, y1 + 2 * r], 270, 360, fill=fill)
    draw.pieslice([x1, y2 - 2 * r, x1 + 2 * r, y2], 90, 180, fill=fill)
    draw.pieslice([x2 - 2 * r, y2 - 2 * r, x2, y2], 0, 90, fill=fill)


def gradient(size, top, mid, bottom):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    for y in range(size):
        t = y / (size - 1)
        if t < 0.56:
            k = t / 0.56
            a, b = top, mid
        else:
            k = (t - 0.56) / 0.44
            a, b = mid, bottom
        color = tuple(int(a[i] * (1 - k) + b[i] * k) for i in range(3))
        draw.line([(0, y), (size, y)], fill=(*color, 255))
    return img


def draw_book(draw, size):
    cx = size // 2
    y1 = round(size * 0.38)
    y2 = round(size * 0.78)
    left = [round(size * 0.21), y1, cx + 1, y2]
    right = [cx - 1, y1, round(size * 0.79), y2]
    rounded_rect(draw, left, round(size * 0.045), (255, 250, 229, 242))
    rounded_rect(draw, right, round(size * 0.045), (255, 255, 255, 235))
    draw.line([cx, y1 + 8, cx, y2 - 4], fill=(45, 52, 54, 38), width=max(3, size // 80))
    for off in [0.50, 0.58, 0.66]:
        draw.arc(
            [round(size * 0.24), round(size * off), round(size * 0.47), round(size * (off + 0.12))],
            198,
            340,
            fill=(45, 52, 54, 36),
            width=max(2, size // 160),
        )
        draw.arc(
            [round(size * 0.53), round(size * off), round(size * 0.76), round(size * (off + 0.12))],
            200,
            342,
            fill=(45, 52, 54, 32),
            width=max(2, size // 160),
        )


def draw_mic(draw, size):
    cx = size // 2
    body_w = round(size * 0.20)
    body_h = round(size * 0.34)
    x1 = cx - body_w // 2
    y1 = round(size * 0.22)
    rounded_rect(draw, [x1, y1, x1 + body_w, y1 + body_h], body_w // 2, (45, 52, 54, 255))
    rounded_rect(
        draw,
        [x1 + round(size * 0.045), y1 + round(size * 0.05), x1 + body_w - round(size * 0.045), y1 + round(size * 0.25)],
        round(size * 0.04),
        (255, 255, 255, 62),
    )
    arc_w = max(7, round(size * 0.055))
    r = round(size * 0.23)
    cy = y1 + round(body_h * 0.55)
    draw.arc([cx - r, cy - r, cx + r, cy + r], 0, 180, fill=(45, 52, 54, 235), width=arc_w)
    draw.line([cx, cy, cx, round(size * 0.73)], fill=(45, 52, 54, 235), width=arc_w)
    draw.line([round(size * 0.40), round(size * 0.73), round(size * 0.60), round(size * 0.73)], fill=(45, 52, 54, 235), width=arc_w)


def draw_accents(draw, size):
    yellow = (255, 230, 109, 235)
    for left in [True, False]:
        sx = round(size * (0.22 if left else 0.78))
        sy = round(size * 0.28)
        sign = -1 if left else 1
        draw.arc([sx - 42, sy - 42, sx + 42, sy + 42], 295 if left else -115, 15 if left else 195, fill=yellow, width=max(5, size // 120))
        draw.arc([sx - 68, sy - 68, sx + 68, sy + 68], 302 if left else -122, 8 if left else 188, fill=(255, 230, 109, 170), width=max(4, size // 150))
    star = [
        (round(size * 0.82), round(size * 0.60)),
        (round(size * 0.85), round(size * 0.67)),
        (round(size * 0.92), round(size * 0.70)),
        (round(size * 0.85), round(size * 0.73)),
        (round(size * 0.82), round(size * 0.80)),
        (round(size * 0.79), round(size * 0.73)),
        (round(size * 0.72), round(size * 0.70)),
        (round(size * 0.79), round(size * 0.67)),
    ]
    draw.polygon(star, fill=yellow)


def make_base(size):
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner_size = round(size * 0.82)
    inset = (size - inner_size) // 2
    img = gradient(inner_size, (255, 122, 102), (255, 95, 109), (78, 205, 196))
    mask = Image.new("L", (inner_size, inner_size), 0)
    rounded_rect(ImageDraw.Draw(mask), [0, 0, inner_size - 1, inner_size - 1], round(inner_size * 0.22), 255)
    img.putalpha(mask)
    draw = ImageDraw.Draw(img)
    draw_book(draw, inner_size)
    draw_mic(draw, inner_size)
    draw_accents(draw, inner_size)

    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    shadow_draw = ImageDraw.Draw(shadow)
    rounded_rect(
        shadow_draw,
        [inset + round(size * 0.012), inset + round(size * 0.018), inset + inner_size + round(size * 0.012), inset + inner_size + round(size * 0.018)],
        round(inner_size * 0.22),
        (0, 0, 0, 42),
    )
    canvas.alpha_composite(shadow)
    canvas.alpha_composite(img, (inset, inset))
    return canvas


def main():
    img = make_base(1024)
    img.save(OUT_PNG, "PNG")
    print(f"Saved {OUT_PNG}")

    if os.path.isdir(ICONSET_DIR):
        shutil.rmtree(ICONSET_DIR)
    os.makedirs(ICONSET_DIR, exist_ok=True)

    for base in [16, 32, 128, 256, 512]:
        for scale in [1, 2]:
            size = base * scale
            resized = img.resize((size, size), Image.LANCZOS)
            suffix = "" if scale == 1 else "@2x"
            path = os.path.join(ICONSET_DIR, f"icon_{base}x{base}{suffix}.png")
            resized.save(path, "PNG")
            if scale == 1:
                resized.save(os.path.join(SCRIPT_DIR, f"icon_{base}.png"), "PNG")
    img.save(os.path.join(SCRIPT_DIR, "icon_1024.png"), "PNG")

    if shutil.which("iconutil"):
        subprocess.run(["iconutil", "-c", "icns", ICONSET_DIR, "-o", ICNS_PATH], check=True)
        print(f"Saved {ICNS_PATH}")
    else:
        print("iconutil not found; PNG assets generated only.")


if __name__ == "__main__":
    main()
