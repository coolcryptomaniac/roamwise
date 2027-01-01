#!/usr/bin/env python3
"""Pahadi slogan & culture collection: typographic print art, drawn in code (no AI images, no stock art).

Back print (the KumAIonyX badge goes on the chest pocket, as for every curated design). Every design is an ORIGINAL line (Kumaoni folk lines that belong to everyone are used as folk lines; no film
dialogue is quoted, no actor or character appears). Writes transparent PNGs, 3000x3500 px (12x14 in at 250 dpi),
to shop/curated-src/slogans/<id>.png; designs.json lists them like any founder art (curated.py skips the x4
upscale for art this large, so the letters stay sharp).

Colours are picked for dark garments (black tees, hoodies, mugs, night-blue posters); the light items
(white mug, white beanie, steel bottle) are left off their product lists.

usage: python3 tools/shop-engine/slogans.py [--only ID] [--sheet out.jpg]"""
import re
import argparse, math, pathlib, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops

ROOT = pathlib.Path(__file__).resolve().parents[2]
FONTS = pathlib.Path(__file__).resolve().parent / 'fonts'
OUT = ROOT / 'shop/curated-src/slogans'
W, H = 3000, 3500

CREAM, GOLD, MARIGOLD = (246, 234, 212), (232, 186, 108), (245, 166, 35)
RED, BURANSH, GERU = (229, 72, 77), (214, 40, 57), (176, 58, 46)
TEAL, VIOLET, SKY, LEAF = (38, 198, 190), (139, 92, 246), (120, 190, 255), (96, 170, 90)
WHITE, PINE, COPPER = (255, 255, 255), (40, 120, 80), (214, 120, 60)


def F(name, size):
    files = {'mukta': 'Mukta-ExtraBold.ttf', 'rozha': 'RozhaOne-Regular.ttf', 'yatra': 'YatraOne-Regular.ttf',
             'kalam': 'Kalam-Bold.ttf', 'bebas': 'BebasNeue-Regular.ttf', 'pacifico': 'Pacifico-Regular.ttf',
             'abril': 'AbrilFatface-Regular.ttf', 'bungee': 'Bungee-Regular.ttf'}
    return ImageFont.truetype(str(FONTS / files[name]), size, layout_engine=ImageFont.Layout.RAQM)


def canvas():
    return Image.new('RGBA', (W, H), (0, 0, 0, 0))


def fit_font(name, s, width, start=900, lang=None):
    size = start
    while size > 40:
        f = F(name, size)
        b = f.getbbox(s, language=lang)
        if b[2] - b[0] <= width:
            return f
        size = int(size * 0.94)
    return F(name, size)


def text(img, s, font, y, fill=CREAM, cx=W // 2, stroke=0, stroke_fill=None, shadow=None, lang=None, anchor='mt'):
    """Centred text, top at y. shadow=(dx, dy, colour) draws a solid retro offset copy behind. Returns the bottom y."""
    d = ImageDraw.Draw(img)
    if shadow:
        dx, dy, sc = shadow
        d.text((cx + dx, y + dy), s, font=font, fill=sc, anchor=anchor, stroke_width=stroke, stroke_fill=sc, language=lang)
    d.text((cx, y), s, font=font, fill=fill, anchor=anchor, stroke_width=stroke, stroke_fill=stroke_fill or fill, language=lang)
    b = d.textbbox((cx, y), s, font=font, anchor=anchor, stroke_width=stroke, language=lang)
    return b[3] + (shadow[1] if shadow else 0)


def gradient_text(img, s, font, y, stops, cx=W // 2, lang=None, vertical=False):
    """Text filled with a multi-stop gradient (monal feathers, sunsets)."""
    m = Image.new('L', img.size, 0)
    d = ImageDraw.Draw(m)
    d.text((cx, y), s, font=font, fill=255, anchor='mt', language=lang)
    b = m.getbbox()
    g = gradient((b[2] - b[0], b[3] - b[1]), stops, vertical)
    layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
    layer.paste(g, (b[0], b[1]))
    layer.putalpha(ImageChops.multiply(layer.getchannel('A'), m))
    img.alpha_composite(layer)
    return b[3]


def gradient(size, stops, vertical=False):
    w, h = size
    n = h if vertical else w
    strip = Image.new('RGBA', (n, 1))
    for i in range(n):
        t = i / max(1, n - 1) * (len(stops) - 1)
        k = min(int(t), len(stops) - 2)
        f = t - k
        a, b = stops[k], stops[k + 1]
        strip.putpixel((i, 0), tuple(int(a[j] + (b[j] - a[j]) * f) for j in range(3)) + (255,))
    g = strip.resize((n, 1)).resize((w, h)) if not vertical else strip.transpose(Image.Transpose.ROTATE_270).resize((w, h))
    return g


# ---------------------------------------------------------------- drawn motifs

def mountains(img, y, height, width=2600, fill=CREAM, snow=WHITE, cx=W // 2, peaks=None, line=False):
    """Himalayan ridge: a tall twin summit (Nanda Devi style) with lower shoulders, snow caps."""
    d = ImageDraw.Draw(img)
    x0 = cx - width // 2
    pk = peaks or [(0.0, 0.0), (0.12, 0.45), (0.22, 0.30), (0.36, 0.78), (0.44, 0.62), (0.52, 1.0), (0.58, 0.86),
                   (0.64, 0.95), (0.75, 0.50), (0.86, 0.62), (1.0, 0.0)]
    pts = [(x0 + int(px * width), y + height - int(py * height)) for px, py in pk]
    if line:
        d.line(pts, fill=fill, width=max(10, height // 22), joint='curve')
        return
    d.polygon(pts + [(x0 + width, y + height), (x0, y + height)], fill=fill)
    for i in range(1, len(pts) - 1):  # snow caps on the higher peaks
        if pk[i][1] >= 0.75:
            px_, py_ = pts[i]
            l, r = pts[i - 1], pts[i + 1]
            t = 0.22
            a = (px_ + (l[0] - px_) * t, py_ + (l[1] - py_) * t)
            b = (px_ + (r[0] - px_) * t, py_ + (r[1] - py_) * t)
            mid = (px_, py_ + (a[1] - py_ + b[1] - py_) * 0.7)
            d.polygon([(px_, py_), a, ((a[0] + mid[0]) / 2, mid[1] - 20), mid, ((b[0] + mid[0]) / 2, mid[1] - 10), b], fill=snow)


def sun(img, cx, cy, r, fill=MARIGOLD, rays=True):
    d = ImageDraw.Draw(img)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill)
    if rays:
        for i in range(16):
            a = i * math.pi / 8
            d.line((cx + math.cos(a) * r * 1.25, cy + math.sin(a) * r * 1.25, cx + math.cos(a) * r * 1.6, cy + math.sin(a) * r * 1.6),
                   fill=fill, width=max(8, r // 9))


def baal_mithai(img, x, y, w, h, seed=3):
    """Almora's baal mithai: a dark-brown fudge bar rolled in white sugar balls."""
    d = ImageDraw.Draw(img)
    r = h // 5
    d.rounded_rectangle((x, y, x + w, y + h), radius=r, fill=(92, 50, 28))
    d.rounded_rectangle((x + 8, y + 8, x + w - 8, y + h // 3), radius=r, fill=(120, 68, 38))
    rnd = random.Random(seed)
    br = max(10, h // 15)
    for _ in range(int(w * h / (br * br * 5.2))):
        px, py = rnd.randint(x + br, x + w - br), rnd.randint(y + br, y + h - br)
        d.ellipse((px - br, py - br, px + br, py + br), fill=(250, 248, 240))
        d.ellipse((px - br // 2, py - br // 2 - br // 3, px, py - br // 3), fill=WHITE)


def kafal(img, cx, cy, s, seed=5):
    """A bunch of kaafal: small deep-red berries with a couple of leaves."""
    d = ImageDraw.Draw(img)
    for ang in (-35, 35):
        a = math.radians(ang - 90)
        tip = (cx + math.cos(a) * s * 1.6, cy - s * 0.4 + math.sin(a) * s * 1.6)
        mid = ((cx + tip[0]) / 2, (cy - s * 0.4 + tip[1]) / 2)
        n = (-(tip[1] - cy), tip[0] - cx)
        ln = math.hypot(*n) or 1
        n = (n[0] / ln * s * 0.35, n[1] / ln * s * 0.35)
        d.polygon([(cx, cy - s * 0.4), (mid[0] + n[0], mid[1] + n[1]), tip, (mid[0] - n[0], mid[1] - n[1])], fill=LEAF)
    rnd = random.Random(seed)
    br = s // 4
    pts = [(cx + rnd.randint(-s // 2, s // 2), cy + rnd.randint(-s // 3, s // 2)) for _ in range(13)]
    for px, py in sorted(pts, key=lambda p: p[1]):
        d.ellipse((px - br, py - br, px + br, py + br), fill=(150, 20, 40))
        d.ellipse((px - br + 6, py - br + 6, px + br - 10, py + br - 10), fill=(196, 34, 58))
        d.ellipse((px - br // 2, py - br // 2, px - br // 6, py - br // 6), fill=(255, 170, 170))


def bedu(img, cx, cy, s):
    """Bedu (wild Himalayan fig): plump purple figs on a twig."""
    d = ImageDraw.Draw(img)
    d.line((cx - s * 1.4, cy - s * 0.9, cx + s * 1.4, cy - s * 0.6), fill=(150, 105, 70), width=max(10, s // 10))
    for i, (dx, sc) in enumerate(((-0.9, 0.8), (0.0, 1.0), (0.9, 0.85))):
        fx, fy, r = cx + dx * s, cy + (0.15 if i == 1 else 0) * s, s * 0.5 * sc
        d.ellipse((fx - r, fy - r * 0.9, fx + r, fy + r * 1.1), fill=(120, 50, 110))
        d.ellipse((fx - r * 0.6, fy - r * 0.6, fx + r * 0.2, fy + r * 0.3), fill=(160, 80, 150))
        d.line((fx, fy - r * 0.9, fx + r * 0.15, cy - s * 0.75), fill=(150, 105, 70), width=max(8, s // 14))


def buransh(img, cx, cy, s, seed=1):
    """Rhododendron (buransh) cluster: round heads of red five-petal flowers."""
    d = ImageDraw.Draw(img)
    rnd = random.Random(seed)
    for ang in range(0, 360, 60):
        a = math.radians(ang + 15)
        tip = (cx + math.cos(a) * s * 1.5, cy + math.sin(a) * s * 1.5)
        n = (-math.sin(a) * s * 0.28, math.cos(a) * s * 0.28)
        mid = ((cx + tip[0]) / 2, (cy + tip[1]) / 2)
        d.polygon([(cx, cy), (mid[0] + n[0], mid[1] + n[1]), tip, (mid[0] - n[0], mid[1] - n[1])], fill=PINE)
    for _ in range(9):
        fx, fy = cx + rnd.randint(-s // 2, s // 2), cy + rnd.randint(-s // 2, s // 3)
        r = s * 0.36
        for k in range(5):
            a = math.radians(k * 72 + rnd.randint(0, 30))
            px, py = fx + math.cos(a) * r * 0.55, fy + math.sin(a) * r * 0.55
            d.ellipse((px - r * 0.5, py - r * 0.5, px + r * 0.5, py + r * 0.5), fill=BURANSH)
        d.ellipse((fx - r * 0.18, fy - r * 0.18, fx + r * 0.18, fy + r * 0.18), fill=(255, 200, 120))


def chai(img, cx, cy, s, steam_mountains=True):
    """A cutting-chai glass whose steam rises as a mountain ridge."""
    d = ImageDraw.Draw(img)
    top, bot = cy - s * 0.2, cy + s
    d.polygon([(cx - s * 0.62, top), (cx + s * 0.62, top), (cx + s * 0.48, bot), (cx - s * 0.48, bot)], fill=CREAM)
    d.polygon([(cx - s * 0.56, top + s * 0.2), (cx + s * 0.56, top + s * 0.2), (cx + s * 0.49, bot - s * 0.05), (cx - s * 0.49, bot - s * 0.05)], fill=(176, 108, 52))
    for i in range(4):
        yy = top + s * 0.32 + i * s * 0.17
        d.line((cx - s * 0.5, yy, cx + s * 0.5, yy), fill=(150, 88, 40), width=6)
    if steam_mountains:
        pts = [(cx - s * 0.5, top - s * 0.15), (cx - s * 0.25, top - s * 0.6), (cx - s * 0.1, top - s * 0.4), (cx + s * 0.12, top - s * 0.95),
               (cx + s * 0.32, top - s * 0.5), (cx + s * 0.5, top - s * 0.15)]
        d.line(pts, fill=CREAM, width=max(12, s // 14), joint='curve')


def bowl(img, cx, cy, s):
    """Bhatt ki daal: a dark bowl, steam, black-soybean daal."""
    d = ImageDraw.Draw(img)
    d.chord((cx - s, cy - s * 0.55, cx + s, cy + s * 0.75), 0, 180, fill=(70, 70, 78))
    d.ellipse((cx - s, cy - s * 0.18, cx + s, cy + s * 0.18), fill=(55, 40, 30))
    rnd = random.Random(9)
    for _ in range(46):
        px, py = cx + rnd.uniform(-s * 0.8, s * 0.8), cy + rnd.uniform(-s * 0.1, s * 0.1)
        r = s * 0.06
        d.ellipse((px - r, py - r * 0.7, px + r, py + r * 0.7), fill=(30, 26, 26))
    d.ellipse((cx - s, cy - s * 0.18, cx + s, cy + s * 0.18), outline=CREAM, width=max(8, s // 18))
    for k in (-1, 0, 1):
        x = cx + k * s * 0.35
        d.line([(x, cy - s * 0.3), (x - s * 0.1, cy - s * 0.55), (x + s * 0.08, cy - s * 0.8), (x - s * 0.05, cy - s * 1.05)],
               fill=CREAM, width=max(8, s // 20), joint='curve')


def singori(img, cx, cy, s):
    """Singori: khoya sweet folded in a maalu-leaf cone."""
    d = ImageDraw.Draw(img)
    d.polygon([(cx - s * 0.55, cy - s * 0.6), (cx + s * 0.55, cy - s * 0.6), (cx, cy + s)], fill=(70, 150, 70))
    d.line((cx - s * 0.55, cy - s * 0.6, cx, cy + s), fill=(40, 100, 50), width=10)
    d.line((cx, cy - s * 0.6, cx, cy + s), fill=(40, 100, 50), width=8)
    d.ellipse((cx - s * 0.55, cy - s * 0.95, cx + s * 0.55, cy - s * 0.35), fill=(250, 238, 210))
    d.ellipse((cx - s * 0.2, cy - s * 0.85, cx + s * 0.05, cy - s * 0.7), fill=WHITE)
    d.line((cx + s * 0.2, cy - s * 0.7, cx + s * 0.45, cy - s * 1.05), fill=(130, 90, 50), width=10)  # the toothpick that pins the leaf


def bell(img, cx, cy, s, fill=GOLD):
    d = ImageDraw.Draw(img)
    d.line((cx, cy - s * 1.2, cx, cy - s * 0.55), fill=fill, width=max(6, int(s // 9)))
    d.chord((cx - s * 0.55, cy - s * 0.7, cx + s * 0.55, cy + s * 0.5), 180, 360, fill=fill)
    d.polygon([(cx - s * 0.55, cy - s * 0.1), (cx + s * 0.55, cy - s * 0.1), (cx + s * 0.75, cy + s * 0.5), (cx - s * 0.75, cy + s * 0.5)], fill=fill)
    d.rectangle((cx - s * 0.8, cy + s * 0.45, cx + s * 0.8, cy + s * 0.6), fill=fill)
    d.ellipse((cx - s * 0.16, cy + s * 0.55, cx + s * 0.16, cy + s * 0.85), fill=fill)


def aipan_border(img, box, color=CREAM, ground=GERU, w=110):
    """Aipan frame: white rice-paste lines and dots on red geru, like a threshold design."""
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    d.rectangle(box, fill=ground)
    d.rectangle((x0 + w, y0 + w, x1 - w, y1 - w), fill=(0, 0, 0, 0))
    lw = max(6, w // 14)
    for k in (0.18, 0.82):
        o = int(w * k)
        d.rectangle((x0 + o, y0 + o, x1 - o, y1 - o), outline=color, width=lw)
    step = w * 0.9
    r = w * 0.12
    def dots(ax, ay, bx, by):
        n = int(math.hypot(bx - ax, by - ay) / step)
        for i in range(n + 1):
            t = i / max(1, n)
            px, py = ax + (bx - ax) * t, ay + (by - ay) * t
            d.ellipse((px - r, py - r, px + r, py + r), fill=color)
            if i < n:
                qx, qy = ax + (bx - ax) * (t + 0.5 / n), ay + (by - ay) * (t + 0.5 / n)
                d.regular_polygon((qx, qy, r * 1.5), 4, rotation=45, fill=color)
    m = w // 2
    dots(x0 + m, y0 + m, x1 - m, y0 + m); dots(x0 + m, y1 - m, x1 - m, y1 - m)
    dots(x0 + m, y0 + m, x0 + m, y1 - m); dots(x1 - m, y0 + m, x1 - m, y1 - m)
    for cx, cy in ((x0 + m, y0 + m), (x1 - m, y0 + m), (x0 + m, y1 - m), (x1 - m, y1 - m)):
        lotus(img, cx, cy, w * 0.95, color, ground)


def lotus(img, cx, cy, r, color=CREAM, ground=GERU):
    """Aipan corner rosette: petals of dotted rice-paste lines."""
    d = ImageDraw.Draw(img)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=ground)
    for k in range(8):
        a = k * math.pi / 4
        px, py = cx + math.cos(a) * r * 0.55, cy + math.sin(a) * r * 0.55
        d.ellipse((px - r * 0.3, py - r * 0.3, px + r * 0.3, py + r * 0.3), outline=color, width=max(5, int(r // 12)))
    d.ellipse((cx - r * 0.22, cy - r * 0.22, cx + r * 0.22, cy + r * 0.22), fill=color)


def aipan_chowki(img, cx, cy, r, color=CREAM, ground=GERU):
    """A round aipan medallion (the kind drawn on festival floors), all lines and dots."""
    d = ImageDraw.Draw(img)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=ground)
    lw = max(8, int(r // 40))
    for k in (0.94, 0.7, 0.42):
        rr = r * k
        d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=color, width=lw)
    for k in range(24):
        a = k * math.pi / 12
        px, py = cx + math.cos(a) * r * 0.82, cy + math.sin(a) * r * 0.82
        d.ellipse((px - r * 0.035, py - r * 0.035, px + r * 0.035, py + r * 0.035), fill=color)
    for k in range(12):
        a = k * math.pi / 6
        p = [(cx + math.cos(a) * r * 0.44, cy + math.sin(a) * r * 0.44),
             (cx + math.cos(a + 0.22) * r * 0.58, cy + math.sin(a + 0.22) * r * 0.58),
             (cx + math.cos(a) * r * 0.68, cy + math.sin(a) * r * 0.68),
             (cx + math.cos(a - 0.22) * r * 0.58, cy + math.sin(a - 0.22) * r * 0.58)]
        d.polygon(p, outline=color, width=lw)
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        p = [(cx, cy), (cx + math.cos(a - 0.3) * r * 0.32, cy + math.sin(a - 0.3) * r * 0.32),
             (cx + math.cos(a) * r * 0.4, cy + math.sin(a) * r * 0.4), (cx + math.cos(a + 0.3) * r * 0.32, cy + math.sin(a + 0.3) * r * 0.32)]
        d.polygon(p, outline=color, width=lw)
    d.ellipse((cx - r * 0.08, cy - r * 0.08, cx + r * 0.08, cy + r * 0.08), fill=color)


def leopard_panel(img, box, seed=4):
    """Guldaar (leopard) rosettes on gold, clipped to a rounded panel."""
    x0, y0, x1, y1 = box
    p = Image.new('RGBA', (x1 - x0, y1 - y0), (214, 160, 70, 255))
    d = ImageDraw.Draw(p)
    rnd = random.Random(seed)
    for _ in range(int((x1 - x0) * (y1 - y0) / 30000)):
        cx, cy, r = rnd.randint(0, x1 - x0), rnd.randint(0, y1 - y0), rnd.randint(80, 120)
        d.ellipse((cx - r * 0.55, cy - r * 0.55, cx + r * 0.55, cy + r * 0.55), fill=(176, 112, 40))
        for k in range(5):
            a = k * 2 * math.pi / 5 + rnd.random()
            px, py = cx + math.cos(a) * r * 0.7, cy + math.sin(a) * r * 0.7
            d.ellipse((px - r * 0.3, py - r * 0.24, px + r * 0.3, py + r * 0.24), fill=(28, 20, 16))
    m = Image.new('L', p.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, p.width - 1, p.height - 1), radius=min(p.size) // 6, fill=255)
    p.putalpha(m)
    img.alpha_composite(p, (x0, y0))


def pichhaura_panel(img, box, seed=2):
    """Pichhaura: saffron-yellow ground, red border, dotted red rings (the Kumaoni wedding drape)."""
    x0, y0, x1, y1 = box
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(box, radius=60, fill=(196, 30, 46))
    d.rounded_rectangle((x0 + 50, y0 + 50, x1 - 50, y1 - 50), radius=40, fill=(250, 190, 30))
    rnd = random.Random(seed)
    for gy in range(y0 + 140, y1 - 100, 170):
        for gx in range(x0 + 140 + (85 if (gy // 170) % 2 else 0), x1 - 100, 170):
            r = 46
            d.ellipse((gx - r, gy - r, gx + r, gy + r), outline=(196, 30, 46), width=14)
            d.ellipse((gx - 12, gy - 12, gx + 12, gy + 12), fill=(196, 30, 46))
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    aipan_chowki(img, cx, cy, min(x1 - x0, y1 - y0) * 0.3, color=(250, 190, 30), ground=(196, 30, 46))


def jhoda_ring(img, cx, cy, r, n=12, color=CREAM, accent=BURANSH):
    """Jhoda: people in a ring, arms linked, seen from above-ish (an ellipse of dancers)."""
    d = ImageDraw.Draw(img)
    pts = []
    for k in range(n):
        a = k * 2 * math.pi / n
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r * 0.42, math.sin(a)))
    order = sorted(range(n), key=lambda k: pts[k][2])
    for k in order:
        x, y, depth = pts[k]
        s = 0.72 + 0.28 * (depth + 1) / 2
        hh = 520 * s
        col = accent if k % 2 else color
        d.ellipse((x - 62 * s, y - hh, x + 62 * s, y - hh + 124 * s), fill=col)          # head
        d.polygon([(x, y - hh + 130 * s), (x - 120 * s, y), (x + 120 * s, y)], fill=col)  # pichhaura / dhoti silhouette
        nx, ny, _ = pts[(k + 1) % n]
        if abs(nx - x) < r:  # linked arms to the next dancer
            d.line((x, y - hh * 0.62, nx, ny - hh * 0.62), fill=col, width=int(26 * s))


def crow(img, cx, cy, s, color=(96, 100, 118)):
    """A crow in profile, made of simple shapes (kale kauva, Ghughutiya festival)."""
    d = ImageDraw.Draw(img)
    d.ellipse((cx - s, cy - s * 0.5, cx + s * 0.6, cy + s * 0.45), fill=color)              # body
    d.ellipse((cx + s * 0.3, cy - s * 0.85, cx + s * 0.95, cy - s * 0.2), fill=color)       # head
    d.polygon([(cx + s * 0.9, cy - s * 0.6), (cx + s * 1.45, cy - s * 0.45), (cx + s * 0.9, cy - s * 0.35)], fill=GOLD)  # beak
    d.polygon([(cx - s * 0.9, cy - s * 0.1), (cx - s * 1.7, cy - s * 0.35), (cx - s * 1.6, cy + s * 0.15)], fill=color)   # tail
    d.polygon([(cx - s * 0.6, cy - s * 0.35), (cx + s * 0.2, cy - s * 0.3), (cx - s * 0.2, cy + s * 0.25)], fill=(60, 62, 76))  # wing line
    d.ellipse((cx + s * 0.62, cy - s * 0.66, cx + s * 0.76, cy - s * 0.52), fill=CREAM)  # eye
    for lx in (-0.15, 0.15):
        d.line((cx + s * lx, cy + s * 0.4, cx + s * lx, cy + s * 0.85), fill=color, width=max(6, s // 14))


def ghughuti_mala(img, cy, width, color=MARIGOLD):
    """The ghughuti garland: fried-dough shapes (drums, swords, flowers) on a string."""
    d = ImageDraw.Draw(img)
    x0 = W // 2 - width // 2
    d.arc((x0, cy - 260, x0 + width, cy + 260), 10, 170, fill=CREAM, width=10)
    for k in range(9):
        t = 0.08 + k * 0.105
        a = math.radians(10 + 160 * t)
        px = W // 2 + math.cos(a) * width / 2
        py = cy + math.sin(a) * 260
        sh = k % 3
        if sh == 0:
            d.ellipse((px - 50, py - 30, px + 50, py + 70), fill=color)
        elif sh == 1:
            d.polygon([(px, py - 10), (px - 22, py + 120), (px + 22, py + 120)], fill=color)
        else:
            for q in range(5):
                aa = q * 2 * math.pi / 5
                d.ellipse((px + math.cos(aa) * 32 - 26, py + 40 + math.sin(aa) * 32 - 26, px + math.cos(aa) * 32 + 26, py + 40 + math.sin(aa) * 32 + 26), fill=color)


def bars(img, x, y, h, filled=1, of=4, color=CREAM, dim=(90, 90, 100)):
    d = ImageDraw.Draw(img)
    bw = h // 3
    for k in range(of):
        bh = h * (k + 1) / of
        d.rounded_rectangle((x + k * bw * 1.4, y + h - bh, x + k * bw * 1.4 + bw, y + h), radius=bw // 4, fill=color if k < filled else dim)


def film_strip(img, y, h, color=CREAM):
    d = ImageDraw.Draw(img)
    d.rectangle((150, y, W - 150, y + h), fill=color)
    hole = h // 6
    for x in range(190, W - 190, hole * 2):
        for yy in (y + hole // 2, y + h - hole // 2 - hole):
            d.rounded_rectangle((x, yy, x + hole, yy + hole), radius=hole // 4, fill=(0, 0, 0, 0))
    for k in range(4):
        fx = 230 + k * (W - 460) // 4
        d.rectangle((fx + 20, y + hole * 2, fx + (W - 460) // 4 - 20, y + h - hole * 2), fill=(0, 0, 0, 0))


def clapper(img, cx, cy, s, color=CREAM):
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((cx - s, cy - s * 0.3, cx + s, cy + s), radius=30, fill=color)
    top = [(cx - s, cy - s * 0.45), (cx + s, cy - s * 0.95), (cx + s * 1.04, cy - s * 0.7), (cx - s * 0.96, cy - s * 0.2)]
    d.polygon(top, fill=color)
    for k in range(5):
        t0, t1 = k / 5 + 0.03, k / 5 + 0.12
        def at(t, e):
            return (top[0][0] + (top[1][0] - top[0][0]) * t + (top[3][0] - top[0][0]) * e, top[0][1] + (top[1][1] - top[0][1]) * t + (top[3][1] - top[0][1]) * e)
        d.polygon([at(t0, 0), at(t1, 0), at(t1 - 0.05, 1), at(t0 - 0.05, 1)], fill=(0, 0, 0, 0))
    for k in range(3):
        d.line((cx - s * 0.8, cy + s * (0.05 + k * 0.28), cx + s * 0.8, cy + s * (0.05 + k * 0.28)), fill=(60, 60, 70), width=10)


def ticket(img, box, color=GOLD):
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, radius=70, fill=color)
    r = (y1 - y0) // 7
    for yy in ((y0 + y1) // 2,):
        d.ellipse((x0 - r, yy - r, x0 + r, yy + r), fill=(0, 0, 0, 0))
        d.ellipse((x1 - r, yy - r, x1 + r, yy + r), fill=(0, 0, 0, 0))
    sx = x0 + (x1 - x0) * 0.74
    for yy in range(y0 + 40, y1 - 40, 70):
        d.line((sx, yy, sx, yy + 35), fill=(0, 0, 0, 0), width=14)


def cut(img, box):
    """Make a region transparent (punch-outs so the garment shows through)."""
    a = img.getchannel('A')
    ImageDraw.Draw(a).rectangle(box, fill=0)
    img.putalpha(a)


def stars(img, n, box, color=CREAM, seed=11):
    d = ImageDraw.Draw(img)
    rnd = random.Random(seed)
    x0, y0, x1, y1 = box
    for _ in range(n):
        x, y, r = rnd.randint(x0, x1), rnd.randint(y0, y1), rnd.choice((6, 8, 10, 14))
        d.regular_polygon((x, y, r * 2), 4, rotation=45, fill=color)


# ---------------------------------------------------------------- the designs

def d_maal_baal_pataal():
    img = canvas()
    mountains(img, 250, 520, 2200, fill=(60, 64, 90), snow=CREAM)
    y = text(img, 'माल · बाल · पटाल', fit_font('rozha', 'माल · बाल · पटाल', 2700, lang='hi'), 860, CREAM, shadow=(0, 26, GERU), lang='hi')
    y = text(img, 'MAAL  ·  BAAL  ·  PATAAL', fit_font('bebas', 'MAAL  ·  BAAL  ·  PATAAL', 2500), y + 120, MARIGOLD)
    return img, y


def d_my_hair_is_sweet():
    img = canvas()
    baal_mithai(img, 750, 300, 1500, 620)
    y = text(img, 'My hair', F('pacifico', 560), 1060, CREAM)
    y = text(img, 'is sweet.', F('pacifico', 560), y + 40, MARIGOLD, shadow=(14, 14, (150, 80, 40)))
    y = text(img, 'बाल मिठाई · अल्मोड़ा', F('mukta', 200), y + 140, GOLD, lang='hi')
    return img, y


def d_kumaon_is_heaven():
    img = canvas()
    sun(img, W // 2, 760, 300, MARIGOLD)
    mountains(img, 430, 760, 2700, fill=(56, 62, 96), snow=CREAM)
    y = text(img, 'KUMAON', fit_font('bebas', 'KUMAON', 2700, 1200), 1250, CREAM)
    y = text(img, 'is heaven', F('pacifico', 420), y + 30, MARIGOLD, shadow=(12, 12, GERU))
    y = text(img, 'कुमाऊँ · स्वर्ग · घर', F('mukta', 170), y + 120, GOLD, lang='hi')
    return img, y


def d_bedu_pako():
    img = canvas()
    bedu(img, W // 2, 600, 520)
    y = text(img, 'बेड़ु पाको', fit_font('yatra', 'बेड़ु पाको', 2500, lang='hi'), 1150, CREAM, shadow=(0, 22, (120, 50, 110)), lang='hi')
    y = text(img, 'बारामासा', fit_font('yatra', 'बारामासा', 2200, lang='hi'), y + 20, MARIGOLD, lang='hi')
    y = text(img, 'THE FOLK SONG OF THE HILLS', F('bebas', 170), y + 120, GOLD)
    return img, y


def d_kafal_pako():
    img = canvas()
    kafal(img, W // 2, 560, 520)
    y = text(img, 'काफल पाको,', fit_font('yatra', 'काफल पाको,', 2500, lang='hi'), 1170, CREAM, lang='hi')
    y = text(img, 'मैंल नि चाखो', fit_font('yatra', 'मैंल नि चाखो', 2500, lang='hi'), y + 30, (230, 70, 90), lang='hi')
    y = text(img, 'the kaafal is ripe. i haven’t tasted it yet.', F('kalam', 130), y + 120, GOLD)
    return img, y


def d_ghughuti_basuti():
    img = canvas()
    aipan_chowki(img, W // 2, 760, 600)
    y = text(img, 'घुघुती', fit_font('rozha', 'घुघुती', 2300, lang='hi'), 1460, CREAM, shadow=(0, 24, GERU), lang='hi')
    y = text(img, 'बासूती', fit_font('rozha', 'बासूती', 2000, lang='hi'), y + 10, MARIGOLD, lang='hi')
    y = text(img, 'ama’s lullaby, still playing in my head', F('kalam', 140), y + 120, GOLD)
    return img, y


def d_pahadi_chhu():
    img = canvas()
    mountains(img, 300, 560, 2400, fill=CREAM, line=True)
    y = text(img, 'मैं पहाड़ी छूँ', fit_font('rozha', 'मैं पहाड़ी छूँ', 2750, lang='hi'), 980, CREAM, shadow=(0, 26, (60, 64, 90)), lang='hi')
    y = text(img, 'PAHADI BY BIRTH.  PAHADI BY HEART.', fit_font('bebas', 'PAHADI BY BIRTH.  PAHADI BY HEART.', 2500), y + 140, MARIGOLD)
    return img, y


def d_altitude_attitude():
    img = canvas()
    y = text(img, 'ALTITUDE', fit_font('bungee', 'ALTITUDE', 2700, 800), 300, CREAM, shadow=(0, 30, (60, 64, 90)))
    y = text(img, '>', F('bungee', 620), y + 30, MARIGOLD)
    y = text(img, 'ATTITUDE', fit_font('bungee', 'ATTITUDE', 2400, 700), y + 30, (110, 115, 140))
    mountains(img, y + 160, 420, 2400, fill=CREAM, line=True)
    y = text(img, 'ALMORA · 1,642 M ABOVE YOUR PROBLEMS', fit_font('bebas', 'ALMORA · 1,642 M ABOVE YOUR PROBLEMS', 2500), y + 700, GOLD)
    return img, y


def d_out_of_office():
    img = canvas()
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((250, 280, W - 250, 2350), radius=90, outline=CREAM, width=26)
    d.rectangle((250 + 13, 280 + 13, W - 250 - 13, 560), fill=CREAM)
    text(img, 'AUTO-REPLY', F('bebas', 220), 320, (20, 22, 34))
    y = text(img, 'Out of office.', fit_font('abril', 'Out of office.', 2200), 720, CREAM)
    y = text(img, 'Currently in Kumaon.', fit_font('pacifico', 'Currently in Kumaon.', 2100), y + 60, MARIGOLD)
    bars(img, 640, y + 200, 300, filled=1)
    d.text((1260, y + 250), 'network', font=F('bebas', 200), fill=CREAM)
    d.rounded_rectangle((640, y + 600, 1080, y + 800), radius=40, outline=CREAM, width=18)
    d.rectangle((664, y + 624, 1056, y + 776), fill=LEAF)
    d.text((1260, y + 610), 'sukoon 100%', font=F('bebas', 200), fill=CREAM)
    return img, 2380


def d_pahadi_wifi():
    img = canvas()
    d = ImageDraw.Draw(img)
    cx, cy = W // 2, 1250
    for k, col in enumerate((CREAM, GOLD, MARIGOLD)):
        r = 300 + k * 260
        d.arc((cx - r, cy - r, cx + r, cy + r), 225, 315, fill=col, width=110)
    mountains(img, cy - 330, 330, 700, fill=CREAM, snow=WHITE, cx=cx, peaks=[(0, 0), (0.3, 0.7), (0.5, 1.0), (0.7, 0.6), (1, 0)])
    y = text(img, 'PAHADI WI-FI', fit_font('bungee', 'PAHADI WI-FI', 2600, 700), 1350, CREAM)
    y = text(img, '1 bar network. Full bar sukoon.', fit_font('kalam', '1 bar network. Full bar sukoon.', 2400), y + 90, MARIGOLD)
    return img, y


def d_bhatt_ki_daal():
    img = canvas()
    bowl(img, W // 2, 760, 680)
    y = text(img, 'Bhatt ki daal', fit_font('abril', 'Bhatt ki daal', 2500), 1420, CREAM)
    y = text(img, '>  your diet plan', fit_font('pacifico', '>  your diet plan', 2300), y + 40, MARIGOLD)
    y = text(img, 'भट्ट की चुड़कानी · कुमाऊँ', F('mukta', 180), y + 110, GOLD, lang='hi')
    return img, y


def d_chai_chill_chotiyan():
    img = canvas()
    chai(img, W // 2, 700, 520)
    y = text(img, 'Chai.', F('abril', 520), 1400, CREAM)
    y = text(img, 'Chill.', F('abril', 520), y + 70, GOLD)
    y = text(img, 'Chotiyan.', F('abril', 520), y + 70, MARIGOLD, shadow=(12, 12, GERU))
    return img, y


def d_buransh_season():
    img = canvas()
    buransh(img, W // 2, 700, 560)
    y = text(img, 'BURANSH', fit_font('bebas', 'BURANSH', 2700, 1100), 1350, (240, 70, 90), shadow=(0, 28, (110, 20, 30)))
    y = text(img, 'SEASON', fit_font('bebas', 'SEASON', 1500, 600), y + 20, CREAM)
    y = text(img, 'when the hills turn red · बुरांश', F('kalam', 150), y + 110, GOLD, lang='hi')
    return img, y


def d_guldaar_mode():
    img = canvas()
    leopard_panel(img, (300, 280, W - 300, 1500))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((W // 2 - 760, 1360, W // 2 + 760, 1640), radius=140, fill=CREAM)
    text(img, 'GULDAAR MODE', fit_font('bebas', 'GULDAAR MODE', 1300, 260), 1395, (24, 20, 18))
    y = text(img, 'ON', F('bungee', 620), 1780, MARIGOLD, shadow=(0, 24, GERU))
    y = text(img, 'quiet. fearless. pahadi.', F('kalam', 170), y + 90, CREAM)
    return img, y


def d_monal_mode():
    img = canvas()
    stars(img, 40, (300, 250, W - 300, 900), GOLD)
    stops = [(30, 200, 190), (60, 110, 230), (150, 80, 220), (220, 90, 120), (230, 150, 60)]
    y = gradient_text(img, 'MONAL', fit_font('bungee', 'MONAL', 2700, 1000), 500, stops)
    y = text(img, 'MODE: ON', fit_font('bebas', 'MODE: ON', 2000, 600), y + 80, CREAM)
    y = text(img, 'too colourful for the plains', F('kalam', 170), y + 100, GOLD)
    return img, y


def d_jhoda_squad():
    img = canvas()
    jhoda_ring(img, W // 2, 1000, 1150, n=10)
    y = text(img, 'JHODA', fit_font('bebas', 'JHODA', 2600, 1100), 1560, CREAM, shadow=(0, 26, GERU))
    y = text(img, 'SQUAD', fit_font('bebas', 'SQUAD', 1800, 700), y + 10, MARIGOLD)
    y = text(img, 'arms linked. feet in sync. no one dances alone.', F('kalam', 130), y + 110, GOLD)
    return img, y


def d_aipan_wallpaper():
    img = canvas()
    aipan_border(img, (220, 260, W - 220, 2500))
    y = text(img, 'AIPAN', fit_font('abril', 'AIPAN', 2000, 800), 640, CREAM)
    y = text(img, '>', F('bungee', 360), y + 10, MARIGOLD)
    y = text(img, 'wallpaper', fit_font('pacifico', 'wallpaper', 1700, 500), y - 10, GOLD)
    text(img, 'ऐपण · hand-drawn since forever', F('kalam', 130), 2140, CREAM, lang='hi')
    return img, 2500


def d_golu_devta():
    img = canvas()
    d = ImageDraw.Draw(img)
    d.line((300, 330, W - 300, 330), fill=GOLD, width=26)
    for k, s in enumerate((150, 210, 170, 260, 170, 210, 150)):
        cx = 420 + k * (W - 840) // 6
        d.line((cx, 330, cx, 330 + 140 + k % 2 * 120), fill=GOLD, width=10)
        bell(img, cx, 330 + 140 + k % 2 * 120 + s * 1.2, s)
    y = text(img, 'जय गोलू देवता', fit_font('rozha', 'जय गोलू देवता', 2700, lang='hi'), 1250, CREAM, shadow=(0, 24, GERU), lang='hi')
    y = text(img, 'न्याय के देवता · चितई · अल्मोड़ा', fit_font('mukta', 'न्याय के देवता · चितई · अल्मोड़ा', 2300, lang='hi'), y + 120, GOLD, lang='hi')
    return img, y


def d_nanda_devi():
    img = canvas()
    sun(img, W // 2 + 520, 520, 200, MARIGOLD, rays=False)
    mountains(img, 330, 900, 2800, fill=(58, 64, 100), snow=CREAM,
              peaks=[(0, 0), (0.18, 0.35), (0.3, 0.55), (0.42, 0.9), (0.47, 0.82), (0.55, 1.0), (0.68, 0.6), (0.8, 0.42), (1, 0)])
    y = text(img, 'जय माँ नंदा', fit_font('rozha', 'जय माँ नंदा', 2600, lang='hi'), 1380, CREAM, shadow=(0, 24, GERU), lang='hi')
    y = text(img, 'NANDA DEVI · 7,816 M · HOME OF THE GODDESS', fit_font('bebas', 'NANDA DEVI · 7,816 M · HOME OF THE GODDESS', 2600), y + 120, GOLD)
    return img, y


def d_kale_kauva():
    img = canvas()
    crow(img, W // 2, 560, 430)
    ghughuti_mala(img, 1050, 2200)
    y = text(img, 'काले कौवा काले', fit_font('yatra', 'काले कौवा काले', 2600, lang='hi'), 1520, CREAM, lang='hi')
    y = text(img, 'घुघुती माला खा ले', fit_font('yatra', 'घुघुती माला खा ले', 2500, lang='hi'), y + 30, MARIGOLD, lang='hi')
    y = text(img, 'GHUGHUTIYA · UTTARAYANI · MAKAR SANKRANTI', fit_font('bebas', 'GHUGHUTIYA · UTTARAYANI · MAKAR SANKRANTI', 2500), y + 120, GOLD)
    return img, y


def d_filmy_pahadi():
    img = canvas()
    film_strip(img, 300, 620)
    y = text(img, 'Filmy hoon.', fit_font('abril', 'Filmy hoon.', 2500), 1100, CREAM)
    y = text(img, 'Par pahadi hoon.', fit_font('pacifico', 'Par pahadi hoon.', 2500), y + 60, MARIGOLD, shadow=(12, 12, GERU))
    return img, y


def d_hero_entry():
    img = canvas()
    clapper(img, W // 2, 720, 560)
    y = text(img, 'HERO KI ENTRY', fit_font('bungee', 'HERO KI ENTRY', 2600, 600), 1520, CREAM, shadow=(0, 24, GERU))
    y = text(img, '2,000 metre se.', fit_font('pacifico', '2,000 metre se.', 2000), y + 60, MARIGOLD)
    y = text(img, 'slow motion · hawa mein baal · background mein pahad', F('kalam', 120), y + 100, GOLD)
    return img, y


def d_interval():
    img = canvas()
    ticket(img, (240, 300, W - 240, 1600))
    img2 = Image.new('RGBA', img.size, (0, 0, 0, 0))
    text(img2, 'INTERVAL', fit_font('bungee', 'INTERVAL', 1500, 500), 600, (24, 20, 30), cx=240 + int((W - 480) * 0.37))
    text(img2, 'ADMIT ONE  ·  SHOW: PAHAD', F('bebas', 160), 1180, (24, 20, 30), cx=240 + int((W - 480) * 0.37))
    d = ImageDraw.Draw(img2)
    d.text((240 + int((W - 480) * 0.87), 700), 'ROW', font=F('bebas', 150), fill=(24, 20, 30), anchor='mm')
    d.text((240 + int((W - 480) * 0.87), 1250), 'K1', font=F('bungee', 200), fill=(24, 20, 30), anchor='mm')
    img.alpha_composite(img2)
    y = text(img, 'Second half:', fit_font('abril', 'Second half:', 2200), 1800, CREAM)
    y = text(img, 'Kumaon mein.', fit_font('pacifico', 'Kumaon mein.', 2300), y + 50, MARIGOLD, shadow=(12, 12, GERU))
    return img, y


def d_plot_twist():
    img = canvas()
    y = text(img, 'PLOT TWIST:', fit_font('bebas', 'PLOT TWIST:', 2600, 1000), 300, MARIGOLD)
    mountains(img, y + 60, 500, 2400, fill=CREAM, line=True)
    y = text(img, 'main pahadi', fit_font('abril', 'main pahadi', 2600), y + 680, CREAM)
    y = text(img, 'hoon.', F('pacifico', 700), y + 10, GOLD, shadow=(14, 14, GERU))
    return img, y


def d_singori():
    img = canvas()
    singori(img, W // 2, 760, 620)
    y = text(img, 'SINGORI', fit_font('bebas', 'SINGORI', 2400, 1000), 1520, CREAM, shadow=(0, 24, (40, 110, 60)))
    y = text(img, 'lover', F('pacifico', 560), y - 20, MARIGOLD)
    y = text(img, 'सिंगौड़ी · मालू के पत्ते में मिठास', F('mukta', 170), y + 120, GOLD, lang='hi')
    return img, y


def d_pichhaura():
    img = canvas()
    pichhaura_panel(img, (330, 260, W - 330, 1700))
    y = text(img, 'PICHHAURA', fit_font('abril', 'PICHHAURA', 2600), 1880, (250, 190, 30), shadow=(0, 22, (196, 30, 46)))
    y = text(img, 'pride', F('pacifico', 560), y + 10, CREAM)
    y = text(img, 'पिछौड़ी · कुमाऊँ की शान', F('mukta', 180), y + 110, GOLD, lang='hi')
    return img, y


def d_sukoon_coordinates():
    img = canvas()
    d = ImageDraw.Draw(img)
    cx, cy, r = W // 2, 1000, 650
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=CREAM, width=26)
    d.ellipse((cx - r * 0.7, cy - r * 0.7, cx + r * 0.7, cy + r * 0.7), outline=(110, 115, 140), width=14)
    for k in range(4):
        a = k * math.pi / 2
        d.line((cx + math.cos(a) * r * 0.8, cy + math.sin(a) * r * 0.8, cx + math.cos(a) * r * 1.15, cy + math.sin(a) * r * 1.15), fill=CREAM, width=26)
    d.polygon([(cx, cy - r * 0.62), (cx + 70, cy), (cx, cy + r * 0.62), (cx - 70, cy)], fill=MARIGOLD)
    d.polygon([(cx, cy + r * 0.62), (cx + 70, cy), (cx - 70, cy)], fill=CREAM)
    text(img, 'N', F('bebas', 220), cy - r - 330, CREAM)
    y = text(img, '29.59° N  79.66° E', fit_font('bebas', '29.59° N  79.66° E', 2400, 600), 1880, CREAM)
    y = text(img, 'coordinates of sukoon', fit_font('pacifico', 'coordinates of sukoon', 2300), y + 40, MARIGOLD)
    return img, y


# ---------------------------------------------------------------- 7 Dec 2026 weekly trend run

def vada(img, cx, cy, r, fill=(196, 120, 48)):
    """A bado (urad-dal vada): a fried ring, darker rim."""
    d = ImageDraw.Draw(img)
    d.ellipse((cx - r, cy - r * 0.62, cx + r, cy + r * 0.62), fill=(150, 82, 30))
    d.ellipse((cx - r * 0.92, cy - r * 0.56, cx + r * 0.92, cy + r * 0.5), fill=fill)
    d.ellipse((cx - r * 0.28, cy - r * 0.18, cx + r * 0.28, cy + r * 0.16), fill=(0, 0, 0, 0))
    for k in range(7):
        a = k * 2 * math.pi / 7
        px, py = cx + math.cos(a) * r * 0.62, cy + math.sin(a) * r * 0.36
        d.ellipse((px - 14, py - 10, px + 14, py + 10), fill=(230, 160, 80))


def gold_pot(img, cx, cy, s):
    """A ghado (round water pot) brimming with gold coins."""
    d = ImageDraw.Draw(img)
    d.ellipse((cx - s, cy - s * 0.7, cx + s, cy + s), fill=GOLD)
    d.rectangle((cx - s * 0.45, cy - s * 1.0, cx + s * 0.45, cy - s * 0.55), fill=GOLD)
    d.ellipse((cx - s * 0.62, cy - s * 1.15, cx + s * 0.62, cy - s * 0.85), fill=(200, 140, 60))
    for k, (dx, dy) in enumerate(((-0.35, -1.18), (0.0, -1.3), (0.32, -1.2), (-0.15, -1.42), (0.18, -1.5))):
        x, y = cx + s * dx, cy + s * dy
        d.ellipse((x - s * 0.17, y - s * 0.09, x + s * 0.17, y + s * 0.09), fill=MARIGOLD, outline=(150, 90, 20), width=8)
    d.arc((cx - s * 0.8, cy - s * 0.2, cx + s * 0.8, cy + s * 0.5), 200, 340, fill=(255, 236, 180), width=max(10, s // 14))
    for a in range(0, 360, 45):  # sparkle
        x, y = cx + s * 1.25 * math.cos(math.radians(a)), cy - s * 0.9 + s * 0.5 * math.sin(math.radians(a))
        if a in (0, 135, 225):
            d.regular_polygon((x, y, 34), 4, rotation=45, fill=CREAM)


def bukhari(img, cx, cy, s):
    """The pahadi bukhari: a black iron wood stove, glowing window, chimney pipe, a kettle on top."""
    d = ImageDraw.Draw(img)
    iron, edge = (62, 64, 74), CREAM
    d.rounded_rectangle((cx - s, cy - s * 0.55, cx + s, cy + s * 0.75), radius=s // 10, fill=iron, outline=edge, width=max(10, s // 30))
    d.rounded_rectangle((cx - s * 0.62, cy - s * 0.25, cx + s * 0.62, cy + s * 0.5), radius=s // 14, fill=(30, 18, 12), outline=GOLD, width=12)
    for k, col in enumerate(((214, 60, 30), MARIGOLD, (255, 220, 120))):  # flames
        f = 1 - k * 0.28
        d.polygon([(cx - s * 0.5 * f, cy + s * 0.45), (cx - s * 0.28 * f, cy - s * 0.05 * f), (cx - s * 0.1 * f, cy + s * 0.15),
                   (cx + s * 0.05 * f, cy - s * 0.2 * f), (cx + s * 0.22 * f, cy + s * 0.12), (cx + s * 0.4 * f, cy - s * 0.02 * f), (cx + s * 0.5 * f, cy + s * 0.45)], fill=col)
    for lx in (-0.75, 0.75):
        d.rectangle((cx + s * lx - 22, cy + s * 0.75, cx + s * lx + 22, cy + s * 1.0), fill=edge)
    d.rectangle((cx + s * 0.55, cy - s * 1.6, cx + s * 0.78, cy - s * 0.55), fill=iron, outline=edge, width=10)  # chimney
    x = cx + s * 0.66  # smoke curling up
    d.line([(x, cy - s * 1.7), (x - s * 0.2, cy - s * 1.95), (x + s * 0.1, cy - s * 2.2), (x - s * 0.1, cy - s * 2.45)],
           fill=(170, 170, 185), width=max(8, s // 28), joint='curve')
    d.chord((cx - s * 0.55, cy - s * 0.95, cx - s * 0.05, cy - s * 0.45), 180, 360, fill=COPPER)  # kettle
    d.rectangle((cx - s * 0.55, cy - s * 0.7, cx - s * 0.05, cy - s * 0.55), fill=COPPER)
    d.line((cx - s * 0.05, cy - s * 0.7, cx + s * 0.12, cy - s * 0.85), fill=COPPER, width=18)
    d.arc((cx - s * 0.45, cy - s * 1.1, cx - s * 0.15, cy - s * 0.8), 180, 360, fill=COPPER, width=12)


def arrow(img, cx, cy, s, fill=MARIGOLD):
    """A hand-drawn arrow pointing right (the couple 'that one' arrow)."""
    d = ImageDraw.Draw(img)
    pts = [(cx - s, cy + s * 0.12), (cx - s * 0.5, cy - s * 0.1), (cx, cy + s * 0.05), (cx + s * 0.7, cy - s * 0.02)]
    d.line(pts, fill=fill, width=max(18, s // 9), joint='curve')
    d.polygon([(cx + s, cy - s * 0.04), (cx + s * 0.55, cy - s * 0.32), (cx + s * 0.62, cy + s * 0.24)], fill=fill)


def d_pahadi_perks():
    img = canvas()
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((300, 260, W - 300, 2050), radius=70, outline=CREAM, width=24)
    d.rectangle((312, 272, W - 312, 520), fill=CREAM)
    text(img, 'OFFER LETTER · PAHAD PVT. LTD.', fit_font('bebas', 'OFFER LETTER · PAHAD PVT. LTD.', 2100, 200), 320, (20, 22, 34))
    rows = [('✓', 'Desk view: Himalaya', LEAF), ('✓', 'Chai: unlimited', LEAF), ('✓', 'Commute: bas 2 km', LEAF),
            ('✓', 'Salary: sukoon', LEAF), ('✗', 'Wi-Fi: kabhi kabhi', BURANSH)]
    f = F('kalam', 190)
    for k, (mark, line, col) in enumerate(rows):
        y = 640 + k * 270
        d.rounded_rectangle((450, y, 640, y + 190), radius=36, outline=col, width=16)
        if mark == '✓':
            d.line([(495, y + 100), (535, y + 140), (600, y + 50)], fill=col, width=26, joint='curve')
        else:
            d.line([(500, y + 50), (590, y + 140)], fill=col, width=26); d.line([(590, y + 50), (500, y + 140)], fill=col, width=26)
        d.text((720, y + 95), line, font=f, fill=CREAM, anchor='lm')
    y = text(img, 'PAHADI PERKS', fit_font('bungee', 'PAHADI PERKS', 2600, 600), 2250, CREAM, shadow=(0, 24, GERU))
    y = text(img, 'corporate could never.', fit_font('pacifico', 'corporate could never.', 2200), y + 50, MARIGOLD)
    return img, y


def d_le_kauva_bado():
    img = canvas()
    crow(img, W // 2 - 380, 640, 360)
    vada(img, W // 2 + 520, 560, 250)
    arrow(img, W // 2 + 120, 1120, 300, CREAM)
    gold_pot(img, W // 2 + 800, 1180, 230)
    y = text(img, 'ले कौवा बड़ो,', fit_font('yatra', 'ले कौवा बड़ो,', 2600, lang='hi'), 1560, CREAM, lang='hi')
    y = text(img, 'मकें दिजा सुनौक घड़ो', fit_font('yatra', 'मकें दिजा सुनौक घड़ो', 2600, lang='hi'), y + 30, MARIGOLD, shadow=(0, 18, GERU), lang='hi')
    y = text(img, 'GHUGHUTIYA · BEST DEAL OF THE YEAR', fit_font('bebas', 'GHUGHUTIYA · BEST DEAL OF THE YEAR', 2500), y + 120, GOLD)
    return img, y


def d_bukhari_season():
    img = canvas()
    stars(img, 26, (300, 200, W - 300, 700), CREAM, seed=21)
    bukhari(img, W // 2, 1150, 560)
    y = text(img, 'BUKHARI SEASON', fit_font('bebas', 'BUKHARI SEASON', 2700, 900), 1960, MARIGOLD, shadow=(0, 26, GERU))
    y = text(img, 'भ्यार जाड़ छ, भितेर ऐजा', fit_font('rozha', 'भ्यार जाड़ छ, भितेर ऐजा', 2500, lang='hi'), y + 70, CREAM, lang='hi')
    y = text(img, 'heater? blower? na. bukhari.', F('kalam', 160), y + 90, GOLD)
    return img, y


def d_saal_naya():
    img = canvas()
    y = text(img, 'BYE 2026 · HI 2027', fit_font('bebas', 'BYE 2026 · HI 2027', 1900, 500), 260, (130, 135, 160))
    y = text(img, 'SAAL NAYA.', fit_font('abril', 'SAAL NAYA.', 2600), y + 80, CREAM)
    mountains(img, y + 60, 560, 2500, fill=CREAM, snow=WHITE)
    sun(img, W // 2 + 700, y + 220, 120, MARIGOLD, rays=False)
    y = text(img, 'Pahad wahi.', fit_font('pacifico', 'Pahad wahi.', 2400), y + 720, MARIGOLD, shadow=(14, 14, GERU))
    y = text(img, 'new year. same mountains. new excuses to go.', F('kalam', 130), y + 90, GOLD)
    return img, y


def d_myar_pahadi():
    img = canvas()
    y = text(img, 'HARD LAUNCH', fit_font('bebas', 'HARD LAUNCH', 2000, 500), 300, GOLD)
    y = text(img, 'म्यर पहाड़ी', fit_font('rozha', 'म्यर पहाड़ी', 2700, lang='hi'), y + 80, CREAM, shadow=(0, 26, (196, 30, 46)), lang='hi')
    arrow(img, W // 2, y + 380, 820, MARIGOLD)
    y = text(img, 'MYAR PAHADI · AT 2,000 M', fit_font('bebas', 'MYAR PAHADI · AT 2,000 M', 2300), y + 700, CREAM)
    return img, y


# ---------------------------------------------------------------- 14 Dec 2026 weekly trend run

def goat(img, cx, cy, s, color=CREAM, horn=GOLD):
    """A pahadi bakri in profile, walking right (towards the mountains), made of simple shapes."""
    d = ImageDraw.Draw(img)
    lw = max(10, int(s // 9))
    for k, (lx, ph) in enumerate(((-0.62, 0.18), (-0.38, -0.12), (0.42, -0.15), (0.66, 0.16))):  # legs mid-stride
        x = cx + s * lx
        d.line([(x, cy + s * 0.3), (x + s * ph, cy + s * 0.78), (x + s * ph * 1.2, cy + s * 1.15)], fill=color, width=lw, joint='curve')
        d.ellipse((x + s * ph * 1.2 - lw, cy + s * 1.12 - lw * 0.6, x + s * ph * 1.2 + lw, cy + s * 1.15 + lw * 0.6), fill=(110, 110, 120))
    d.ellipse((cx - s * 0.95, cy - s * 0.42, cx + s * 0.9, cy + s * 0.48), fill=color)                  # body
    d.polygon([(cx + s * 0.55, cy - s * 0.25), (cx + s * 0.98, cy - s * 0.82), (cx + s * 1.18, cy - s * 0.62), (cx + s * 0.85, cy + s * 0.05)], fill=color)  # neck
    d.ellipse((cx + s * 0.86, cy - s * 1.0, cx + s * 1.34, cy - s * 0.58), fill=color)                   # head
    d.polygon([(cx + s * 1.2, cy - s * 0.86), (cx + s * 1.58, cy - s * 0.6), (cx + s * 1.5, cy - s * 0.46), (cx + s * 1.18, cy - s * 0.6)], fill=color)  # muzzle
    d.polygon([(cx + s * 1.38, cy - s * 0.5), (cx + s * 1.5, cy - s * 0.5), (cx + s * 1.42, cy - s * 0.22)], fill=color)  # beard
    d.arc((cx + s * 0.62, cy - s * 1.42, cx + s * 1.2, cy - s * 0.78), 200, 330, fill=horn, width=lw)   # horn, swept back
    d.polygon([(cx + s * 0.9, cy - s * 0.86), (cx + s * 0.66, cy - s * 0.66), (cx + s * 0.92, cy - s * 0.72)], fill=(200, 190, 175))  # ear
    d.ellipse((cx + s * 1.13, cy - s * 0.86, cx + s * 1.2, cy - s * 0.79), fill=(20, 22, 34))             # eye
    d.polygon([(cx - s * 0.9, cy - s * 0.2), (cx - s * 1.15, cy - s * 0.5), (cx - s * 1.05, cy - s * 0.12)], fill=color)  # tail up


def skyline(img, x0, x1, base, color=(96, 100, 118), seed=7):
    """A flat grey city of towers and cranes: what the bakri is walking away from."""
    d = ImageDraw.Draw(img)
    rnd = random.Random(seed)
    x = x0
    while x < x1:
        w = rnd.randint(90, 170)
        h = rnd.randint(260, 640)
        d.rectangle((x, base - h, min(x1, x + w), base), fill=color)
        for wy in range(base - h + 40, base - 40, 70):  # dim windows
            for wx in range(x + 22, min(x1, x + w) - 30, 46):
                if rnd.random() < 0.35:
                    d.rectangle((wx, wy, wx + 20, wy + 30), fill=(70, 72, 86))
        x += w + rnd.randint(6, 26)
    d.line((x0, base, x1, base), fill=color, width=12)


def harmonium(img, cx, cy, s, wood=(120, 64, 34)):
    """A hand harmonium: wooden case, a row of white and black keys, folded bellows behind, stops on top."""
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((cx - s, cy - s * 0.42, cx + s, cy + s * 0.42), radius=s // 14, fill=wood, outline=GOLD, width=max(8, s // 40))
    for k in range(7):  # bellows folds
        y = cy - s * 0.38 + k * s * 0.11
        d.line((cx - s * 0.92, y, cx - s * 0.6, y + s * 0.05), fill=(80, 40, 22), width=10)
    d.rectangle((cx - s * 0.55, cy - s * 0.05, cx + s * 0.92, cy + s * 0.3), fill=CREAM)
    n = 16
    kw = s * 1.47 / n
    for k in range(n + 1):
        x = cx - s * 0.55 + k * kw
        d.line((x, cy - s * 0.05, x, cy + s * 0.3), fill=(60, 50, 40), width=5)
    for k in range(n):
        if k % 7 in (0, 1, 3, 4, 5):
            x = cx - s * 0.55 + (k + 1) * kw
            d.rectangle((x - kw * 0.3, cy - s * 0.05, x + kw * 0.3, cy + s * 0.14), fill=(30, 26, 26))
    for k in range(6):  # drone stops
        x = cx - s * 0.4 + k * s * 0.22
        d.ellipse((x - s * 0.05, cy - s * 0.32, x + s * 0.05, cy - s * 0.22), fill=GOLD)


def tabla(img, cx, cy, s):
    """The pair: the wooden dayan (tall) and the metal bayan (round), black syahi circles on top."""
    d = ImageDraw.Draw(img)
    x = cx - s * 0.6  # bayan
    d.chord((x - s * 0.55, cy - s * 0.5, x + s * 0.55, cy + s * 0.75), 0, 360, fill=COPPER)
    d.ellipse((x - s * 0.5, cy - s * 0.52, x + s * 0.5, cy - s * 0.22), fill=CREAM)
    d.ellipse((x - s * 0.08, cy - s * 0.44, x + s * 0.22, cy - s * 0.3), fill=(30, 26, 26))
    x = cx + s * 0.55  # dayan
    d.polygon([(x - s * 0.36, cy - s * 0.55), (x + s * 0.36, cy - s * 0.55), (x + s * 0.42, cy + s * 0.75), (x - s * 0.42, cy + s * 0.75)], fill=(120, 64, 34))
    for k in range(6):  # straps
        xx = x - s * 0.34 + k * s * 0.136
        d.line((xx, cy - s * 0.5, xx + (k - 2.5) * s * 0.02, cy + s * 0.72), fill=CREAM, width=8)
    d.ellipse((x - s * 0.38, cy - s * 0.68, x + s * 0.38, cy - s * 0.44), fill=CREAM)
    d.ellipse((x - s * 0.13, cy - s * 0.6, x + s * 0.13, cy - s * 0.52), fill=(30, 26, 26))


def sangam(img, cx, top, w, h):
    """Bageshwar: the Saryu and the Gomti meeting under a rising Makar sun, the ridge behind."""
    d = ImageDraw.Draw(img)
    sun(img, cx, top + h * 0.3, int(h * 0.2), MARIGOLD)
    mountains(img, int(top + h * 0.2), int(h * 0.4), w, fill=(70, 80, 110), snow=CREAM, cx=cx)
    lw = int(h * 0.09)
    left = [(cx - w * 0.48, top + h * 0.62), (cx - w * 0.3, top + h * 0.7), (cx - w * 0.12, top + h * 0.8), (cx, top + h * 0.92)]
    right = [(cx + w * 0.48, top + h * 0.6), (cx + w * 0.3, top + h * 0.72), (cx + w * 0.12, top + h * 0.8), (cx, top + h * 0.92)]
    for pts, col in ((left, SKY), (right, TEAL)):
        d.line(pts, fill=col, width=lw, joint='curve')
    d.line([(cx, top + h * 0.92), (cx, top + h * 1.02)], fill=(110, 200, 230), width=int(lw * 1.4))
    f = F('mukta', int(h * 0.07))
    d.text((cx - w * 0.3, top + h * 0.82), 'सरयू', font=f, fill=SKY, anchor='mt', language='hi')
    d.text((cx + w * 0.3, top + h * 0.82), 'गोमती', font=f, fill=TEAL, anchor='mt', language='hi')


def plank_table(img, x0, x1, y, color=(150, 96, 54)):
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((x0, y, x1, y + 90), radius=20, fill=color)
    d.line((x0 + 30, y + 30, x1 - 30, y + 30), fill=(120, 74, 40), width=8)
    for x in (x0 + 140, x1 - 180):
        d.rectangle((x, y + 90, x + 50, y + 520), fill=(120, 74, 40))


def d_uttaraini_kautik():
    img = canvas()
    sangam(img, W // 2, 160, 2600, 1500)
    y = text(img, 'उत्तरैणी कौतिक', fit_font('rozha', 'उत्तरैणी कौतिक', 2700, lang='hi'), 1760, CREAM, shadow=(0, 26, GERU), lang='hi')
    y = text(img, 'BAGESHWAR · SARYU–GOMTI SANGAM', fit_font('bebas', 'BAGESHWAR · SARYU–GOMTI SANGAM', 2500), y + 90, GOLD)
    y = text(img, 'the sun turns north. the hills come to the fair.', fit_font('kalam', 'the sun turns north. the hills come to the fair.', 2500, 170), y + 80, MARIGOLD)
    return img, y


def d_hit_pahad():
    img = canvas()
    mountains(img, 480, 960, 2100, fill=(70, 80, 110), snow=CREAM, cx=W // 2 + 380)
    skyline(img, 220, 1100, 1430)
    d = ImageDraw.Draw(img)
    d.line([(560, 1440), (1300, 1440), (1900, 1420), (2700, 1400)], fill=(150, 120, 90), width=16, joint='curve')  # the path out
    goat(img, W // 2 + 60, 1440 - 1.15 * 330, 330)
    y = text(img, 'हिट पहाड़', fit_font('rozha', 'हिट पहाड़', 2500, lang='hi'), 1660, CREAM, shadow=(0, 26, GERU), lang='hi')
    y = text(img, 'BYE, PLAINS. NOT LOOKING BACK.', fit_font('bebas', 'BYE, PLAINS. NOT LOOKING BACK.', 2500), y + 90, MARIGOLD)
    y = text(img, 'one bakri. one direction. upar.', F('kalam', 170), y + 80, GOLD)
    return img, y


def d_bring_to_the_table():
    img = canvas()
    y = text(img, 'WHAT I BRING', fit_font('bebas', 'WHAT I BRING', 2600, 900), 160, CREAM)
    y = text(img, 'to the table', fit_font('pacifico', 'to the table', 2200), y + 10, MARIGOLD, shadow=(12, 12, GERU))
    top = y + 620
    bowl(img, 760, top - 270, 330)
    baal_mithai(img, 1250, top - 230, 520, 200)
    chai(img, 2120, top - 360, 240)
    singori(img, 2560, top - 250, 200)
    plank_table(img, 300, W - 300, top)
    f = F('kalam', 120)
    d = ImageDraw.Draw(img)
    for x, label in ((760, 'bhatt'), (1510, 'baal mithai'), (2120, 'chai'), (2560, 'singori')):
        d.text((x, top + 600), label, font=f, fill=GOLD, anchor='mt')
    y = text(img, '+ sukoon, free with every order', F('kalam', 170), top + 820, CREAM)
    return img, y


def d_baithki_holi():
    img = canvas()
    harmonium(img, W // 2 - 420, 900, 560)
    tabla(img, W // 2 + 780, 860, 380)
    stars(img, 22, (300, 160, W - 300, 420), GOLD, seed=33)
    y = text(img, 'बैठकी होली', fit_font('rozha', 'बैठकी होली', 2700, lang='hi'), 1480, CREAM, shadow=(0, 26, (196, 30, 46)), lang='hi')
    y = text(img, 'PAUSH KE ITWAAR SE PHAGUN TAK', fit_font('bebas', 'PAUSH KE ITWAAR SE PHAGUN TAK', 2500), y + 90, MARIGOLD)
    y = text(img, 'harmonium on. raag kafi. chai on repeat.', fit_font('kalam', 'harmonium on. raag kafi. chai on repeat.', 2500, 170), y + 80, GOLD)
    return img, y


# ---------------------------------------------------------------- 21 Dec 2026 weekly trend run

def slate_house(img, cx, base, s, wall=(214, 196, 168), roof=(110, 116, 132), door=(120, 64, 34)):
    """A two-storey Kumaoni stone house: grey slate (pathar) roof, carved wooden door and window (likhai)."""
    d = ImageDraw.Draw(img)
    d.rectangle((cx - s, base - s * 1.3, cx + s, base), fill=wall)
    d.polygon([(cx - s * 1.25, base - s * 1.25), (cx, base - s * 2.0), (cx + s * 1.25, base - s * 1.25)], fill=roof)
    for k in range(1, 4):  # slate courses
        y = base - s * 1.25 - k * s * 0.18
        half = s * 1.25 * (1 - k * 0.24)
        d.line((cx - half, y, cx + half, y), fill=(84, 88, 104), width=max(4, int(s // 30)))
    d.rectangle((cx - s * 0.22, base - s * 0.62, cx + s * 0.22, base), fill=door, outline=GOLD, width=max(4, int(s // 24)))
    d.rectangle((cx - s * 0.75, base - s * 1.12, cx - s * 0.38, base - s * 0.78), fill=door, outline=GOLD, width=max(4, int(s // 24)))
    d.rectangle((cx + s * 0.38, base - s * 1.12, cx + s * 0.75, base - s * 0.78), fill=(250, 210, 120))  # a lamp is on inside


def terraces(img, x0, x1, top, n=5, color=(70, 110, 70)):
    """Stepped terrace fields (seedhi daar khet) falling away below the village."""
    d = ImageDraw.Draw(img)
    for k in range(n):
        y = top + k * 90
        inset = k * 60
        d.rounded_rectangle((x0 + inset, y, x1 - inset, y + 60), radius=30, fill=tuple(max(0, c - k * 8) for c in color))


def strike(img, box, color=RED, width=46):
    """A hand-drawn red line through a word (crossing out the wrong answer)."""
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    d.line([(x0, y1), ((x0 + x1) / 2, (y0 + y1) / 2 + 12), (x1, y0)], fill=color, width=width, joint='curve')


def d_ghaam():
    """The 'third option' meme (pord, trian): not thand, not garmi. Ghaam, the winter sun on the chakhul."""
    img = canvas()
    sun(img, W // 2, 560, 330, MARIGOLD)
    mountains(img, 700, 520, 2500, fill=(70, 80, 110), snow=CREAM)
    for x, s in ((W // 2 - 760, 210), (W // 2 + 760, 230)):
        slate_house(img, x, 1240, s)
    y = text(img, 'THAND. GARMI.', fit_font('bebas', 'THAND. GARMI.', 2500, 700), 1380, (150, 160, 185))
    y = text(img, 'घाम', fit_font('rozha', 'घाम', 1700, 900, lang='hi'), y + 150, MARIGOLD, shadow=(0, 28, GERU), lang='hi')
    y = text(img, 'THE THIRD TEMPERATURE', fit_font('bebas', 'THE THIRD TEMPERATURE', 2400), y + 70, CREAM)
    y = text(img, 'only pahadis know it. ask aama on the roof.', fit_font('kalam', 'only pahadis know it. ask aama on the roof.', 2500, 170), y + 70, GOLD)
    return img, y


def d_arumora_japan():
    """Rides the 'Japan-ise an Indian town' reels (Dec 2026): we cross out the Japan name and keep the real one."""
    img = canvas()
    sun(img, W // 2, 620, 420, (214, 40, 57), rays=False)  # a red winter sun, the joke's only nod to the flag
    mountains(img, 520, 700, 2600, fill=(56, 64, 92), snow=CREAM)
    f = fit_font('bebas', 'ARUMŌRA, JAPAN?', 2400, 520)
    top = 1340
    bottom = text(img, 'ARUMŌRA, JAPAN?', f, top, (150, 160, 185))
    b = ImageDraw.Draw(img).textbbox((W // 2, top), 'ARUMŌRA, JAPAN?', font=f, anchor='mt')
    strike(img, (b[0] - 40, b[1] + 20, b[2] + 40, b[3] - 10))
    y = text(img, 'अल्मोड़ा, कुमाऊँ', fit_font('rozha', 'अल्मोड़ा, कुमाऊँ', 2600, 700, lang='hi'), bottom + 90, CREAM, shadow=(0, 26, GERU), lang='hi')
    y = text(img, 'NO VISA. SAME SUKOON. BETTER MOUNTAINS.', fit_font('bebas', 'NO VISA. SAME SUKOON. BETTER MOUNTAINS.', 2500), y + 80, MARIGOLD)
    return img, y


def d_myar_gaun():
    """Our answer to the 'everybody is from a village' line: yes, and mine has a view."""
    img = canvas()
    mountains(img, 160, 760, 2600, fill=(70, 80, 110), snow=CREAM)
    for x, base, s in ((W // 2 - 620, 1180, 190), (W // 2, 1130, 230), (W // 2 + 640, 1190, 180)):
        slate_house(img, x, base, s)
    terraces(img, 360, W - 360, 1220, n=3)
    y = text(img, "EVERYONE'S FROM A VILLAGE.", fit_font('bebas', "EVERYONE'S FROM A VILLAGE.", 2600), 1560, CREAM)
    y = text(img, 'Mine has a view.', fit_font('pacifico', 'Mine has a view.', 2300), y + 40, MARIGOLD, shadow=(12, 12, GERU))
    y = text(img, 'म्यर गौं', fit_font('rozha', 'म्यर गौं', 1400, 520, lang='hi'), y + 60, GOLD, lang='hi')
    return img, y


def d_buransh_redder():
    """Valentine's, pahadi style: the poem's first line, then the rhododendron wins."""
    img = canvas()
    buransh(img, W // 2, 640, 520, seed=8)
    y = text(img, 'ROSES ARE RED.', fit_font('bebas', 'ROSES ARE RED.', 2300, 700), 1280, (150, 160, 185))
    y = text(img, 'BURANSH', fit_font('bebas', 'BURANSH', 2600, 1000), y + 30, (240, 70, 90), shadow=(0, 28, (110, 20, 30)))
    y = text(img, 'IS REDDER.', fit_font('bebas', 'IS REDDER.', 2000, 700), y + 10, CREAM)
    y = text(img, 'बुरांश · love grows wild at 2,000 m', fit_font('kalam', 'बुरांश · love grows wild at 2,000 m', 2400, 160), y + 90, GOLD, lang='hi')
    return img, y


# ---------------------------------------------------------------- 28 Dec 2026 weekly trend run

def check_row(img, x, y, label, font, ok=True, fill=CREAM):
    """One line of a hand-ticked list: a square box, a tick (or a red cross through the line), then the words."""
    d = ImageDraw.Draw(img)
    s = font.size
    d.rounded_rectangle((x, y + s * 0.12, x + s * 0.8, y + s * 0.92), radius=int(s * 0.12), outline=fill, width=max(8, s // 14))
    if ok:
        d.line([(x + s * 0.14, y + s * 0.52), (x + s * 0.36, y + s * 0.76), (x + s * 0.92, y - s * 0.05)], fill=MARIGOLD, width=max(12, s // 9), joint='curve')
    d.text((x + s * 1.15, y), label, font=font, fill=fill if ok else (150, 160, 185), anchor='lt')
    if not ok:
        b = d.textbbox((x + s * 1.15, y), label, font=font, anchor='lt')
        strike(img, (x - 20, b[1] + 10, b[2] + 30, b[3] - 5), RED, max(16, s // 6))
    return y + int(s * 1.25)


def d_packing_list_2027():
    """The 'things we're leaving in 2026' reels, turned into a packing list for the new year."""
    img = canvas()
    mountains(img, 120, 520, 2600, fill=(70, 80, 110), snow=CREAM)
    y = text(img, '2027 PACKING LIST', fit_font('bebas', '2027 PACKING LIST', 2600, 700), 760, MARIGOLD, shadow=(0, 24, GERU))
    y = text(img, 'pahadi edition', fit_font('pacifico', 'pahadi edition', 1500, 300), y + 30, CREAM)
    f = F('bebas', 230)
    rows = [('OONI TOPI', True), ('BHATT · GHUGHUTE · BAAL MITHAI', True), ('ONE HOODIE. FULL SUKOON.', True), ('GHAAM ON THE ROOF', True), ('STRESS', False)]
    widest = max(ImageDraw.Draw(img).textbbox((0, 0), r, font=f)[2] for r, _ in rows) + int(f.size * 1.15)
    x = (W - widest) // 2
    y += 140
    for label, ok in rows:
        y = check_row(img, x, y, label, f, ok)
    y = text(img, 'leaving the rest in 2026.', fit_font('kalam', 'leaving the rest in 2026.', 2200, 190), y + 60, GOLD)
    return img, y


def d_ghughutiya_tyar():
    """Ghughutiya (Uttarayani, Makar Sankranti): ghughute are fried the evening before; next morning the children call the crows and the kauva gets the first bite."""
    img = canvas()
    sun(img, W // 2 + 760, 420, 200, MARIGOLD)
    crow(img, W // 2 - 260, 640, 380)
    ghughuti_mala(img, 1020, 2300)
    y = text(img, 'घुघुतिया त्यार', fit_font('rozha', 'घुघुतिया त्यार', 2600, 800, lang='hi'), 1500, CREAM, shadow=(0, 26, GERU), lang='hi')
    y = text(img, 'KAUVA EATS FIRST.', fit_font('bebas', 'KAUVA EATS FIRST.', 2500, 700), y + 70, MARIGOLD)
    y = text(img, 'family rules. since forever.', fit_font('kalam', 'family rules. since forever.', 2200, 200), y + 60, GOLD)
    return img, y


def sarson(img, x0, x1, base, seed=12):
    """A strip of flowering mustard (sarson) and wild yellow blooms: the colour of Basant."""
    d = ImageDraw.Draw(img)
    rnd = random.Random(seed)
    for _ in range(70):
        x = rnd.randint(x0, x1)
        top = base - rnd.randint(160, 520)
        d.line((x, base, x + rnd.randint(-40, 40), top), fill=(90, 140, 70), width=12)
        for _ in range(rnd.randint(3, 6)):
            fx, fy, r = x + rnd.randint(-46, 46), top + rnd.randint(-40, 60), rnd.randint(18, 34)
            d.ellipse((fx - r, fy - r, fx + r, fy + r), fill=rnd.choice([(250, 204, 40), (245, 180, 30), (255, 222, 90)]))


def d_pingli_basant():
    """Basant Panchami: Kumaon wears yellow. Pingli (पिंगली) is the Kumaoni word for it."""
    img = canvas()
    sun(img, W // 2, 520, 300, (255, 206, 60))
    sarson(img, 260, W - 260, 1150)
    y = text(img, 'PINGLI', fit_font('bebas', 'PINGLI', 2600, 1100), 1260, (255, 206, 60), shadow=(0, 30, (150, 96, 10)))
    y = text(img, 'IS THE NEW BLACK', fit_font('bebas', 'IS THE NEW BLACK', 2500, 600), y + 20, CREAM)
    y = text(img, 'बसंत ऐगो · पिंगली रंग', fit_font('rozha', 'बसंत ऐगो · पिंगली रंग', 2300, 300, lang='hi'), y + 90, GOLD, lang='hi')
    return img, y


def d_pahadi_before_trending():
    """Nostalgia season (2026 was 'the new 2016'; the 1980s AI-portrait wave): an 80s sunset for the people who were pahadi first."""
    img = canvas()
    cx, cy, r = W // 2, 760, 560
    sunset = gradient((2 * r, 2 * r), [(255, 210, 80), (245, 120, 60), (214, 40, 90)], vertical=True)
    m = Image.new('L', (2 * r, 2 * r), 0)
    md = ImageDraw.Draw(m)
    md.ellipse((0, 0, 2 * r, 2 * r), fill=255)
    for k in range(6):  # the retro slats across the lower half
        yy = int(r * 1.05 + k * r * 0.16)
        md.rectangle((0, yy, 2 * r, yy + int(18 + k * 9)), fill=0)
    sunset.putalpha(m)
    img.alpha_composite(sunset, (cx - r, cy - r))
    mountains(img, 860, 560, 2700, fill=(40, 30, 80), snow=(255, 150, 190))
    y = gradient_text(img, 'PAHADI', fit_font('bungee', 'PAHADI', 2600, 800), 1500, [(120, 220, 255), (200, 170, 255), (255, 120, 200)])
    y = text(img, 'before it was trending', fit_font('pacifico', 'before it was trending', 2500, 420), y + 60, MARIGOLD, shadow=(12, 12, GERU))
    y = text(img, 'NO FILTER. NO RELOCATION REEL. JUST BORN HERE.', fit_font('bebas', 'NO FILTER. NO RELOCATION REEL. JUST BORN HERE.', 2500), y + 80, CREAM)
    return img, y


AI = OUT / 'ai'  # cinematic art made in Suno (Visuals) or ChatGPT: shop/curated-src/slogans/ai/<short>.jpg, no text in it


DARK_CUT = {'plot-twist': 52, 'sukoon-coordinates': 52, 'rave-in-the-clouds': 52, 'pahadi-gps': 52, 'monal-mode': 52, 'bedu-pako': 40, 'kafal-pako': 40, 'ghughuti-basuti': 30}


def ai_hero(short, lines, art_h=2500):
    """Brand-grade version: the AI artwork on top, feathered into transparency so it melts into a black garment,
    with our own crisp type over its lower fade (AI image models garble Devanagari; real fonts never do)."""
    img = canvas()
    art = Image.open(AI / f'{short}.jpg').convert('RGB')
    s = art_h / art.height
    art = art.resize((round(art.width * s), art_h), Image.LANCZOS)
    w, h = art.size
    m = Image.new('L', (w, h), 0)  # rounded inset blurred hard: soft on every side, longest at the bottom
    ImageDraw.Draw(m).rounded_rectangle((170, 150, w - 170, h - 420), radius=420, fill=255)
    m = m.filter(ImageFilter.GaussianBlur(150))
    k = DARK_CUT.get(short, 18)  # art with a dark tee mock-up baked in needs a higher cut so the tee prints as no ink
    lum = art.convert('L').point(lambda v: 255 if v > k + 12 else 0 if v < k else int((v - k) * 255 / 12))  # near-black prints as no ink
    art.putalpha(ImageChops.multiply(m, lum))
    img.alpha_composite(art.convert('RGBA'), ((W - w) // 2, 0))
    fonts = [fit_font(fnt, t, 2800, size, lang='hi') for t, fnt, size, col, sh in lines]
    d = ImageDraw.Draw(img)
    block = sum(d.textbbox((0, 0), t, font=f, anchor='lt', language='hi')[3] + 40 for (t, *_), f in zip(lines, fonts))
    y = min(h - 560, H - block - 40)
    for (t, fnt, size, col, sh), f in zip(lines, fonts):
        y = text(img, t, f, y, col, shadow=(0, 18, sh) if sh else None, lang='hi') + 40
    return img, y


def d_ai_hair():
    return ai_hero('my-hair-is-sweet', [('My hair', 'pacifico', 440, CREAM, (60, 30, 10)), ('is sweet.', 'pacifico', 440, MARIGOLD, (110, 50, 20)), ('बाल मिठाई · अल्मोड़ा', 'mukta', 190, GOLD, None)])


def d_ai_heaven():
    return ai_hero('kumaon-is-heaven', [('KUMAON', 'bebas', 820, CREAM, (40, 44, 70)), ('is heaven', 'pacifico', 380, MARIGOLD, GERU)])


def d_ai_guldaar():
    return ai_hero('guldaar-mode', [('GULDAAR MODE: ON', 'bebas', 600, MARIGOLD, (70, 35, 10)), ('quiet. fearless. pahadi.', 'kalam', 200, CREAM, None)])


def d_ai_maal():
    return ai_hero('maal-baal-pataal', [('माल · बाल · पटाल', 'rozha', 640, CREAM, GERU), ('MAAL  ·  BAAL  ·  PATAAL', 'bebas', 300, MARIGOLD, None)])


DESIGNS = {
    # id: (render, title, tagline, kids-friendly)
    'auto-20261203-slogan-maal-baal-pataal': (d_ai_maal, 'Maal · Baal · Pataal', 'Almora in three words. Every pahadi gets it; everyone else asks.', False),
    'auto-20261203-slogan-my-hair-is-sweet': (d_ai_hair, 'My Hair Is Sweet', 'Baal = hair. Baal mithai = Almora’s sweetest export. Do the maths.', True),
    'auto-20261203-slogan-kumaon-is-heaven': (d_ai_heaven, 'Kumaon Is Heaven', 'Snow peaks, a marigold sun and the only review Kumaon needs.', True),
    'auto-20261203-slogan-bedu-pako': (d_bedu_pako, 'Bedu Pako Baramasa', 'The hills’ most-sung folk line, with the wild figs it sings about.', True),
    'auto-20261203-slogan-kafal-pako': (d_kafal_pako, 'Kaafal Pako', 'The kaafal bird’s cry from the old Kumaoni tale, with a bunch of ripe red kaafal.', True),
    'auto-20261203-slogan-ghughuti-basuti': (d_ghughuti_basuti, 'Ghughuti Basuti', 'The lullaby every Kumaoni grew up on, on a hand-drawn aipan medallion.', True),
    'auto-20261203-slogan-pahadi-chhu': (d_pahadi_chhu, 'Main Pahadi Chhu', 'मैं पहाड़ी छूँ: said in pure Kumaoni, worn with pride.', True),
    'auto-20261203-slogan-altitude-attitude': (d_altitude_attitude, 'Altitude > Attitude', 'Almora, 1,642 m above your problems.', True),
    'auto-20261203-slogan-out-of-office': (d_out_of_office, 'Out Of Office: Kumaon', 'Auto-reply on. Network one bar. Sukoon one hundred per cent.', False),
    'auto-20261203-slogan-pahadi-wifi': (d_pahadi_wifi, 'Pahadi Wi-Fi', '1 bar network. Full bar sukoon.', True),
    'auto-20261203-slogan-bhatt-ki-daal': (d_bhatt_ki_daal, 'Bhatt Ki Daal > Diet Plan', 'Black-soybean chudkani beats every diet chart on the internet.', True),
    'auto-20261203-slogan-chai-chill-chotiyan': (d_chai_chill_chotiyan, 'Chai. Chill. Chotiyan.', 'A cutting chai whose steam turns into Himalayan peaks.', True),
    'auto-20261203-slogan-buransh-season': (d_buransh_season, 'Buransh Season', 'When the rhododendrons bloom and the hills turn red.', True),
    'auto-20261203-slogan-guldaar-mode': (d_ai_guldaar, 'Guldaar Mode: On', 'Quiet. Fearless. Pahadi. Leopard rosettes, Kumaon attitude.', True),
    'auto-20261203-slogan-monal-mode': (d_monal_mode, 'Monal Mode: On', 'Uttarakhand’s state bird in rainbow type: too colourful for the plains.', True),
    'auto-20261203-slogan-jhoda-squad': (d_jhoda_squad, 'Jhoda Squad', 'Arms linked, feet in sync: the Kumaoni ring dance, for your crew.', True),
    'auto-20261203-slogan-aipan-wallpaper': (d_aipan_wallpaper, 'Aipan > Wallpaper', 'A hand-drawn-style aipan frame in rice white on geru red.', True),
    'auto-20261203-slogan-golu-devta': (d_golu_devta, 'Jai Golu Devta', 'The god of justice of Chitai, Almora, with the temple’s famous bells. Made with respect.', True),
    'auto-20261203-slogan-nanda-devi': (d_nanda_devi, 'Jai Maa Nanda', 'Nanda Devi, 7,816 m: the goddess and the peak. Made with respect.', True),
    'auto-20261203-slogan-kale-kauva': (d_kale_kauva, 'Kale Kauva Kale', 'The Ghughutiya morning call, with the crow and the ghughuti garland.', True),
    'auto-20261203-slogan-filmy-pahadi': (d_filmy_pahadi, 'Filmy Hoon, Par Pahadi Hoon', 'Main character energy, mountain-grown.', True),
    'auto-20261203-slogan-hero-ki-entry': (d_hero_entry, 'Hero Ki Entry: 2,000 m Se', 'Slow motion, wind in the hair, mountains in the background.', True),
    'auto-20261203-slogan-interval': (d_interval, 'Interval: Second Half In Kumaon', 'A cinema ticket for the better half of the story.', True),
    'auto-20261203-slogan-plot-twist': (d_plot_twist, 'Plot Twist: Main Pahadi Hoon', 'The reveal nobody saw coming. Everybody should have.', True),
    'auto-20261203-slogan-singori-lover': (d_singori, 'Singori Lover', 'Khoya sweet in a maalu-leaf cone: Almora’s other sweet.', True),
    'auto-20261203-slogan-pichhaura-pride': (d_pichhaura, 'Pichhaura Pride', 'Saffron, red and aipan: the Kumaoni wedding drape as a print.', True),
    'auto-20261203-slogan-sukoon-coordinates': (d_sukoon_coordinates, 'Coordinates Of Sukoon', 'Almora’s latitude and longitude on a compass rose.', True),
    # 5 Dec 2026: cinematic Suno art + hilarious pahadi truths (AI art only; the words are our own fonts)
    'auto-20261205-slogan-just-2-km': (lambda: ai_hero('just-2-km', AI_LINES['just-2-km']), 'Bas 2 KM Aur', 'A pahadi’s “just 2 km” is 9 km, uphill, both ways. Ask anyone who trusted one.', True),
    'auto-20261205-slogan-dhaba-noodles': (lambda: ai_hero('dhaba-noodles', AI_LINES['dhaba-noodles']), 'Noodles At 3,000 M Hit Different', 'Snow outside, a kettle on the stove and the best bowl of your life at a pass-top dhaba.', True),
    'auto-20261205-slogan-pahadi-gps': (lambda: ai_hero('pahadi-gps', AI_LINES['pahadi-gps']), 'Pahadi GPS', '“Bas aage se left, phir seedha upar.” Every direction in the hills, in one signpost.', True),
    'auto-20261205-slogan-rave-in-the-clouds': (lambda: ai_hero('rave-in-the-clouds', AI_LINES['rave-in-the-clouds']), 'Rave In The Clouds', 'Lasers over snow peaks, the drop at 3,000 m. The Rave Series goes high.', False),
    'auto-20261208-slogan-shaadi-pahadon-mein': (lambda: ai_hero('shaadi-pahadon-mein', AI_LINES['shaadi-pahadon-mein']), 'Shaadi Pahadon Mein', 'Mandap in a meadow, marigolds on every pillar and snow peaks on the guest list. The destination wedding, pahadi style.', False),
    'auto-20261208-slogan-pichhaura-bride': (lambda: ai_hero('pichhaura-bride', AI_LINES['pichhaura-bride']), 'Rangwali Pichhaura', 'Saffron, red dots and a gold border: the drape every Kumaoni bride waits for.', False),
    'auto-20261208-slogan-team-bride': (lambda: ai_hero('team-bride', AI_LINES['team-bride']), 'Team Bride', 'Bangles, mehndi and marigolds. Here for her, the photos and the dance floor.', False),
    'auto-20261208-slogan-team-groom': (lambda: ai_hero('team-groom', AI_LINES['team-groom']), 'Team Groom', 'Safa tied, garland ready. Here for him, the baraat and second helpings.', False),
    'auto-20261208-slogan-honeymoon-mode': (lambda: ai_hero('honeymoon-mode', AI_LINES['honeymoon-mode']), 'Honeymoon Mode: On', 'Two cups of chai, one blanket, one valley at sunrise. Phones on silent.', False),
    'auto-20261208-slogan-just-married': (lambda: ai_hero('just-married', AI_LINES['just-married']), 'Just Married', 'A scooter in marigolds, two helmets and a hill road at sunset. First trip as two.', False),
    'auto-20261208-slogan-chhota-pahadi': (lambda: ai_hero('chhota-pahadi', AI_LINES['chhota-pahadi']), 'Chhota Pahadi', 'Small size, full mountain. For the littlest pahadi in the house.', False),
    'auto-20261208-slogan-aama-favourite': (lambda: ai_hero('aama-favourite', AI_LINES['aama-favourite']), "Aama's Favourite", 'Every grandmother has one. This one is wearing it.', False),
    'auto-20261208-slogan-little-explorer': (lambda: ai_hero('little-explorer', AI_LINES['little-explorer']), 'Little Explorer', 'Backpack, binoculars, a map and somewhere to be. Next stop: Kumaon.', False),
    'auto-20261208-slogan-bas-2-km-aur': (lambda: ai_hero('bas-2-km-aur', AI_LINES['bas-2-km-aur']), 'Are We There Yet?', 'Every hill road trip, every five minutes. The answer never changes: bas 2 km aur.', False),
    'auto-20261208-slogan-ghar-ka-superstar': (lambda: ai_hero('ghar-ka-superstar', AI_LINES['ghar-ka-superstar']), 'Ghar Ka Superstar', 'The star of every family function. Makes an entry only after nap time.', False),
    'auto-20261208-slogan-phool-dei': (lambda: ai_hero('phool-dei', AI_LINES['phool-dei']), 'Phool Dei', 'Spring morning, a basket of flowers and a blessing for every doorstep.', False),
    'auto-20261206-slogan-thand-nahi-lagti': (lambda: ai_hero('thand-nahi-lagti', AI_LINES['thand-nahi-lagti']), 'Thand Nahi Lagti', 'Minus five, snowing, everyone in jackets. The pahadi? T-shirt. Obviously.', True),
    'auto-20261206-slogan-bandar-chashma': (lambda: ai_hero('bandar-chashma', AI_LINES['bandar-chashma']), 'Bandar Le Gaya Chashma', 'Every hill-station trip has one villain, and he looks great in your sunglasses.', True),
    # 7 Dec 2026 weekly trend run: drawn in code now; drop the cinematic art (PROMPTS.md) to upgrade each one
    'auto-20261207-slogan-le-kauva-bado': (d_le_kauva_bado, 'Le Kauva Bado', 'The Ghughutiya bargain every Kumaoni child makes: one bado for the crow, a pot of gold for me.', True),
    'auto-20261207-slogan-bukhari-season': (d_bukhari_season, 'Bukhari Season', '“It’s cold outside, come in”: the iron stove, the kettle and the whole family round it.', True),
    'auto-20261207-slogan-pahadi-perks': (d_pahadi_perks, 'Pahadi Perks', 'The offer letter from Pahad Pvt. Ltd.: Himalaya desk view, unlimited chai, salary paid in sukoon.', True),
    'auto-20261207-slogan-saal-naya-pahad-wahi': (d_saal_naya, 'Saal Naya, Pahad Wahi', 'New year, same mountains, new excuses to go. The 2027 resolution that actually sticks.', True),
    'auto-20261207-slogan-myar-pahadi': (d_myar_pahadi, 'Myar Pahadi', 'The hard launch, Kumaoni style: म्यर पहाड़ी (my pahadi), with an arrow. Buy two.', False),
    # 14 Dec 2026 weekly trend run: drawn in code now; drop the cinematic art (PROMPTS.md) to upgrade each one
    'auto-20261214-slogan-uttaraini-kautik': (d_uttaraini_kautik, 'Uttaraini Kautik', 'Bageshwar’s Uttarayani fair, where the Saryu meets the Gomti under the Makar sun. The hills come to the fair.', True),
    'auto-20261214-slogan-hit-pahad': (d_hit_pahad, 'Hit Pahad', 'One bakri, walking away from the city towards the snow, not looking back. हिट पहाड़: come on, to the hills.', True),
    'auto-20261214-slogan-bring-to-the-table': (d_bring_to_the_table, 'What I Bring To The Table', 'Bhatt, baal mithai, chai and singori on a wooden plank. Sukoon free with every order.', True),
    'auto-20261214-slogan-baithki-holi': (d_baithki_holi, 'Baithki Holi Season', 'Harmonium, tabla and raag kafi from the first Sunday of Paush to Phagun: Kumaon’s sitting Holi.', True),
    # 21 Dec 2026 weekly trend run: drawn in code now; drop the cinematic art (PROMPTS.md) to upgrade each one
    'auto-20261221-slogan-ghaam': (d_ghaam, 'Ghaam: The Third Temperature', 'Not thand, not garmi: घाम, the winter sun on the roof that only pahadis know. Ask aama.', True),
    'auto-20261221-slogan-arumora-japan': (d_arumora_japan, 'Arumōra, Japan? No.', 'The Japan-name trend, crossed out: अल्मोड़ा, कुमाऊँ. No visa, same sukoon, better mountains.', True),
    'auto-20261221-slogan-myar-gaun': (d_myar_gaun, 'Myar Gaun: Mine Has A View', 'Everyone’s from a village. Mine has slate roofs, terrace fields and the Himalaya out front. म्यर गौं.', True),
    'auto-20261221-slogan-buransh-redder': (d_buransh_redder, 'Buransh Is Redder', 'Roses are red. Buransh is redder. A pahadi Valentine: love grows wild at 2,000 m.', False),
    # 28 Dec 2026 weekly trend run: drawn in code now; drop the cinematic art (PROMPTS.md) to upgrade each one
    'auto-20261228-slogan-packing-list-2027': (d_packing_list_2027, '2027 Packing List: Pahadi Edition', 'Ooni topi, bhatt, ghughute, one hoodie and ghaam on the roof: ticked. Stress: left in 2026.', True),
    'auto-20261228-slogan-ghughutiya-tyar': (d_ghughutiya_tyar, 'Ghughutiya Tyar: Kauva Eats First', 'घुघुतिया त्यार: the ghughute mala is ready, the crows are called, and the kauva gets the first bite. Family rules.', True),
    'auto-20261228-slogan-pingli-basant': (d_pingli_basant, 'Pingli Is The New Black', 'Basant Panchami in Kumaon: बसंत ऐगो, and the hills wear pingli (yellow). Sarson, sun and spring.', True),
    'auto-20261228-slogan-pahadi-before-trending': (d_pahadi_before_trending, 'Pahadi Before It Was Trending', 'An 80s sunset over the snow: no filter, no relocation reel, just born here.', True),
}


# Brand-grade upgrade path: drop a cinematic, text-free artwork at shop/curated-src/slogans/ai/<short>.jpg
# (Suno Visuals or ChatGPT; prompts in slogans/ai/PROMPTS.md) and the design switches to ai_hero() with these lines.
P = ('pacifico', 'abril', 'bebas', 'rozha', 'yatra', 'mukta', 'kalam', 'bungee')
AI_LINES = {
    'my-hair-is-sweet': [('My hair', 'pacifico', 440, CREAM, (60, 30, 10)), ('is sweet.', 'pacifico', 440, MARIGOLD, (110, 50, 20)), ('बाल मिठाई · अल्मोड़ा', 'mukta', 190, GOLD, None)],
    'kumaon-is-heaven': [('KUMAON', 'bebas', 820, CREAM, (40, 44, 70)), ('is heaven', 'pacifico', 380, MARIGOLD, GERU)],
    'guldaar-mode': [('GULDAAR MODE: ON', 'bebas', 600, MARIGOLD, (70, 35, 10)), ('quiet. fearless. pahadi.', 'kalam', 200, CREAM, None)],
    'maal-baal-pataal': [('माल · बाल · पटाल', 'rozha', 640, CREAM, GERU), ('MAAL  ·  BAAL  ·  PATAAL', 'bebas', 300, MARIGOLD, None)],
    'bedu-pako': [('बेड़ु पाको बारामासा', 'yatra', 520, CREAM, (120, 50, 110)), ('THE FOLK SONG OF THE HILLS', 'bebas', 200, GOLD, None)],
    'kafal-pako': [('काफल पाको,', 'yatra', 480, CREAM, None), ('मैंल नि चाखो', 'yatra', 480, (230, 70, 90), None)],
    # Wedding and honeymoon range (7 Dec 2026, founder: "same we can have for wedding and honeymoon"; art from the free cloud bridge, our own words)
    'shaadi-pahadon-mein': [('शादी पहाड़ों में', 'rozha', 560, CREAM, GERU), ('mandap · mountains · marigold', 'kalam', 190, GOLD, None)],
    'pichhaura-bride': [('रंगवाली पिछौड़ा', 'rozha', 560, CREAM, GERU), ('the bride wore tradition', 'kalam', 210, MARIGOLD, None)],
    'team-bride': [('TEAM BRIDE', 'bebas', 700, CREAM, (110, 30, 30)), ('ladkiwale · here for the dance floor', 'kalam', 190, MARIGOLD, None)],
    'team-groom': [('TEAM GROOM', 'bebas', 700, CREAM, (70, 45, 20)), ('baraati · here for the food', 'kalam', 200, MARIGOLD, None)],
    'honeymoon-mode': [('Honeymoon', 'pacifico', 460, CREAM, (60, 30, 10)), ('MODE: ON', 'bebas', 420, MARIGOLD, (110, 50, 20)), ('do chai · ek pahad', 'kalam', 190, GOLD, None)],
    'just-married': [('JUST MARRIED', 'bebas', 660, CREAM, (30, 60, 110)), ('first trip as two', 'kalam', 220, MARIGOLD, None)],
    # Kids' range (7 Dec 2026, founder: Kumaoni, travel and filmi-style originals for children; art from the free cloud bridge)
    'chhota-pahadi': [('छोटा पहाड़ी', 'rozha', 600, CREAM, GERU), ('small size · full mountain', 'kalam', 190, GOLD, None)],
    'aama-favourite': [("Aama's favourite", 'pacifico', 420, CREAM, (60, 30, 10)), ('आमा की जान', 'mukta', 260, MARIGOLD, None)],
    'little-explorer': [('LITTLE EXPLORER', 'bebas', 600, CREAM, (30, 60, 110)), ('next stop: Kumaon', 'kalam', 220, GOLD, None)],
    'bas-2-km-aur': [('ARE WE THERE YET?', 'bebas', 540, CREAM, (20, 70, 40)), ('“bas 2 km aur.”', 'kalam', 260, MARIGOLD, None)],
    'ghar-ka-superstar': [('GHAR KA', 'bebas', 420, CREAM, (70, 45, 20)), ('Superstar', 'pacifico', 520, MARIGOLD, (110, 50, 20)), ('entry after nap time', 'kalam', 180, GOLD, None)],
    'phool-dei': [('फूलदेई', 'rozha', 620, CREAM, GERU), ('छम्मा देई · flowers on every doorstep', 'mukta', 170, GOLD, None)],
    'ghughuti-basuti': [('घुघुती बासूती', 'rozha', 560, CREAM, GERU), ('ama’s lullaby, still playing in my head', 'kalam', 150, GOLD, None)],
    'pahadi-chhu': [('मैं पहाड़ी छूँ', 'rozha', 640, CREAM, (60, 64, 90)), ('PAHADI BY BIRTH.  PAHADI BY HEART.', 'bebas', 220, MARIGOLD, None)],
    'altitude-attitude': [('ALTITUDE > ATTITUDE', 'bungee', 300, CREAM, (60, 64, 90)), ('ALMORA · 1,642 M ABOVE YOUR PROBLEMS', 'bebas', 190, GOLD, None)],
    'out-of-office': [('Out of office.', 'abril', 400, CREAM, None), ('Currently in Kumaon.', 'pacifico', 330, MARIGOLD, None)],
    'pahadi-wifi': [('PAHADI WI-FI', 'bungee', 420, CREAM, None), ('1 bar network. Full bar sukoon.', 'kalam', 200, MARIGOLD, None)],
    'bhatt-ki-daal': [('Bhatt ki daal', 'abril', 420, CREAM, None), ('>  your diet plan', 'pacifico', 330, MARIGOLD, None)],
    'chai-chill-chotiyan': [('Chai. Chill. Chotiyan.', 'abril', 360, CREAM, GERU)],
    'buransh-season': [('BURANSH SEASON', 'bebas', 700, (240, 70, 90), (110, 20, 30)), ('when the hills turn red · बुरांश', 'kalam', 160, GOLD, None)],
    'monal-mode': [('MONAL MODE: ON', 'bungee', 360, CREAM, None), ('too colourful for the plains', 'kalam', 180, GOLD, None)],
    'jhoda-squad': [('JHODA SQUAD', 'bebas', 760, CREAM, GERU), ('arms linked. feet in sync.', 'kalam', 170, GOLD, None)],
    'aipan-wallpaper': [('AIPAN > wallpaper', 'abril', 420, CREAM, GERU), ('ऐपण · hand-drawn since forever', 'kalam', 160, GOLD, None)],
    'golu-devta': [('जय गोलू देवता', 'rozha', 600, CREAM, GERU), ('न्याय के देवता · चितई · अल्मोड़ा', 'mukta', 200, GOLD, None)],
    'nanda-devi': [('जय माँ नंदा', 'rozha', 620, CREAM, GERU), ('NANDA DEVI · 7,816 M', 'bebas', 220, GOLD, None)],
    'kale-kauva': [('काले कौवा काले', 'yatra', 480, CREAM, None), ('घुघुती माला खा ले', 'yatra', 440, MARIGOLD, None)],
    'filmy-pahadi': [('Filmy hoon.', 'abril', 440, CREAM, None), ('Par pahadi hoon.', 'pacifico', 400, MARIGOLD, GERU)],
    'hero-ki-entry': [('HERO KI ENTRY', 'bungee', 380, CREAM, GERU), ('2,000 metre se.', 'pacifico', 300, MARIGOLD, None)],
    'interval': [('INTERVAL', 'bungee', 420, GOLD, None), ('Second half: Kumaon mein.', 'pacifico', 280, CREAM, None)],
    'plot-twist': [('PLOT TWIST:', 'bebas', 600, MARIGOLD, None), ('main pahadi hoon.', 'pacifico', 380, CREAM, GERU)],
    'singori-lover': [('SINGORI', 'bebas', 800, CREAM, (40, 110, 60)), ('lover', 'pacifico', 420, MARIGOLD, None)],
    'pichhaura-pride': [('PICHHAURA', 'abril', 520, (250, 190, 30), (196, 30, 46)), ('pride', 'pacifico', 420, CREAM, None)],
    'sukoon-coordinates': [('29.59° N  79.66° E', 'bebas', 520, CREAM, None), ('coordinates of sukoon', 'pacifico', 280, MARIGOLD, None)],
    'just-2-km': [('BAS 2 KM AUR', 'bebas', 760, CREAM, (60, 40, 20)), ('— every pahadi, ever', 'kalam', 200, MARIGOLD, None)],
    'dhaba-noodles': [('NOODLES AT 3,000 M', 'bebas', 600, CREAM, (40, 44, 70)), ('hit different.', 'pacifico', 360, MARIGOLD, None)],
    'pahadi-gps': [('PAHADI GPS', 'bungee', 420, CREAM, None), ('“bas aage se left, phir seedha upar”', 'kalam', 180, MARIGOLD, None)],
    'rave-in-the-clouds': [('RAVE IN THE CLOUDS', 'bebas', 560, (200, 170, 255), (60, 20, 110)), ('KUMAIONYX · RAVE SERIES', 'bebas', 200, GOLD, None)],
    'thand-nahi-lagti': [('THAND NAHI LAGTI', 'bebas', 640, CREAM, (30, 60, 110)), ('−5°C · snowing · still in a t-shirt', 'kalam', 190, SKY, None)],
    'bandar-chashma': [('BANDAR LE GAYA', 'bebas', 600, CREAM, (70, 45, 20)), ('mera chashma.', 'pacifico', 330, MARIGOLD, (110, 50, 20))],
    'le-kauva-bado': [('ले कौवा बड़ो,', 'yatra', 480, CREAM, None), ('मकें दिजा सुनौक घड़ो', 'yatra', 440, MARIGOLD, GERU), ('GHUGHUTIYA · BEST DEAL OF THE YEAR', 'bebas', 190, GOLD, None)],
    'bukhari-season': [('BUKHARI SEASON', 'bebas', 680, MARIGOLD, GERU), ('भ्यार जाड़ छ, भितेर ऐजा', 'rozha', 300, CREAM, None)],
    'pahadi-perks': [('PAHADI PERKS', 'bungee', 420, CREAM, GERU), ('corporate could never.', 'pacifico', 300, MARIGOLD, None)],
    'saal-naya-pahad-wahi': [('SAAL NAYA.', 'abril', 460, CREAM, None), ('Pahad wahi.', 'pacifico', 420, MARIGOLD, GERU)],
    'myar-pahadi': [('म्यर पहाड़ी', 'rozha', 640, CREAM, (196, 30, 46)), ('HARD LAUNCH · AT 2,000 M', 'bebas', 230, GOLD, None)],
    'uttaraini-kautik': [('उत्तरैणी कौतिक', 'rozha', 600, CREAM, GERU), ('BAGESHWAR · SARYU–GOMTI SANGAM', 'bebas', 220, GOLD, None)],
    'hit-pahad': [('हिट पहाड़', 'rozha', 680, CREAM, GERU), ('BYE, PLAINS. NOT LOOKING BACK.', 'bebas', 230, MARIGOLD, None)],
    'bring-to-the-table': [('WHAT I BRING', 'bebas', 620, CREAM, None), ('to the table', 'pacifico', 380, MARIGOLD, GERU)],
    'baithki-holi': [('बैठकी होली', 'rozha', 640, CREAM, (196, 30, 46)), ('PAUSH KE ITWAAR SE PHAGUN TAK', 'bebas', 220, MARIGOLD, None)],
    'ghaam': [('THAND. GARMI.', 'bebas', 360, (150, 160, 185), None), ('घाम', 'rozha', 760, MARIGOLD, GERU), ('THE THIRD TEMPERATURE', 'bebas', 220, CREAM, None)],
    'arumora-japan': [('अल्मोड़ा, कुमाऊँ', 'rozha', 600, CREAM, GERU), ('NOT JAPAN. NO VISA. SAME SUKOON.', 'bebas', 220, MARIGOLD, None)],
    'myar-gaun': [("EVERYONE'S FROM A VILLAGE.", 'bebas', 300, CREAM, None), ('Mine has a view.', 'pacifico', 380, MARIGOLD, GERU), ('म्यर गौं', 'rozha', 300, GOLD, None)],
    'buransh-redder': [('ROSES ARE RED.', 'bebas', 360, (150, 160, 185), None), ('BURANSH IS REDDER.', 'bebas', 560, (240, 70, 90), (110, 20, 30))],
    'packing-list-2027': [('2027 PACKING LIST', 'bebas', 560, MARIGOLD, GERU), ('pahadi edition · stress not included', 'kalam', 200, CREAM, None)],
    'ghughutiya-tyar': [('घुघुतिया त्यार', 'rozha', 620, CREAM, GERU), ('KAUVA EATS FIRST. FAMILY RULES.', 'bebas', 240, MARIGOLD, None)],
    'pingli-basant': [('PINGLI', 'bebas', 760, (255, 206, 60), (150, 96, 10)), ('IS THE NEW BLACK', 'bebas', 360, CREAM, None), ('बसंत ऐगो', 'rozha', 260, GOLD, None)],
    'pahadi-before-trending': [('PAHADI', 'bungee', 560, (200, 170, 255), (60, 20, 110)), ('before it was trending', 'pacifico', 300, MARIGOLD, GERU)],
}


# Founder decision (5 Dec 2026): a small brand signature (ROAMWISE · roamwise.co.in) under the back art, like a
# streetwear label, not a logo slapped on. Free (same print area). Only on new designs (dated after SIGN_FROM) and the
# ones being redone in high-detail art (SIGN_REDO), so live products' print files are not churned.
SIGN_FROM = 20261206
SIGN_REDO = {'out-of-office', 'bhatt-ki-daal', 'buransh-season', 'jhoda-squad', 'golu-devta', 'nanda-devi', 'kale-kauva',
             'filmy-pahadi', 'hero-ki-entry', 'singori-lover', 'thand-nahi-lagti', 'bandar-chashma'}


def signed(i):
    short = i.split('slogan-', 1)[1]
    m = re.match(r'auto-(\d{8})-', i)
    return (short in SIGN_REDO and (AI / f'{short}.jpg').exists()) or bool(m and int(m.group(1)) >= SIGN_FROM)


def signature(img, colour=CREAM):
    """ROAMWISE wordmark + roamwise.co.in, ~0.35 in tall, centred under the art."""
    b = img.getbbox() or (0, 0, W, H)
    brand, url = F('bebas', 120), F('mukta', 62)
    out = Image.new('RGBA', (W, b[3] + 260), (0, 0, 0, 0))
    out.alpha_composite(img.crop((0, 0, W, min(H, b[3]))), (0, 0))
    lay = Image.new('RGBA', out.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    y = b[3] + 70
    d.line([(W // 2 - 420, y + 60), (W // 2 - 250, y + 60)], fill=colour + (200,), width=6)
    d.line([(W // 2 + 250, y + 60), (W // 2 + 420, y + 60)], fill=colour + (200,), width=6)
    d.text((W // 2, y), 'ROAMWISE', font=brand, fill=colour + (235,), anchor='mt')
    d.text((W // 2, y + 128), 'roamwise.co.in', font=url, fill=colour + (200,), anchor='mt')
    out.alpha_composite(lay)
    return out


def brand_lockup(img, colour=CREAM):
    """Campus and fest merch (founder, 1 Jan 2027): the RoamWise logo with ROAMWISE and roamwise.co.in, big enough to read on a mug."""
    img = img.crop(img.getbbox()); size, gap = 430, 70
    brand, url = F('bebas', 330), F('mukta', 176)
    tw = int(max(brand.getlength('ROAMWISE'), url.getlength('roamwise.co.in'))); w = size + gap + tw
    out = Image.new('RGBA', (max(img.width, w), img.height + 150 + size), (0, 0, 0, 0))
    out.alpha_composite(img, ((out.width - img.width) // 2, 0))
    logo = Image.open(ROOT / 'icons/icon-1024.png').convert('RGBA').resize((size, size), Image.LANCZOS)
    x, y = (out.width - w) // 2, img.height + 150
    out.alpha_composite(logo, (x, y))
    d = ImageDraw.Draw(out); tx = x + size + gap
    d.text((tx, y + 215), 'ROAMWISE', font=brand, fill=colour + (255,), anchor='ls')
    d.text((tx, y + 385), 'roamwise.co.in', font=url, fill=colour + (255,), anchor='ls')
    return out


def render(i):
    short = i.split('slogan-', 1)[1]
    img, _ = ai_hero(short, AI_LINES[short]) if (AI / f'{short}.jpg').exists() and short in AI_LINES else DESIGNS[i][0]()
    if signed(i):
        img = signature(img)
    b = img.getbbox()
    return img.crop(b) if b else img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only')
    ap.add_argument('--sheet', help='also write a contact sheet on a black ground (preview)')
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    done = []
    for i in DESIGNS:
        if a.only and i != a.only:
            continue
        im = render(i)
        im.save(OUT / f'{i}.png', optimize=True)
        done.append((i, im))
        print(i, im.size, flush=True)
    if a.sheet:
        cols, tw, th = 5, 600, 700
        rows = math.ceil(len(done) / cols)
        sheet = Image.new('RGB', (cols * tw, rows * th), (14, 14, 18))
        for k, (i, im) in enumerate(done):
            t = im.copy(); t.thumbnail((tw - 60, th - 60))
            sheet.paste(t, ((k % cols) * tw + (tw - t.width) // 2, (k // cols) * th + (th - t.height) // 2), t)
        sheet.save(a.sheet, quality=85)


if __name__ == '__main__':
    main()
