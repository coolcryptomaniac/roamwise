"""Embroidered beanie wordmarks (5 Dec 2026).

Qikink's cuffed beanie (UB08, 100% acrylic, off-white / white in the SKU sheet; curated.py restitches these in dark thread) is embroidery only, so photo art cannot go on it.
These are bold one- or two-colour wordmarks that stitch cleanly on the 5 x 2 in cuff panel: 1500 x 600 px at
300 dpi, transparent, thick strokes, no thin lines or gradients. Output: shop/curated-src/beanies/<id>.png;
designs.json lists each with products ["beanie"].

    python3 tools/shop-engine/beanies.py
"""
import pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[2]
FONTS = pathlib.Path(__file__).resolve().parent / 'fonts'
OUT = ROOT / 'shop/curated-src/beanies'
W, H = 1500, 600
CREAM, MARIGOLD = (246, 234, 212, 255), (245, 166, 35, 255)


def F(name, size):
    files = {'bebas': 'BebasNeue-Regular.ttf', 'mukta': 'Mukta-ExtraBold.ttf', 'bungee': 'Bungee-Regular.ttf'}
    return ImageFont.truetype(str(FONTS / files[name]), size, layout_engine=ImageFont.Layout.RAQM)


def fit(name, s, width, height, lang=None):
    size = 600
    while size > 40:
        b = F(name, size).getbbox(s, language=lang)
        if b[2] - b[0] <= width and b[3] - b[1] <= height:
            return F(name, size)
        size = int(size * 0.95)
    return F(name, size)


def lines(rows):
    """rows: [(text, font, colour, share of height, lang)] stacked and centred."""
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    gap, y = 24, 0
    fonts = [fit(f, t, W - 60, int((H - gap * (len(rows) - 1)) * sh), lang) for t, f, _, sh, lang in rows]
    boxes = [fn.getbbox(t, language=lang) for fn, (t, _, _, _, lang) in zip(fonts, rows)]
    total = sum(b[3] - b[1] for b in boxes) + gap * (len(rows) - 1)
    y = (H - total) // 2
    for fn, b, (t, _, c, _, lang) in zip(fonts, boxes, rows):
        d.text((W // 2, y - b[1]), t, font=fn, fill=c, anchor='ma', language=lang)
        y += b[3] - b[1] + gap
    return img


DESIGNS = {
    'auto-20261206-beanie-pahadi': ([('PAHADI', 'bebas', CREAM, 1.0, None)], 'Pahadi', 'One word, stitched on the cuff. Warm head, warmer roots.'),
    'auto-20261206-beanie-thand-nahi-lagti': ([('THAND', 'bebas', CREAM, 0.55, None), ('NAHI LAGTI', 'bebas', MARIGOLD, 0.45, None)],
                                              'Thand Nahi Lagti', 'Says the pahadi. Wearing a beanie. Just in case.'),
    'auto-20261206-beanie-kumaon': ([('KUMAON', 'bebas', CREAM, 0.72, None), ('ALMORA · NAINITAL · MUNSIYARI', 'bebas', MARIGOLD, 0.28, None)],
                                    'Kumaon', 'For everyone who leaves a bit of their heart in the hills.'),
    'auto-20261206-beanie-pahadi-hindi': ([('पहाड़ी', 'mukta', CREAM, 1.0, 'hi')], 'पहाड़ी', 'Pahadi, in Devanagari. One word says it all.'),
    'auto-20261206-beanie-roamwise': ([('ROAMWISE', 'bebas', CREAM, 0.7, None), ('TRAVEL · HILLS · MUSIC', 'bebas', MARIGOLD, 0.3, None)],
                                      'RoamWise', 'Our own label, for the road and the ridge.'),
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for i, (rows, _, _) in DESIGNS.items():
        im = lines(rows)
        im.save(OUT / f'{i}.png', optimize=True)
        print(i, im.getbbox())


if __name__ == '__main__':
    main()
