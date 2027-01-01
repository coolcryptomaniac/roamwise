#!/usr/bin/env python3
"""Campus drop (31 Dec 2026): student designs drawn from RoamWise's own curated art with our own type, the RoamWise logo,
name and roamwise.co.in in every print. Place names and student humour only: no college, fest or society name or logo
(those need written permission first). Usage: python tools/shop-engine/campus.py"""
from PIL import Image, ImageDraw, ImageFilter
import slogans as S

SRC = S.ROOT / 'shop/curated-src'
C, M, G = S.CREAM, S.MARIGOLD, S.GOLD
SHADE = (30, 20, 35)
# id: (art file, crop box or None, dark cut, [(text, font, size, colour)])
DESIGNS = {
    'proxy-laga-dena': ('slogans/ai/out-of-office.jpg', None, [('PROXY LAGA DENA.', 'bebas', 640, C), ('pahad bula rahe hain.', 'pacifico', 330, M)]),
    'attendance-low': ('slogans/ai/altitude-attitude.jpg', None, [('ATTENDANCE LOW.', 'bebas', 620, C), ('ALTITUDE HIGH.', 'bebas', 620, M)]),
    'kharagpur-platform': ('darjeeling-steam-train.jpg', (840, 0, 1920, 1080), [('KHARAGPUR', 'bebas', 660, C), ('1,072 m of platform.', 'pacifico', 270, M), ('Still missed the train.', 'pacifico', 270, M)]),
    'my-cgpa': ('slogans/ai/chai-chill-chotiyan.jpg', None, [('MY CGPA', 'bebas', 660, C), ('Chai. Ghoomna.', 'pacifico', 290, M), ('Pahad. Aaram.', 'pacifico', 290, M)]),
}


def hero(path, crop, art_h):
    art = Image.open(SRC / path).convert('RGB')
    if crop:
        art = art.crop(crop)
    art = art.resize((round(art.width * art_h / art.height), art_h), Image.LANCZOS)
    w, h = art.size
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((170, 150, w - 170, h - 300), radius=420, fill=255)
    m = m.filter(ImageFilter.GaussianBlur(130))
    lum = art.convert('L').point(lambda v: 255 if v > 30 else 0 if v < 18 else int((v - 18) * 255 / 12))
    art.putalpha(S.ImageChops.multiply(m, lum))
    img = S.canvas()
    img.alpha_composite(art.convert('RGBA'), ((S.W - w) // 2, 0))
    return img, h


def draw(key):
    path, crop, lines = DESIGNS[key]
    img, h = hero(path, crop, 2350 if len(lines) == 2 else 1980)
    y = h - 230
    for t, f, size, col in lines:
        font = S.fit_font(f, t, 2800, size)
        y = S.text(img, t, font, y, col, shadow=(0, 14, SHADE)) + 45
    img = S.brand_lockup(img)
    return img.crop(img.getbbox())


if __name__ == '__main__':
    for k in DESIGNS:
        im = draw(k)
        im.save(S.OUT / f'auto-20261231-campus-{k}.png', optimize=True)
        print(k, im.size)
