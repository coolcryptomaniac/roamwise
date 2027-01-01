#!/usr/bin/env python3
"""Fest drop (1 Jan 2027): what college-fest nights are really about (star nights, the DJ floor, food stalls, no sleep, friends), drawn in
code with our own type and motifs, plus the RoamWise logo, name and site address. No college, fest, society, artist or brand name (written permission first).
Usage: python tools/shop-engine/fest.py"""
import math, random
from PIL import Image, ImageDraw, ImageFilter
import slogans as S

W, C, M, G, T, V, R = S.W, S.CREAM, S.MARIGOLD, S.GOLD, S.TEAL, S.VIOLET, S.RED
PINK, INK = (255, 84, 150), (24, 18, 34)


def sleep_cancelled():
    img = S.canvas(); d = ImageDraw.Draw(img)
    d.ellipse((1180, 60, 1820, 700), fill=G); d.ellipse((1370, 0, 1960, 590), fill=(0, 0, 0, 0))
    for x, y, s in ((1640, 270, 260), (1870, 90, 190)):
        d.text((x, y), 'Z', font=S.F('bungee', s), fill=C)
    d.line((1040, 700, 2160, 60), fill=R, width=58)
    y = S.gradient_text(img, 'SLEEP IS', S.fit_font('bebas', 'SLEEP IS', 2600, 720), 790, [M, PINK, V])
    y = S.gradient_text(img, 'CANCELLED', S.fit_font('bebas', 'CANCELLED', 2700, 900), y + 50, [M, PINK, V]) + 110
    f = S.F('bebas', 205)
    for a, b in (('NIGHT 1', 'FRONT ROW'), ('NIGHT 2', 'BASS DROP'), ('NIGHT 3', 'LOST MY VOICE'), ('NIGHT 4', 'ONE LAST CHAI')):
        d.text((330, y), a, font=f, fill=M, anchor='lt'); d.text((2670, y), b, font=f, fill=C, anchor='rt')
        l, r = 330 + d.textlength(a, font=f) + 60, 2670 - d.textlength(b, font=f) - 60
        for x in range(int(l), int(r), 52): d.ellipse((x, y + 118, x + 16, y + 134), fill=(150, 140, 150))
        y += 262
    S.text(img, 'four nights only', S.F('pacifico', 210), y + 20, G)
    return img


def bass_ridge():
    img = S.canvas(); n, gap = 41, 66; x0 = (W - n * gap) // 2; base = 1750
    pk = [(0, .10), (.12, .42), (.2, .30), (.34, .74), (.42, .58), (.5, 1), (.57, .80), (.65, .92), (.77, .46), (.87, .56), (1, .10)]
    m, refl = Image.new('L', img.size, 0), Image.new('L', img.size, 0); a, b = ImageDraw.Draw(m), ImageDraw.Draw(refl); caps = []
    for i in range(n):
        t = i / (n - 1); k = next(j for j in range(len(pk) - 1) if t <= pk[j + 1][0]); (p, u), (q, w) = pk[k], pk[k + 1]
        h = int((u + (w - u) * (t - p) / (q - p)) * 1500 * (1 if i % 2 else .93)); x = x0 + i * gap
        for yy in range(0, h, 62): a.rounded_rectangle((x, base - yy - 46, x + 46, base - yy), 10, fill=255)
        for j, yy in enumerate(range(0, int(h * .34), 62)): b.rounded_rectangle((x, base + 50 + yy, x + 46, base + 96 + yy), 10, fill=max(0, 120 - j * 13))
        if h > 1000: caps.append((x, base - (h - 1) // 62 * 62 - 46))
    grad = S.gradient(img.size, [T, S.SKY, V, PINK, M]); 
    for mask in (refl, m): g = grad.copy(); g.putalpha(mask); img.alpha_composite(g)
    d = ImageDraw.Draw(img)
    for x, y in caps: d.rounded_rectangle((x, y, x + 46, y + 46), 10, fill=S.WHITE); d.rounded_rectangle((x, y + 62, x + 46, y + 108), 10, fill=S.WHITE)
    y = S.text(img, 'FEEL THE BASS', S.fit_font('bebas', 'FEEL THE BASS', 2700, 760), 2420, C)
    S.text(img, 'peak after peak.', S.F('pacifico', 300), y + 40, PINK)
    return img


def front_row():
    img = S.canvas(); box = (250, 60, 2750, 1700); light = Image.new('RGBA', img.size, (0, 0, 0, 0))
    for i, (sx, ex, col) in enumerate(((700, 200, T), (1000, 1050, V), (1300, 500, PINK), (1700, 2500, M), (2000, 1950, V), (2300, 2800, T), (1500, 1500, C))):
        lay = Image.new('RGBA', img.size, (0, 0, 0, 0)); ImageDraw.Draw(lay).polygon([(sx - 22, 150), (sx + 22, 150), (ex + 330, 2150), (ex - 330, 2150)], fill=col + (150,))
        light.alpha_composite(lay.filter(ImageFilter.GaussianBlur(10)))
    haze = S.gradient(img.size, [T, V, PINK, M]); f = Image.new('L', (1, S.H), 0)   # stage glow behind the crowd
    for yy in range(S.H): f.putpixel((0, yy), max(0, min(235, int((yy - 1050) * .55))))
    haze.putalpha(f.resize(img.size)); light.alpha_composite(haze)
    d = ImageDraw.Draw(light)
    for x in (700, 1000, 1300, 1500, 1700, 2000, 2300): d.ellipse((x - 62, 90, x + 62, 214), fill=S.WHITE)
    d.rounded_rectangle((480, 60, 2520, 100), 18, fill=(150, 150, 165))
    S.mountains(light, 1010, 520, width=2300, fill=(46, 32, 84), snow=C)
    crowd = Image.new('L', img.size, 255); k = ImageDraw.Draw(crowd); rnd = random.Random(8)   # the crowd is cut out: the tee itself is the silhouette
    for row, (yy, s) in enumerate(((1500, 78), (1590, 100))):
        for x in range(200 + row * 40, 2850, int(s * 1.9)):
            x += rnd.randint(-16, 16); y = yy + rnd.randint(-34, 34); k.ellipse((x - s * .52, y - s * .62, x + s * .52, y + s * .62), fill=0); k.rounded_rectangle((x - s * .95, y + s * .7, x + s * .95, 2400), int(s * .6), fill=0)
            arms = rnd.choice(((-1,), (1,), (-1, 1), (-1, 1), ()))
            for side in arms:
                e = (x + side * s * 1.15, y - s * .5); h = (x + side * s * rnd.uniform(.6, 1.3), y - s * rnd.uniform(1.9, 2.6))
                k.line([(x + side * s * .8, y + s), e, h], fill=0, width=int(s * .32), joint='curve'); k.ellipse((h[0] - s * .23, h[1] - s * .26, h[0] + s * .23, h[1] + s * .26), fill=0)
                if rnd.random() < .3: k.line([h, (h[0] + s * .28, h[1] - s * .55)], fill=0, width=int(s * .16)); k.line([h, (h[0] - s * .28, h[1] - s * .55)], fill=0, width=int(s * .16))
    k.rectangle((0, 1655, W, S.H), fill=0)
    frame = Image.new('L', img.size, 0); ImageDraw.Draw(frame).rounded_rectangle(box, 130, fill=255)
    light.putalpha(S.ImageChops.multiply(S.ImageChops.multiply(light.getchannel('A'), crowd), frame)); img.alpha_composite(light)
    y = S.gradient_text(img, 'FRONT ROW', S.fit_font('bebas', 'FRONT ROW', 2600, 900), 1790, [T, C, PINK])
    S.text(img, 'or nothing.', S.F('pacifico', 330), y + 20, M)
    return img


def momos():
    img = S.canvas(); d = ImageDraw.Draw(img)
    y = S.text(img, 'CAME FOR', S.fit_font('bebas', 'CAME FOR', 2300, 560), 40, C)
    y = S.text(img, 'THE MUSIC.', S.fit_font('bebas', 'THE MUSIC.', 2500, 620), y + 30, C); top = y + 420
    for x in (950, 1500, 2050):
        pts = [(x + math.sin(t / 9) * 46, top - t * 3.4) for t in range(0, 90)]
        d.line(pts, fill=(205, 200, 210), width=30, joint='curve')
    d.ellipse((330, top + 330, 2670, top + 900), fill=(120, 126, 142)); d.ellipse((400, top + 320, 2600, top + 830), fill=(196, 202, 214)); d.ellipse((520, top + 360, 2480, top + 770), fill=(158, 165, 180))

    def momo(cx, cy, s):
        d.ellipse((cx - s, cy - s * .55, cx + s, cy + s * .62), fill=(176, 150, 116)); d.ellipse((cx - s, cy - s * .66, cx + s, cy + s * .52), fill=(250, 238, 214))
        d.polygon([(cx - s * .8, cy - s * .3), (cx, cy - s * .98), (cx + s * .8, cy - s * .3)], fill=(250, 238, 214))
        for i in range(-4, 5): d.line([(cx + i * s * .035, cy - s * .84), (cx + i * s * .13, cy - s * .42), (cx + i * s * .2, cy + s * .02)], fill=(206, 180, 142), width=max(7, int(s * .045)), joint='curve')
        d.ellipse((cx - s * .17, cy - s * 1.03, cx + s * .17, cy - s * .78), fill=(236, 216, 180))
    for a in ((1180, top + 330, 250), (1640, top + 330, 250), (850, top + 500, 270), (1410, top + 540, 285)): momo(*a)
    d.ellipse((1800, top + 380, 2360, top + 700), fill=(236, 240, 246)); d.ellipse((1845, top + 405, 2315, top + 640), fill=(200, 38, 34)); d.ellipse((1930, top + 440, 2130, top + 500), fill=(236, 92, 60))
    rnd = random.Random(2)
    for _ in range(26): x, yy = rnd.randint(1920, 2240), rnd.randint(top + 455, top + 600); d.ellipse((x, yy, x + 14, yy + 10), fill=(255, 214, 120))
    S.text(img, 'Stayed for the momos.', S.fit_font('pacifico', 'Stayed for the momos.', 2750, 400), top + 960, M)
    return img


def squad_pass():
    img = S.canvas(); t = Image.new('RGBA', img.size, (0, 0, 0, 0)); g = S.gradient((2640, 1800), [M, (255, 120, 90), PINK, V]); m = Image.new('L', g.size, 0); k = ImageDraw.Draw(m)
    k.rounded_rectangle((0, 0, 2639, 1799), 110, fill=255)
    for x in (0, 2640): k.ellipse((x - 150, 1110, x + 150, 1410), fill=0)
    for x in range(210, 2440, 92): k.rounded_rectangle((x, 1249, x + 50, 1271), 8, fill=0)
    f1, f2 = S.fit_font('bebas', 'ADMIT ALL', 2300, 900), S.F('bebas', 190)
    k.text((1320, 110), 'SQUAD PASS', font=S.F('bebas', 230), fill=0, anchor='mt'); k.line((250, 390, 2390, 390), fill=0, width=16)
    k.text((1320, 470), 'ADMIT ALL', font=f1, fill=0, anchor='mt')
    for i, (a, b) in enumerate((('ROW', 'FRONT'), ('SEAT', 'STANDING'), ('EXIT', '4 AM'))):
        x = 480 + i * 840; k.text((x, 1420), a, font=S.F('bebas', 120), fill=0, anchor='mt'); k.text((x, 1540), b, font=f2, fill=0, anchor='mt')
    g.putalpha(m); t.alpha_composite(g, (180, 60)); img.alpha_composite(t)   # letters are cut out of the ticket, so the tee shows through
    y = S.text(img, 'split the bill later.', S.fit_font('pacifico', 'split the bill later.', 2500, 420), 1960, C)
    return img


def after_the_fest():
    img = S.canvas(); d = ImageDraw.Draw(img)
    y = S.text(img, 'STATUS:', S.F('bebas', 330), 30, M) + 40
    y = S.text(img, 'POST-FEST', S.fit_font('bebas', 'POST-FEST', 2650, 900), y, C) + 130
    f = S.F('bebas', 250)
    for name, full, note, col in (('VOICE', 0, 'GONE', R), ('SLEEP', 1, 'LOW', R), ('MONEY', 1, 'LOL', M), ('MEMORIES', 10, 'FULL', T)):
        d.text((250, y), name, font=f, fill=C, anchor='lt'); d.text((2750, y), note, font=f, fill=col, anchor='rt')
        for i in range(10):
            x = 1180 + i * 108; d.rounded_rectangle((x, y + 14, x + 82, y + 176), 16, fill=col if i < full else (66, 62, 78))
        y += 330
    S.text(img, 'worth it.', S.F('pacifico', 430), y + 10, M)
    return img


def spaced(d, s, font, y, fill, gap):
    w = sum(d.textlength(c, font=font) for c in s) + gap * (len(s) - 1); x = (W - w) / 2
    base = y + d.textbbox((0, 0), 'H', font=font, anchor='lt')[3]
    for c in s: d.text((x, base), c, font=font, fill=fill, anchor='ls'); x += d.textlength(c, font=font) + gap


def poster(path, crop, top, title, stops, tag, credits, tint=None, strike=None):
    """A film poster for the back of a tee: our own artwork melting into the cloth, a title, one joke, a credit line."""
    art = Image.open(S.ROOT / 'shop/curated-src' / path).convert('RGB').crop(crop); h = 2280 if len(title) == 1 else 1840; art = art.resize((round(art.width * h / art.height), h), Image.LANCZOS)
    if tint:   # day art graded to night
        g = S.gradient(art.size, tint, vertical=True).convert('RGB'); art = Image.blend(S.ImageChops.multiply(art, g), art, .22)
    m = Image.new('L', art.size, 0); ImageDraw.Draw(m).rounded_rectangle((150, 130, art.width - 150, h - 330), 260, fill=255); m = m.filter(ImageFilter.GaussianBlur(105))
    lum = art.convert('L').point(lambda v: 255 if v > 26 else 0 if v < 12 else (v - 12) * 255 // 14); art.putalpha(S.ImageChops.multiply(m, lum))
    img = S.canvas(); img.alpha_composite(art, ((W - art.width) // 2, 0)) if art.width <= W else img.alpha_composite(art.crop(((art.width - W) // 2, 0, (art.width + W) // 2, h)))
    d = ImageDraw.Draw(img); spaced(d, top, S.F('bebas', 130), h - 330, C, 34); y = h - 150
    for t in title: y = S.gradient_text(img, t, S.fit_font('bebas', t, 2700, 720), y, stops) + 34
    y = S.text(img, tag, S.fit_font('pacifico', tag, 2650, 250), y + 6, C) + 50
    spaced(d, credits, S.fit_font('bebas', credits, 2100, 96), y, (190, 180, 190), 12)
    return img


def nobody_slept(): return poster('blood-moon-beats.jpg', (120, 0, 1310, 941), 'A TRUE STORY', ['NOBODY SLEPT'], [M, PINK, R], 'The alarm rang. Nobody was in the room.', 'STARRING THE ENTIRE WING · MUSIC TOO LOUD · RUNTIME 4 NIGHTS')
def late_again(): return poster('rooftop-run.jpg', (440, 0, 1630, 941), 'THE SHOW STARTS AT 8', ['LATE AGAIN'], [C, M, R], 'Two minutes away since 7:15.', 'STUNTS BY THE GUY WITH THE PASSES · NO CHAPPALS WERE SAVED')
def last_train(): return poster('darjeeling-steam-train.jpg', (560, 0, 1920, 1080), 'STATUS: WL 47 · HOPE: CONFIRMED', ['LAST TRAIN TO', 'KHARAGPUR'], [T, C, M], 'Adjust kar lo, bhaiya.', 'FOUR FRIENDS · TWO SEATS · ONE CHARGER', tint=[(60, 60, 150), (150, 90, 170), (255, 150, 90)])
def never_ends(): return poster('milky-way-camp.jpg', (260, 0, 1626, 1080), 'YEARS LATER, SAME PEOPLE', ['SOME NIGHTS', 'NEVER END'], [S.SKY, C, M], 'The fest did. The group chat didn\'t.', 'FILMED ON ONE CRACKED PHONE · SEQUEL: THE REUNION')


DESIGNS = {'nobody-slept': nobody_slept, 'late-again': late_again, 'last-train': last_train, 'never-ends': never_ends, 'sleep-cancelled': sleep_cancelled, 'bass-ridge': bass_ridge, 'front-row': front_row, 'came-for-music': momos, 'squad-pass': squad_pass, 'post-fest-status': after_the_fest}

if __name__ == '__main__':
    for k, fn in DESIGNS.items():
        im = S.brand_lockup(fn()); im = im.crop(im.getbbox()); im.save(S.OUT / f'auto-20270101-campus-{k}.png', optimize=True); print(k, im.size)
