#!/usr/bin/env python3
"""Viral formats for the shop (4 Dec 2026), built from our model photos and Mohit's own music (free tools only).

  reel-couple.mp4          couple matching set: the camera pans from his back to hers, then the reveal
  reel-pahadi-vs-plains.mp4  meme format: "Plains wale" vs "Pahadi" in four quick beats
  carousel-which-one-*.jpg Instagram carousel: "Which one are you?" (cover + 6 designs + call to action)
  banner-ghughutiya.webp, ad-ghughutiya.webp, reel-ghughutiya.mp4   the Ghughutiya / Uttarayani festival drop
    (15 Jan 2027: the sun enters Makar at 21:17 IST on 14 Jan, after sunset, so the festival is the 15th;
     the drop stays up to 17 Jan for the across-the-Saryu day and late shoppers)
  carousel-saal-ka-hisaab-*.jpg, reel-saal-ka-hisaab.mp4   (7 Dec 2026) year-end recap, built from the slogan art alone

Needs curated.py builds of the designs below (shop/curated/<id>/lifestyle-*.jpg); outputs go to shop/ads/.
  carousel-pahadi-matrix-*.jpg, reel-pahadi-matrix.mp4   (14 Dec 2026) "tag yourself" 2x2 grid, built from the slogan art alone

usage: python3 tools/shop-engine/viral.py            (carousel + pahadi vs plains)
       python3 tools/shop-engine/viral.py hisaab     (Saal Ka Hisaab only; needs no curated build)
       python3 tools/shop-engine/viral.py matrix     (The Pahadi Matrix only; needs no curated build)
       python3 tools/shop-engine/viral.py japan      (Kumaon, Japan? only; needs no curated build)
       python3 tools/shop-engine/viral.py leaving    (Leaving in 2026 / Taking to 2027 only; needs no curated build)
  carousel-kumaon-japan-*.jpg, reel-kumaon-japan.mp4   (21 Dec 2026) Japan-name-swap joke over our cinematic art, then the Kumaon reveal
  carousel-leaving-2026-*.jpg, reel-leaving-2026.mp4   (28 Dec 2026) "Things we're leaving in 2026" listicle, pahadi edition"""
import math, os, pathlib, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFilter
import ads  # same folder: fonts, colours, card(), cover(), pill(), txt(), render_reel()
from ads import F, NIGHT, GOLD, CREAM, RED, MARIGOLD, ROOT, CUR, cover, pill, txt, card, render_reel, shade, image_ad

OUT = ROOT / 'shop/ads'
S = 'auto-20261203-slogan-'
AUDIO = ROOT / 'assets/audio'


def L(i, k):
    return Image.open(CUR / (S + i) / f'lifestyle-{k}.jpg')


def enc(frames_dir, n, fps, out):
    tmp = str(out) + '.tmp.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(fps), '-i', f'{frames_dir}/f%04d.jpg', '-frames:v', str(n),
                    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', tmp], check=True)
    os.replace(tmp, out)


def with_music(silent, music, start, total, out):
    tmp = str(out) + '.tmp.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(silent), '-ss', str(start), '-t', str(total), '-i', str(music), '-map', '0:v', '-map', '1:a',
                    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-af', f'afade=t=in:d=0.4,afade=t=out:st={total - 1.2}:d=1.2', '-shortest',
                    '-movflags', '+faststart', tmp], check=True)
    os.replace(tmp, out)


# ---------------------------------------------------------------- 1. couple pan reel

def couple_reel():
    """His back -> her back in one slow pan (the 'matching set' reveal), then the two-up and the call to action."""
    fps, W, H = 30, 1080, 1920
    tmp = pathlib.Path(tempfile.mkdtemp())
    parts = []
    for k, design in enumerate(('kumaon-is-heaven', 'my-hair-is-sweet')):
        src = L(design, 'cb' if k == 0 else 'bd').convert('RGB')
        s = H / src.height
        big = src.resize((round(src.width * s), H), Image.LANCZOS)
        x0, x1 = int(big.width * 0.22), int(big.width * 0.62) - W
        x0, x1 = max(0, min(x0, big.width - W)), max(0, min(x1, big.width - W))
        n = int(4.2 * fps)
        fd = tmp / f'pan{k}'; fd.mkdir()
        for f in range(n):
            t = f / (n - 1); t = t * t * (3 - 2 * t)  # ease in-out
            x = int(x0 + (x1 - x0) * t)
            fr = big.crop((x, 0, x + W, H))
            d = ImageDraw.Draw(fr)
            if f < n * 0.45:
                pill(d, W // 2, 160, 'HIM', F('bebas', 70))
            else:
                pill(d, W // 2, 160, 'HER', F('bebas', 70), MARIGOLD)
            fr.save(fd / f'f{f:04d}.jpg', quality=90)
        part = tmp / f'p{k}.mp4'; enc(fd, n, fps, part); parts.append(part)
    # the reveal scenes reuse the reel card style (same size and encoder settings)
    scenes = [card(L('kumaon-is-heaven', 'cb'), [('Matching sets', 'abril', 120, CREAM), ('for two.', 'pacifico', 120, MARIGOLD)], kicker='COUPLE GOALS', cy=0.3),
              card(L('guldaar-mode', 'bd'), [('Tag the one', 'abril', 120, CREAM), ('you\'d match with', 'pacifico', 104, MARIGOLD), ('roamwise.co.in/shop', 'bebas', 96, GOLD)], kicker='COUPLE GOALS', cy=0.3, code=True)]
    reel_tail = tmp / 'tail.mp4'
    render_reel(scenes, AUDIO / 'ambient-theme-30s.mp3', 0, reel_tail, dur=2.6)  # makes a scored file; we only need its video
    vid = tmp / 'tailv.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(reel_tail), '-an', '-c:v', 'copy', str(vid)], check=True)
    parts.append(vid)
    lst = tmp / 'l.txt'; lst.write_text(''.join(f"file '{p}'\n" for p in parts))
    silent = tmp / 's.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(lst), '-c', 'copy', str(silent)], check=True)
    total = 4.2 * 2 + 2.6 * 2
    with_music(silent, AUDIO / 'ambient-theme-30s.mp3', 0, total, OUT / 'reel-couple.mp4')
    scenes[0].convert('RGB').resize((W, H)).save(OUT / 'reel-couple-cover.jpg', quality=82)


# ---------------------------------------------------------------- 2. pahadi vs plains

def vs_card(plains, pahadi, photo, k):
    """Top: the plains line on flat grey (the meme setup). Bottom: the pahadi answer on our model photo."""
    W, H = int(1080 * 1.12), int(1920 * 1.12)
    img = Image.new('RGB', (W, H), (40, 42, 50))
    d = ImageDraw.Draw(img)
    pill(d, W // 2, 150, 'PLAINS WALE', F('bebas', 70), (120, 124, 136), CREAM)
    y = 360
    for line in plains:
        txt(d, (W // 2, y), line, F('abril', 86), (205, 208, 216)); y += 104
    bottom = shade(cover(photo, W, int(H * 0.42), 0.35), top=0.5, bottom=0.6, start=0.8)
    img.paste(bottom, (0, int(H * 0.44)))
    ImageDraw.Draw(img).rectangle((0, int(H * 0.86), W, H), fill=NIGHT)
    d = ImageDraw.Draw(img)
    pill(d, W // 2, int(H * 0.44) + 40, 'PAHADI', F('bebas', 70))
    y = int(H * 0.86) + 110
    for line in pahadi:
        txt(d, (W // 2, y), line, F('pacifico', 92), MARIGOLD); y += 110
    d.text((W - 60, H - 60), f'{k}/4', font=F('bebas', 50), fill=CREAM, anchor='rs')
    return img


def pahadi_vs_plains():
    beats = [
        (['Hill trip packing:', '6 jackets, 0 chill'], ['One hoodie.', 'Full sukoon.'], L('guldaar-mode', 'hr')),
        (['Wi-Fi down for', '5 minutes: panic'], ['1 bar network.', 'Still smiling.'], L('pahadi-wifi', 'ms')),
        (['Diet plan:', 'quinoa salad'], ['Bhatt ki daal', '> your diet plan'], L('chai-chill-chotiyan', 'fs')),
        (['Weekend:', 'mall, traffic, repeat'], ['Weekend:', 'chai with a view.'], L('out-of-office', 'cb')),
    ]
    scenes = [card(None, [('Plains wale', 'abril', 130, CREAM), ('vs', 'pacifico', 120, MARIGOLD), ('Pahadi', 'abril', 130, CREAM)], kicker='WHICH ONE ARE YOU?')]
    scenes += [vs_card(p, q, ph, k + 1) for k, (p, q, ph) in enumerate(beats)]
    scenes.append(card(L('kumaon-is-heaven', 'sq'), [('Wear the', 'abril', 120, CREAM), ('pahadi side.', 'pacifico', 120, MARIGOLD), ('roamwise.co.in/shop', 'bebas', 96, GOLD)], kicker='PAHADI SLOGANS', cy=0.3, code=True))
    render_reel(scenes, AUDIO / 'rave-to-hell-lite.mp3', 30, OUT / 'reel-pahadi-vs-plains.mp4', dur=2.8)


# ---------------------------------------------------------------- 3. "which one are you?" carousel

def carousel():
    W, H = 1080, 1350
    picks = [('guldaar-mode', 'ms', 'The fearless one'), ('my-hair-is-sweet', 'fs', 'The sweet one'), ('pahadi-wifi', 'hr', 'The offline one'),
             ('chai-chill-chotiyan', 'cs', 'The chai one'), ('altitude-attitude', 'tm', 'The trekker'), ('out-of-office', 'hc', 'The always-on-leave one')]
    cover_img = Image.new('RGB', (W, H), NIGHT)
    tiles = [cover(L(i, k), W // 3, H // 2, 0.3) for i, k, _ in picks]
    for n, t in enumerate(tiles):
        cover_img.paste(t, ((n % 3) * (W // 3), (n // 3) * (H // 2)))
    cover_img = shade(cover_img, top=0.0, bottom=0.92, start=0.35)
    d = ImageDraw.Draw(cover_img)
    pill(d, W // 2, 60, 'SWIPE  >>', F('bebas', 52))
    txt(d, (W // 2, 1010), 'Which pahadi', F('abril', 120), CREAM)
    txt(d, (W // 2, 1140), 'are you?', F('pacifico', 120), MARIGOLD)
    txt(d, (W // 2, 1230), 'Comment your number below', F('mukta', 50), CREAM)
    out = [cover_img]
    for n, (i, k, label) in enumerate(picks, 1):
        im = Image.new('RGB', (W, H), NIGHT)
        im.paste(shade(cover(L(i, k), W, 1060, 0.25), top=0.3, bottom=0.9, start=0.7), (0, 0))
        d = ImageDraw.Draw(im)
        d.ellipse((40, 40, 190, 190), fill=MARIGOLD)
        d.text((115, 118), str(n), font=F('bungee', 96), fill=NIGHT, anchor='mm')
        txt(d, (W // 2, 1180), label, F('abril', 92), CREAM)
        txt(d, (W // 2, 1290), 'roamwise.co.in/shop', F('bebas', 56), GOLD)
        out.append(im)
    end = Image.new('RGB', (W, H), NIGHT)
    d = ImageDraw.Draw(end)
    txt(d, (W // 2, 520), 'Found yours?', F('abril', 120), CREAM)
    txt(d, (W // 2, 660), 'Wear it.', F('pacifico', 130), MARIGOLD)
    pill(d, W // 2, 760, '10% OFF · CODE ROAMWISE10', F('bebas', 64), RED, CREAM)
    txt(d, (W // 2, 960), 'Tag the friend who is #3', F('mukta', 56), CREAM)
    txt(d, (W // 2, 1290), 'ROAMWISE.CO.IN/SHOP', F('bebas', 60), GOLD)
    out.append(end)
    for n, im in enumerate(out):
        im.save(OUT / f'carousel-which-one-{n}.jpg', quality=88)


# ---------------------------------------------------------------- 4. Ghughutiya / Uttarayani drop

def ghughutiya():
    kk = L('kale-kauva', 'cs')
    image_ad(CUR / (S + 'kale-kauva') / 'lifestyle-ms.jpg', 'GHUGHUTIYA · UTTARAYANI', ['Kale kauva', 'kale!'], 'Festival drop · order by 5 Jan to wear it on 15 Jan',
             cy=0.2).save(OUT / 'ad-ghughutiya.webp', quality=82)
    ads.fashion_banner(CUR / (S + 'kale-kauva') / 'lifestyle-bd.jpg', 'GHUGHUTIYA DROP', 'Kale kauva', 'kale!', 'ORDER BY 5 JAN · 15 JAN', cy=0.25).save(OUT / 'banner-ghughutiya.webp', quality=82)
    scenes = [card(L('kale-kauva', 'ms'), [('Ghughutiya', 'abril', 120, CREAM), ('is coming.', 'pacifico', 120, MARIGOLD)], kicker='UTTARAYANI · 15 JAN'),
              card(L('ghughuti-basuti', 'fs'), [('Ghughuti', 'abril', 120, CREAM), ('basuti', 'pacifico', 120, MARIGOLD)], kicker='FESTIVAL DROP'),
              card(L('kale-kauva', 'cb'), [('Matching sets', 'abril', 110, CREAM), ('for the mela', 'pacifico', 110, MARIGOLD)], kicker='COUPLE GOALS', cy=0.3),
              card(kk, [('Kids, crop tops,', 'abril', 104, CREAM), ('hoodies & mugs', 'pacifico', 104, MARIGOLD)], kicker='FOR THE WHOLE FAMILY'),
              card(L('kale-kauva', 'sq'), [('Order by 5 Jan', 'abril', 110, CREAM), ('wear it on 15 Jan', 'pacifico', 100, MARIGOLD), ('roamwise.co.in/shop', 'bebas', 96, GOLD)], kicker='GHUGHUTIYA DROP', cy=0.3, code=True)]
    render_reel(scenes, AUDIO / 'opening-theme-30s.mp3', 0, OUT / 'reel-ghughutiya.mp4', dur=2.6)


# ---------------------------------------------------------------- 5. "Saal Ka Hisaab 2026" year-end recap (7 Dec 2026)
# Rides December's year-in-review / "audio twin" season with our own name and look (no streaming-app branding).
# Built straight from the slogan art (shop/curated-src/slogans/*.png), so it needs no curated.py build or model photos.
SRC_ART = ROOT / 'shop/curated-src/slogans'
HISAAB = [  # slogan id, the stat label, the number, the small print
    ('auto-20261205-slogan-just-2-km', 'Km walked after "bas 2 km aur"', '412', 'every pahadi said it. None of them meant it.'),
    ('auto-20261203-slogan-chai-chill-chotiyan', 'Cups of chai', '1,095', 'three a day, minimum. Four if it snowed.'),
    ('auto-20261203-slogan-pahadi-wifi', 'Days the network worked', '11', 'and sukoon was full on all 365.'),
    ('auto-20261206-slogan-bandar-chashma', 'Villain of the year', 'BANDAR', 'took two chashmas and one aloo paratha.'),
    ('auto-20261206-slogan-thand-nahi-lagti', 'Jackets worn at -5°C', '0', '"thand nahi lagti." (It did.)'),
    ('auto-20261203-slogan-kumaon-is-heaven', 'Your pahadi twin lives in', 'ALMORA', 'tag them. They already know.'),
    ('auto-20261207-slogan-saal-naya-pahad-wahi', 'Plan for 2027', 'PAHAD', 'saal naya, pahad wahi.'),
]


def _margin(w, h):
    """Top/bottom safe margin: the reel's slow push-in crops ~5 % off each edge of the 9:16 frames."""
    return int(46 * w / 1080) if h / w < 1.5 else int(h * 0.075)


def _art(i, box_w, box_h):
    a = Image.open(SRC_ART / f'{i}.png').convert('RGBA')
    a.thumbnail((box_w, box_h), Image.LANCZOS)
    return a


def hisaab_slide(k, w=1080, h=1350):
    i, label, big, small = HISAAB[k]
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    s = w / 1080
    m = _margin(w, h)
    pill(d, w // 2, m, f'SAAL KA HISAAB 2026  ·  {k + 1}/{len(HISAAB)}', F('bebas', int(48 * s)))
    top, bot = m + int(110 * s), int(h - 560 * s - m + 40 * s)
    a = _art(i, int(w * 0.8), bot - top)
    img.paste(a, ((w - a.width) // 2, top + (bot - top - a.height) // 2), a)
    y = int(h - 440 * s - m + 40 * s)
    txt(d, (w // 2, y), label, F('abril', int(70 * s)), CREAM)
    big_f = F('bungee', int(150 * s))
    while d.textbbox((0, 0), big, font=big_f)[2] > w * 0.9:
        big_f = F('bungee', int(big_f.size * 0.92))
    txt(d, (w // 2, y + int(180 * s)), big, big_f, MARIGOLD)
    txt(d, (w // 2, y + int(270 * s)), small, F('mukta', int(44 * s)), GOLD)
    txt(d, (w // 2, h - m + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(48 * s)), GOLD)
    return img


def hisaab_cover(w=1080, h=1350):
    img = Image.new('RGB', (w, h), NIGHT)
    s = w / 1080
    picks = [HISAAB[n][0] for n in (0, 1, 3, 4)]
    tw, th = w // 2, int(h * 0.56) // 2
    for n, i in enumerate(picks):
        a = _art(i, tw - int(130 * s), th - int(40 * s))  # side room: the reel push-in trims the edges
        img.paste(a, ((n % 2) * tw + (tw - a.width) // 2, _margin(w, h) + (n // 2) * th + (th - a.height) // 2), a)
    d = ImageDraw.Draw(img)
    y = int(h * 0.66)
    txt(d, (w // 2, y), 'Saal ka hisaab', F('abril', int(124 * s)), CREAM)
    txt(d, (w // 2, y + int(150 * s)), '2026, pahadi edition', F('pacifico', int(96 * s)), MARIGOLD)
    pill(d, w // 2, y + int(210 * s), 'SWIPE  >>', F('bebas', int(56 * s)))
    txt(d, (w // 2, h - _margin(w, h) + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(48 * s)), GOLD)
    return img


def hisaab_end(w=1080, h=1350):
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    s = w / 1080
    y = int(h * 0.3)
    txt(d, (w // 2, y), 'Your turn.', F('abril', int(120 * s)), CREAM)
    txt(d, (w // 2, y + int(150 * s)), 'Post your hisaab.', F('pacifico', int(100 * s)), MARIGOLD)
    txt(d, (w // 2, y + int(290 * s)), 'Comment: how many km was your "bas 2 km"?', F('mukta', int(46 * s)), CREAM)
    txt(d, (w // 2, y + int(360 * s)), 'Tag your pahadi twin.', F('mukta', int(46 * s)), CREAM)
    pill(d, w // 2, y + int(430 * s), '10% OFF · CODE ROAMWISE10', F('bebas', int(64 * s)), RED, CREAM)
    txt(d, (w // 2, h - _margin(w, h) + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(56 * s)), GOLD)
    return img


def saal_ka_hisaab():
    """Instagram carousel (1080x1350, 9 slides) + a 9:16 reel of the same beats."""
    slides = [hisaab_cover()] + [hisaab_slide(k) for k in range(len(HISAAB))] + [hisaab_end()]
    for n, im in enumerate(slides):
        im.save(OUT / f'carousel-saal-ka-hisaab-{n}.jpg', quality=88)
    RW, RH = int(1080 * 1.12), int(1920 * 1.12)  # render_reel pushes in from 1.12x, like card()
    scenes = [hisaab_cover(RW, RH)] + [hisaab_slide(k, RW, RH) for k in range(len(HISAAB))] + [hisaab_end(RW, RH)]
    render_reel(scenes, AUDIO / 'opening-theme-30s.mp3', 0, OUT / 'reel-saal-ka-hisaab.mp4', dur=2.4)


# ---------------------------------------------------------------- 6. "The Pahadi Matrix" tag-yourself grid (14 Dec 2026)
# Rides December's "niche matrix" format (a 2x2 grid of contrasting traits; people tag themselves and their friends)
# with our own axes and our own slogan art. Built straight from the slogan PNGs: no curated build, no model photos.
MATRIX_X = ('THAND LAGTI', 'THAND NAHI LAGTI')
MATRIX_Y = ('CHAI PERSON', 'KHAANA PERSON')
MATRIX = [  # (column, row), slogan id, the box, who lives there, the small print
    ((0, 0), 'auto-20261203-slogan-chai-chill-chotiyan', 'Chai + thand lagti', 'The blanket-and-chai one', 'three layers, fourth cup, not leaving the bukhari.'),
    ((1, 0), 'auto-20261206-slogan-thand-nahi-lagti', 'Chai + thand nahi lagti', 'The t-shirt-in-snow one', '−5°C, chai in hand, "thand nahi lagti." (It does.)'),
    ((0, 1), 'auto-20261203-slogan-bhatt-ki-daal', 'Khaana + thand lagti', 'The second-helping one', 'bhatt ki churkani, mandua roti, then a nap.'),
    ((1, 1), 'auto-20261205-slogan-dhaba-noodles', 'Khaana + thand nahi lagti', 'The 3,000-metre noodles one', 'snow outside, maggi inside, jacket in the bag.'),
]


def matrix_cover(w=1080, h=1350):
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    s = w / 1080
    m = _margin(w, h)
    txt(d, (w // 2, m + int(80 * s)), 'The Pahadi Matrix', F('abril', int(100 * s)), CREAM)
    txt(d, (w // 2, m + int(150 * s)), 'tag yourself. then tag your friends.', F('pacifico', int(50 * s)), MARIGOLD)
    top, bot = m + int(300 * s), h - m - int(130 * s)
    left, right = int(110 * s), w - int(110 * s)
    cx, cy = (left + right) // 2, (top + bot) // 2
    cw, ch = (right - left) // 2, (bot - top) // 2
    for n, ((c, r), i, *_) in enumerate(MATRIX, 1):
        a = _art(i, cw - int(70 * s), ch - int(70 * s))
        img.paste(a, (left + c * cw + (cw - a.width) // 2, top + r * ch + (ch - a.height) // 2), a)
        bx, by, br = left + c * cw + int(40 * s), top + r * ch + int(40 * s), int(30 * s)  # box number, for the comments
        d.ellipse((bx - br, by - br, bx + br, by + br), fill=MARIGOLD)
        d.text((bx, by), str(n), font=F('bungee', int(34 * s)), fill=NIGHT, anchor='mm')
    lw = max(4, int(8 * s))
    d.line((left - int(40 * s), cy, right + int(40 * s), cy), fill=GOLD, width=lw)
    d.line((cx, top - int(40 * s), cx, bot + int(40 * s)), fill=GOLD, width=lw)
    f = F('bebas', int(46 * s))
    pill(d, cx, top - int(86 * s), MATRIX_Y[0], f)
    pill(d, cx, bot + int(16 * s), MATRIX_Y[1], f)
    for k, lab in enumerate(MATRIX_X):  # side labels, turned to run along the edges
        b = d.textbbox((0, 0), lab, font=f)
        t = Image.new('RGBA', (b[2] + 40, b[3] + 20), (0, 0, 0, 0))
        ImageDraw.Draw(t).text((20, 10), lab, font=f, fill=GOLD)
        t = t.rotate(90 if k == 0 else -90, expand=True)
        img.paste(t, (int(20 * s) if k == 0 else w - t.width - int(20 * s), cy - t.height // 2), t)
    txt(d, (w // 2, h - m + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(48 * s)), GOLD)
    return img


def matrix_slide(k, w=1080, h=1350):
    (c, r), i, box, who, small = MATRIX[k]
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    s = w / 1080
    m = _margin(w, h)
    pill(d, w // 2, m, f'THE PAHADI MATRIX  ·  {box.upper()}', F('bebas', int(46 * s)))
    top, bot = m + int(110 * s), int(h - 520 * s - m + 40 * s)
    a = _art(i, int(w * 0.8), bot - top)
    img.paste(a, ((w - a.width) // 2, top + (bot - top - a.height) // 2), a)
    mini, x0, y0 = int(120 * s), w - int(170 * s), m + int(10 * s)  # a tiny map of the grid, this box lit
    for cc in (0, 1):
        for rr in (0, 1):
            box_xy = (x0 + cc * mini // 2, y0 + rr * mini // 2, x0 + (cc + 1) * mini // 2 - 4, y0 + (rr + 1) * mini // 2 - 4)
            d.rectangle(box_xy, fill=MARIGOLD if (cc, rr) == (c, r) else (40, 44, 60))
    y = int(h - 400 * s - m + 40 * s)
    txt(d, (w // 2, y), who, F('abril', int(76 * s)), CREAM)
    txt(d, (w // 2, y + int(110 * s)), 'Tag them.', F('pacifico', int(80 * s)), MARIGOLD)
    txt(d, (w // 2, y + int(200 * s)), small, F('mukta', int(42 * s)), GOLD)
    txt(d, (w // 2, h - m + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(48 * s)), GOLD)
    return img


def matrix_end(w=1080, h=1350):
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    s = w / 1080
    y = int(h * 0.3)
    txt(d, (w // 2, y), 'Which box?', F('abril', int(120 * s)), CREAM)
    txt(d, (w // 2, y + int(150 * s)), 'Comment 1, 2, 3 or 4.', F('pacifico', int(84 * s)), MARIGOLD)
    txt(d, (w // 2, y + int(280 * s)), 'Tag the friend who is lying about box 2.', F('mukta', int(46 * s)), CREAM)
    pill(d, w // 2, y + int(360 * s), '10% OFF · CODE ROAMWISE10', F('bebas', int(64 * s)), RED, CREAM)
    txt(d, (w // 2, h - _margin(w, h) + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(56 * s)), GOLD)
    return img


def pahadi_matrix():
    """Instagram carousel (1080x1350, 6 slides) + a 9:16 reel of the same beats."""
    slides = [matrix_cover()] + [matrix_slide(k) for k in range(len(MATRIX))] + [matrix_end()]
    for n, im in enumerate(slides):
        im.save(OUT / f'carousel-pahadi-matrix-{n}.jpg', quality=88)
    RW, RH = int(1080 * 1.12), int(1920 * 1.12)
    scenes = [matrix_cover(RW, RH)] + [matrix_slide(k, RW, RH) for k in range(len(MATRIX))] + [matrix_end(RW, RH)]
    render_reel(scenes, AUDIO / 'opening-theme-30s.mp3', 0, OUT / 'reel-pahadi-matrix.mp4', dur=2.6)


# ---------------------------------------------------------------- 7. "Kumaon, Japan?" name-swap reel (21 Dec 2026)
# Rides the December 2026 reels that give Indian towns Japanese-sounding names over scenic footage ("Dehradūnu,
# Japan"). Our version runs the joke over our own cinematic slogan art (slogans/ai/*.jpg, no text in it), then
# reveals it is Kumaon all along. Town and food names only: no deity, temple or real person gets a joke name.
AI_ART = SRC_ART / 'ai'
JAPAN = [  # cinematic art, the Japan-style caption, the small line, the real name (for the reveal)
    ('pahadi-wifi', 'KUMAON-KEN, JAPAN', 'day 1 of my winter trip to japan', 'Kumaon'),
    ('maal-baal-pataal', 'RARA BAZĀRU, ARUMŌRA', 'the old shopping street. very japan.', 'Lala Bazaar, Almora'),
    ('my-hair-is-sweet', 'BĀRU MITAI', 'local sweet. sugar balls. 10/10.', 'Baal mithai'),
    ('chai-chill-chotiyan', 'CHĀYU, 1,642 M', 'the national drink. (it is chai.)', 'Chai, at Almora height'),
    ('monal-mode', 'MONARU-CHAN', 'the state bird. very kawaii.', 'Monal, Uttarakhand state bird'),
]


def _photo_slide(art, w, h, kicker, big, small, big_col=CREAM):
    img = shade(cover(Image.open(AI_ART / f'{art}.jpg'), w, h, cy=0.35), start=0.4)
    d = ImageDraw.Draw(img)
    s = w / 1080
    m = _margin(w, h)
    pill(d, w // 2, m, kicker, F('bebas', int(46 * s)))
    big_f = F('bebas', int(150 * s))
    while d.textbbox((0, 0), big, font=big_f)[2] > w * 0.88:
        big_f = F('bebas', int(big_f.size * 0.93))
    y = int(h - 330 * s - m)
    txt(d, (w // 2, y), big, big_f, big_col)
    txt(d, (w // 2, y + int(90 * s)), small, F('mukta', int(46 * s)), GOLD)
    txt(d, (w // 2, h - m + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(48 * s)), GOLD)
    return img


def japan_slide(k, w=1080, h=1350):
    art, big, small, _ = JAPAN[k]
    return _photo_slide(art, w, h, f'MY TRIP TO JAPAN  ·  {k + 1}/{len(JAPAN)}', big, small)


def japan_reveal(w=1080, h=1350):
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    s = w / 1080
    m = _margin(w, h)
    y = m + int(190 * s)
    txt(d, (w // 2, y), 'Plot twist:', F('pacifico', int(96 * s)), MARIGOLD)
    txt(d, (w // 2, y + int(160 * s)), 'NOT JAPAN.', F('bebas', int(170 * s)), CREAM)
    txt(d, (w // 2, y + int(280 * s)), 'कुमाऊँ', F('mukta', int(120 * s)), MARIGOLD, lang='hi')
    y += int(380 * s)
    for _, big, _, real in JAPAN:  # the answer key
        f = F('mukta', int(40 * s))
        txt(d, (w // 2, y), f'{big.title()}  =  {real}', f, CREAM)
        y += int(62 * s)
    txt(d, (w // 2, y + int(40 * s)), 'No visa. Same sukoon. Better mountains.', F('abril', int(50 * s)), GOLD)
    txt(d, (w // 2, h - m + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(48 * s)), GOLD)
    return img


def japan_end(w=1080, h=1350):
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    s = w / 1080
    a = _art('auto-20261221-slogan-arumora-japan', int(w * 0.62), int(h * 0.36))
    img.paste(a, ((w - a.width) // 2, _margin(w, h) + int(30 * s)), a)
    y = int(h * 0.56)
    txt(d, (w // 2, y), 'Your turn.', F('abril', int(110 * s)), CREAM)
    txt(d, (w // 2, y + int(130 * s)), 'Japan-ise your pahadi town.', F('pacifico', int(64 * s)), MARIGOLD)
    txt(d, (w // 2, y + int(220 * s)), 'Pithoragaru? Bagesuwaru? Nainitāru? Comment below.', F('mukta', int(40 * s)), CREAM)
    pill(d, w // 2, y + int(290 * s), '10% OFF · CODE ROAMWISE10', F('bebas', int(64 * s)), RED, CREAM)
    txt(d, (w // 2, h - _margin(w, h) + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(56 * s)), GOLD)
    return img


def kumaon_japan():
    """Instagram carousel (1080x1350, 7 slides) + a 9:16 reel of the same beats, with Mohit's own ambient theme."""
    slides = [japan_slide(k) for k in range(len(JAPAN))] + [japan_reveal(), japan_end()]
    for n, im in enumerate(slides):
        im.save(OUT / f'carousel-kumaon-japan-{n}.jpg', quality=88)
    RW, RH = int(1080 * 1.12), int(1920 * 1.12)
    scenes = [japan_slide(k, RW, RH) for k in range(len(JAPAN))] + [japan_reveal(RW, RH), japan_end(RW, RH)]
    render_reel(scenes, AUDIO / 'ambient-theme-30s.mp3', 0, OUT / 'reel-kumaon-japan.mp4', dur=2.6)


# ---------------------------------------------------------------- 8. "Leaving in 2026 / Taking to 2027" (28 Dec 2026)
# Rides the late-December 2026 "Things we're leaving in 2026" reels (title card, one item per cut, funny last line,
# ask what viewers are leaving). Ours: the plains habit crossed out on top, the pahadi swap below, over our own
# cinematic slogan art. Works from 29 Dec to about 5 Jan ("what I left in 2026"); after that, retire it.
LEAVING = [  # cinematic art, what we leave (crossed out), what we take instead
    ('just-2-km', '2-hour traffic jams', '"bas 2 km aur" (it was 9)'),
    ('pahadi-wifi', '5G with zero peace', '1 bar network. full sukoon.'),
    ('bhatt-ki-daal', '600-rupee quinoa bowls', "bhatt ki churkani at aama's"),
    ('thand-nahi-lagti', 'heater on, window shut', 'ghaam on the roof'),
    ('out-of-office', '"as per my last email"', 'out of office. currently in Kumaon.'),
]


def leaving_slide(k, w=1080, h=1350):
    art, old, new = LEAVING[k]
    img = shade(cover(Image.open(AI_ART / f'{art}.jpg'), w, h, cy=0.35), start=0.35)
    d = ImageDraw.Draw(img)
    s = w / 1080
    m = _margin(w, h)
    pill(d, w // 2, m, f'LEAVING IN 2026  ·  {k + 1}/{len(LEAVING)}', F('bebas', int(46 * s)))
    y = int(h - 430 * s - m)
    old_f = F('abril', int(78 * s))
    while d.textbbox((0, 0), old, font=old_f)[2] > w * 0.86:
        old_f = F('abril', int(old_f.size * 0.93))
    txt(d, (w // 2, y), old, old_f, (190, 194, 206))
    b = d.textbbox((w // 2, y), old, font=old_f, anchor='mm')
    d.line([(b[0] - 18 * s, b[3] - 4 * s), (b[2] + 18 * s, b[1] + 8 * s)], fill=RED, width=int(12 * s))
    txt(d, (w // 2, y + int(110 * s)), 'TAKING TO 2027:', F('bebas', int(56 * s)), GOLD)
    new_f = F('pacifico', int(80 * s))
    while d.textbbox((0, 0), new, font=new_f)[2] > w * 0.9:
        new_f = F('pacifico', int(new_f.size * 0.93))
    txt(d, (w // 2, y + int(210 * s)), new, new_f, MARIGOLD)
    txt(d, (w // 2, h - m + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(48 * s)), GOLD)
    return img


def leaving_cover(w=1080, h=1350):
    img = shade(cover(Image.open(AI_ART / 'kumaon-is-heaven.jpg'), w, h, cy=0.4), start=0.3)
    d = ImageDraw.Draw(img)
    s = w / 1080
    y = int(h * 0.52)
    txt(d, (w // 2, y), 'Things we\'re', F('abril', int(110 * s)), CREAM)
    txt(d, (w // 2, y + int(130 * s)), 'leaving in 2026', F('pacifico', int(104 * s)), MARIGOLD)
    txt(d, (w // 2, y + int(250 * s)), 'pahadi edition', F('mukta', int(56 * s)), GOLD)
    pill(d, w // 2, y + int(320 * s), 'SWIPE  >>', F('bebas', int(56 * s)))
    txt(d, (w // 2, h - _margin(w, h) + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(48 * s)), GOLD)
    return img


def leaving_end(w=1080, h=1350):
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    s = w / 1080
    a = _art('auto-20261228-slogan-packing-list-2027', int(w * 0.6), int(h * 0.44))
    img.paste(a, ((w - a.width) // 2, _margin(w, h) + int(20 * s)), a)
    y = int(h * 0.6)
    txt(d, (w // 2, y), 'Your turn.', F('abril', int(110 * s)), CREAM)
    txt(d, (w // 2, y + int(130 * s)), 'What are you leaving in 2026?', F('pacifico', int(60 * s)), MARIGOLD)
    txt(d, (w // 2, y + int(215 * s)), 'Comment below. Tag who needs a pahad break.', F('mukta', int(42 * s)), CREAM)
    pill(d, w // 2, y + int(285 * s), '10% OFF · CODE ROAMWISE10', F('bebas', int(64 * s)), RED, CREAM)
    txt(d, (w // 2, h - _margin(w, h) + int(6 * s)), 'ROAMWISE.CO.IN/SHOP', F('bebas', int(56 * s)), GOLD)
    return img


def leaving_2026():
    """Instagram carousel (1080x1350, 7 slides) + a 9:16 reel of the same beats, scored with Mohit's own opening theme."""
    slides = [leaving_cover()] + [leaving_slide(k) for k in range(len(LEAVING))] + [leaving_end()]
    for n, im in enumerate(slides):
        im.save(OUT / f'carousel-leaving-2026-{n}.jpg', quality=88)
    RW, RH = int(1080 * 1.12), int(1920 * 1.12)
    scenes = [leaving_cover(RW, RH)] + [leaving_slide(k, RW, RH) for k in range(len(LEAVING))] + [leaving_end(RW, RH)]
    render_reel(scenes, AUDIO / 'opening-theme-30s.mp3', 0, OUT / 'reel-leaving-2026.mp4', dur=2.6)
    scenes[0].convert('RGB').resize((1080, 1920)).save(OUT / 'reel-leaving-2026-cover.jpg', quality=82)


if __name__ == '__main__':
    import sys
    only = sys.argv[1:]
    sys.argv = [sys.argv[0]]
    if only == ['hisaab']:
        saal_ka_hisaab()
    elif only == ['matrix']:
        pahadi_matrix()
    elif only == ['japan']:
        kumaon_japan()
    elif only == ['leaving']:
        leaving_2026()
    else:
        carousel(); pahadi_vs_plains()
    print('viral pieces written')
