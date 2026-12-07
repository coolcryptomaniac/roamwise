"""Pocket-print emblems for bottomwear (7 Dec 2026).

Qikink prints joggers, sweatpants and shorts on the pocket only, so a full tee design cannot go on them. These are
small, bold emblems made to read at 3.5 in: thick shapes, two or three flat colours, no fine detail or gradients.
1200 x 1200 px (4 in at 300 dpi), transparent. Output: shop/curated-src/pockets/<id>.png; designs.json lists each
with products ["joggers", "sweatpants", "terry-shorts"]. All words and marks are our own.

    python3 tools/shop-engine/pockets.py
"""
import math
import pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[2]
FONTS = pathlib.Path(__file__).resolve().parent / 'fonts'
OUT = ROOT / 'shop/curated-src/pockets'
S = 1200
CREAM, MARIGOLD, GERU, PINE, SKY = (246, 234, 212, 255), (245, 166, 35, 255), (196, 68, 44, 255), (46, 125, 90, 255), (120, 190, 220, 255)
FILES = {'bebas': 'BebasNeue-Regular.ttf', 'mukta': 'Mukta-ExtraBold.ttf', 'bungee': 'Bungee-Regular.ttf'}


def F(name, size):
    return ImageFont.truetype(str(FONTS / FILES[name]), size, layout_engine=ImageFont.Layout.RAQM)


def fit(name, s, width, height, lang=None):
    size = 700
    while size > 30:
        b = F(name, size).getbbox(s, language=lang)
        if b[2] - b[0] <= width and b[3] - b[1] <= height:
            break
        size = int(size * 0.95)
    return F(name, size)


def text(d, s, name, colour, cx, cy, width, height, lang=None):
    fn = fit(name, s, width, height, lang)
    b = fn.getbbox(s, language=lang)
    d.text((cx - (b[0] + b[2]) / 2, cy - (b[1] + b[3]) / 2), s, font=fn, fill=colour, language=lang)


def canvas():
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def peaks(d, cx, base, w, h, colour, snow=CREAM):
    """Three overlapping peaks with snow caps."""
    for dx, k in ((-0.30, 0.72), (0.30, 0.80), (0.0, 1.0)):
        px, ph, pw = cx + dx * w, h * k, w * 0.42 * k
        d.polygon([(px - pw, base), (px, base - ph), (px + pw, base)], fill=colour)
        c = 0.30
        d.polygon([(px - pw * c, base - ph * (1 - c)), (px, base - ph), (px + pw * c, base - ph * (1 - c)),
                   (px + pw * c * 0.35, base - ph * (1 - c) + 26), (px, base - ph * (1 - c) - 6), (px - pw * c * 0.35, base - ph * (1 - c) + 26)], fill=snow)


def ring(d, colour, width=34, inset=40):
    d.ellipse([inset, inset, S - inset, S - inset], outline=colour, width=width)


def roundel(word, name, sub, lang=None, accent=MARIGOLD):
    img, d = canvas()
    ring(d, CREAM)
    d.ellipse([430, 150, 770, 490], fill=accent)                # sun behind the range
    peaks(d, 600, 640, 560, 380, PINE)
    d.rectangle([180, 640, 1020, 664], fill=CREAM)
    text(d, word, name, CREAM, 600, 790, 760, 190, lang)
    text(d, sub, 'bebas', accent, 600, 960, 520, 80)
    return img


def cup(word, sub):
    """A steel chai glass with steam: 'chai break' on the trail."""
    img, d = canvas()
    ring(d, MARIGOLD)
    d.polygon([(420, 380), (780, 380), (730, 700), (470, 700)], fill=CREAM)
    d.polygon([(446, 470), (754, 470), (722, 676), (478, 676)], fill=GERU)
    for x in (500, 600, 700):
        d.line([(x, 340), (x - 34, 280), (x + 34, 220), (x, 160)], fill=CREAM, width=30, joint='curve')
    text(d, word, 'bebas', CREAM, 600, 815, 760, 150)
    text(d, sub, 'bebas', MARIGOLD, 600, 965, 520, 80)
    return img


def stack(rows, border=CREAM):
    """Stacked words in a rounded patch."""
    img, d = canvas()
    d.rounded_rectangle([40, 140, S - 40, S - 140], radius=120, outline=border, width=34)
    n, top, h = len(rows), 230, 740
    for i, (t, name, c, share, lang) in enumerate(rows):
        hh = h * share
        text(d, t, name, c, 600, top + hh / 2, 940, hh - 50, lang)
        top += hh
    return img


def compass(word):
    img, d = canvas()
    ring(d, CREAM)
    d.polygon([(600, 170), (690, 500), (600, 450), (510, 500)], fill=GERU)
    d.polygon([(600, 760), (690, 500), (600, 550), (510, 500)], fill=CREAM)
    for a in (0, 180, 225, 270, 315):                             # tick marks round the upper dial (the words sit below)
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        d.line([(600 + 470 * ca, 600 + 470 * sa), (600 + 525 * ca, 600 + 525 * sa)], fill=CREAM, width=26)
    text(d, word, 'bebas', MARIGOLD, 600, 930, 640, 150)
    return img


DESIGNS = {
    'auto-20261208-pocket-pahadi': (lambda: roundel('PAHADI', 'bebas', 'BY BIRTH · BY HEART'), 'Pahadi Roundel',
                                    'Sun, three peaks and one word. A small badge for the pocket, a large claim.'),
    'auto-20261208-pocket-pahadi-hindi': (lambda: roundel('पहाड़ी', 'mukta', 'KUMAON', 'hi', GERU), 'पहाड़ी Roundel',
                                          'Pahadi in Devanagari under the range, sized for a pocket.'),
    'auto-20261208-pocket-chai-break': (lambda: cup('CHAI BREAK', 'EVERY 2 KM'), 'Chai Break',
                                        'A steel glass, three lines of steam and the only schedule that matters on a hill road.'),
    'auto-20261208-pocket-thand-nahi-lagti': (lambda: stack([('THAND', 'bebas', CREAM, 0.5, None), ('NAHI LAGTI', 'bebas', MARIGOLD, 0.5, None)]), 'Thand Nahi Lagti',
                                              'Says the pahadi, in joggers, in December.'),
    'auto-20261208-pocket-bas-2-km': (lambda: stack([('BAS', 'bebas', MARIGOLD, 0.3, None), ('2 KM', 'bungee', CREAM, 0.4, None), ('AUR', 'bebas', MARIGOLD, 0.3, None)], MARIGOLD), 'Bas 2 Km Aur',
                                      'What every pahadi says about every distance. Walk-tested.'),
    'auto-20261208-pocket-out-of-office': (lambda: stack([('OUT OF', 'bebas', CREAM, 0.34, None), ('OFFICE', 'bebas', GERU, 0.42, None), ('IN THE HILLS', 'bebas', MARIGOLD, 0.24, None)]), 'Out Of Office',
                                           'Auto-reply, worn on the pocket. Back when the network is.'),
    'auto-20261208-pocket-north': (lambda: compass('NORTH IS HOME'), 'North Is Home',
                                   'A compass needle that only points one way: up, to the hills.'),
    'auto-20261208-pocket-roamwise': (lambda: roundel('ROAMWISE', 'bebas', 'TRAVEL · HILLS · MUSIC', None, SKY), 'RoamWise Roundel',
                                      'Our own label on the pocket, for the road and the ridge.'),
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for i, (make, _, _) in DESIGNS.items():
        im = make()
        im.save(OUT / f'{i}.png', optimize=True)
        print(i, im.getbbox())


if __name__ == '__main__':
    main()
