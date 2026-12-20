"""Draws the Chain Pop share card (640x360) and story (1080x1920) with Pillow, no assets and no network.
Night sky, a chain of bursts (additive glow), city skyline, gold title.
Run: python tools/share-images.py"""
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
BG, PANEL, INK, GOLD, PINK, SKYLINE = '#1A0F2E', '#2A1B47', '#FFF4E0', '#FFB627', '#FF4D8D', '#0F0820'
FONT = 'C:/Windows/Fonts/ariblk.ttf'


def hex_rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def backdrop(w, h):
    im = Image.new('RGB', (w, h), BG)
    d = ImageDraw.Draw(im)
    a, b, c = hex_rgb(BG), hex_rgb(PANEL), (75, 36, 85)
    for y in range(h):
        t = y / h
        k = t / 0.62 if t < 0.62 else (t - 0.62) / 0.38
        lo, hi = (a, b) if t < 0.62 else (b, c)
        d.line([(0, y), (w, y)], fill=tuple(int(lo[i] + (hi[i] - lo[i]) * k) for i in range(3)))
    # stars (fixed positions)
    s = 7
    for _ in range(int(w * h / 6000)):
        s = (s * 1103515245 + 12345) & 0x7fffffff
        x = s % w
        s = (s * 1103515245 + 12345) & 0x7fffffff
        y = s % int(h * 0.7)
        r = 1 + (s >> 8) % 2
        d.ellipse([x - r, y - r, x + r, y + r], fill=INK)
    return im


def glow_layer(w, h, rings, sparks, blur):
    """Additive layer: ring outlines and spark dots, blurred for the glow plus a thin sharp pass."""
    layer = Image.new('RGB', (w, h), (0, 0, 0))
    d = ImageDraw.Draw(layer)
    for (x, y, r, col, lw) in rings:
        d.ellipse([x - r, y - r, x + r, y + r], outline=hex_rgb(col), width=lw)
    for (x, y, r, col) in sparks:
        d.ellipse([x - r, y - r, x + r, y + r], fill=hex_rgb(col))
    soft = layer.filter(ImageFilter.GaussianBlur(blur))
    return ImageChops.add(ImageChops.add(layer, soft), soft)


def skyline(im, base, height):
    w, _ = im.size
    d = ImageDraw.Draw(im)
    s, x = 11, 0
    while x < w:
        s = (s * 1103515245 + 12345) & 0x7fffffff
        bw = int(w * (0.04 + (s % 70) / 1000))
        s = (s * 1103515245 + 12345) & 0x7fffffff
        bh = int(height * (0.35 + (s % 65) / 100))
        d.rectangle([x, base - bh, x + bw, base + 4], fill=SKYLINE)
        for wy in range(base - bh + 8, base - 6, 14):
            for wx in range(x + 5, x + bw - 6, 11):
                s = (s * 1103515245 + 12345) & 0x7fffffff
                if s % 5 == 0:
                    d.rectangle([wx, wy, wx + 3, wy + 5], fill=GOLD)
        x += int(bw * 0.9)


def title(im, text, x, y, size, anchor='la'):
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT, size)
    d.text((x, y + size * .08), text, font=f, fill=PINK, anchor=anchor)
    d.text((x, y), text, font=f, fill=GOLD, anchor=anchor)


def scene(w, h, cx, cy, scale):
    """A chain of five bursts around (cx, cy)."""
    centers = [(0, 0, 150, GOLD), (-190, 90, 110, PINK), (170, 120, 120, INK), (-90, -160, 95, GOLD), (150, -140, 100, PINK)]
    rings, sparks = [], []
    for (dx, dy, r, col) in centers:
        x, y, rr = cx + dx * scale, cy + dy * scale, r * scale
        rings.append((x, y, rr, col, max(2, int(6 * scale))))
        rings.append((x, y, rr * 0.55, INK, max(1, int(2 * scale))))
        sparks.append((x, y, 7 * scale, INK))
        for i in range(14):
            ang_x = [1, .92, .71, .38, 0, -.38, -.71, -.92, -1, -.92, -.71, -.38, 0, .38][i]
            ang_y = [0, .38, .71, .92, 1, .92, .71, .38, 0, -.38, -.71, -.92, -1, -.92][i]
            sparks.append((x + ang_x * rr, y + ang_y * rr, 3.5 * scale, col))
    return glow_layer(w, h, rings, sparks, 8 * scale)


# share card 640x360
im = backdrop(640, 360)
im = ImageChops.add(im, scene(640, 360, 430, 150, 0.9))
skyline(im, 368, 90)
title(im, 'CHAIN', 36, 84, 68)
title(im, 'POP', 36, 160, 68)
ImageDraw.Draw(im).text((38, 262), 'One tap. One chain. Reach the par.', font=ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 20), fill=INK)
im.save(ROOT / 'src/client/pages/share-card.jpg', quality=90)

# story 1080x1920
im = backdrop(1080, 1920)
im = ImageChops.add(im, scene(1080, 1920, 540, 940, 2.1))
skyline(im, 1930, 360)
title(im, 'CHAIN POP', 540, 250, 150, 'ma')
ImageDraw.Draw(im).text((540, 430), 'One tap. One chain. Reach the par.', font=ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 44), fill=INK, anchor='ma')
im.save(ROOT / 'src/client/pages/share-story.jpg', quality=90)
print('ok')
