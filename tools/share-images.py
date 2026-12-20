"""Draws the Floe Rush share card (640x360) and story (1080x1920) with Pillow, no assets.
Run: python tools/share-images.py"""
from PIL import Image, ImageDraw, ImageFont
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKY, INK, ORANGE, SEA, DEEP, ICE, EDGE = '#CFEFFF', '#12324F', '#FF7A2F', '#2F6FED', '#1D4FB8', '#F4FCFF', '#9FDDF5'
FONT = 'C:/Windows/Fonts/ariblk.ttf'

def bg(w, h):
    im = Image.new('RGB', (w, h), SEA)
    d = ImageDraw.Draw(im, 'RGBA')
    for y in range(h):
        t = y / h
        a = (207, 239, 255) if t < 0.15 else (47, 111, 237) if t < 0.6 else (29, 79, 184)
        d.line([(0, y), (w, y)], fill=a)
    for row in range(0, h, h // 12):
        for x in range((row * 7) % 120 - 60, w, 120):
            d.arc([x, row + 40, x + 44, row + 70], 200, 340, fill=(255, 255, 255, 60), width=3)
    return im, d

def penguin(d, x, y, r, dir):
    d.ellipse([x - r * .9, y + r * .7, x + r * .9, y + r * 1.05], fill=(18, 50, 79, 50))
    d.ellipse([x - r * .88, y - r, x + r * .88, y + r], fill=INK)
    d.ellipse([x - r * .6, y - r * .52, x + r * .6, y + r * .92], fill='#FFFFFF')
    for sx in (-1, 1):
        d.ellipse([x + sx * r * .36 - r * .17, y - r * .55 - r * .17, x + sx * r * .36 + r * .17, y - r * .55 + r * .17], fill='#FFFFFF')
        d.ellipse([x + sx * r * .36 - r * .08, y - r * .55 - r * .08, x + sx * r * .36 + r * .08, y - r * .55 + r * .08], fill=INK)
    d.polygon([(x - r * .15, y - r * .2), (x + r * .15, y - r * .2), (x, y + r * .02)], fill=ORANGE)
    s = r * .42; cx, cy = x, y + r * .35
    pts = [(0, -s), (s * .95, s * .2), (s * .35, s * .2), (s * .35, s * .85), (-s * .35, s * .85), (-s * .35, s * .2), (-s * .95, s * .2)]
    rot = {0: lambda a, b: (a, b), 1: lambda a, b: (-b, a), 2: lambda a, b: (-a, -b), 3: lambda a, b: (b, -a)}[dir]
    d.polygon([(cx + rot(a, b)[0], cy + rot(a, b)[1]) for a, b in pts], fill=ORANGE, outline=INK)

def floe(d, x, y, size, n, layout):
    cell = size / n
    d.rounded_rectangle([x - 12, y - 4, x + size + 12, y + size + 20], radius=26, fill=EDGE, outline=INK, width=4)
    d.rounded_rectangle([x - 12, y - 12, x + size + 12, y + size + 12], radius=26, fill=ICE, outline=INK, width=4)
    for (cx, cy, dr) in layout:
        penguin(d, x + (cx + .5) * cell, y + (cy + .5) * cell, cell * .36, dr)

def title(d, text, x, y, size, anchor='la'):
    f = ImageFont.truetype(FONT, size)
    d.text((x, y + size * .08), text, font=f, fill=INK, stroke_width=size // 10, stroke_fill=INK, anchor=anchor)
    d.text((x, y), text, font=f, fill='#FFFFFF', stroke_width=size // 10, stroke_fill=INK, anchor=anchor)

L = [(0, 0, 0), (2, 0, 3), (3, 1, 1), (1, 2, 2), (3, 3, 0), (0, 3, 1), (2, 2, 1)]
im, d = bg(640, 360)
floe(d, 370, 60, 240, 4, L)
title(d, 'FLOE', 40, 90, 74)
title(d, 'RUSH', 40, 180, 74)
im.save(ROOT / 'src/client/pages/share-card.jpg', quality=90)

im, d = bg(1080, 1920)
title(d, 'FLOE RUSH', 540, 260, 150, 'ma')
floe(d, 190, 640, 700, 5, [(0, 0, 0), (2, 0, 3), (4, 1, 1), (1, 2, 2), (3, 3, 0), (0, 4, 1), (2, 3, 1), (4, 4, 2), (1, 1, 1)])
im.save(ROOT / 'src/client/pages/share-story.jpg', quality=90)
print('ok')
