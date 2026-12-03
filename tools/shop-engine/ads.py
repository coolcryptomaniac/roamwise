#!/usr/bin/env python3
"""Shop + media-shop ads: image ads and vertical video reels, made from what we already own.

Inputs (no paid tools):
  - lifestyle photos of our fictional AI models wearing our designs (curated.py output, shop/curated/<id>/lifestyle-*.jpg;
    run `curated.py --only <id>` for the ids below first),
  - product mockups, the book covers (shop/img/book-*.webp) and Mohit's album covers (--covers DIR, from music/releases.json),
  - Mohit's own music: assets/audio/rave-to-hell-lite.mp3 (Rave to Hell / Kumaon Shadow Rite) and opening-theme-30s.mp3.
Outputs (committed, served as static files):
  shop/ads/*.webp, shop/ads/reel-shop.mp4 (+ -cover.jpg); media-shop/ads/*.webp, media-shop/ads/reel-media.mp4 (+ -cover.jpg)
usage: python3 tools/shop-engine/ads.py --covers /tmp/art"""
import argparse, os, pathlib, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[2]
CUR = ROOT / 'shop/curated'
FONTS = pathlib.Path(__file__).resolve().parent / 'fonts'
NIGHT, GOLD, CREAM, RED, MARIGOLD = (8, 11, 24), (232, 186, 108), (246, 234, 212), (229, 72, 77), (245, 166, 35)


def F(n, s):
    return ImageFont.truetype(str(FONTS / {'bebas': 'BebasNeue-Regular.ttf', 'pacifico': 'Pacifico-Regular.ttf', 'mukta': 'Mukta-ExtraBold.ttf',
                                          'abril': 'AbrilFatface-Regular.ttf', 'bungee': 'Bungee-Regular.ttf'}[n]), s, layout_engine=ImageFont.Layout.RAQM)


def cover(img, w, h, cy=0.4):
    s = max(w / img.width, h / img.height)
    r = img.convert('RGB').resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    x, y = (r.width - w) // 2, int((r.height - h) * cy)
    return r.crop((x, y, x + w, y + h))


def shade(img, top=0.0, bottom=0.78, start=0.45):
    """Dark gradient so text reads over a photo."""
    w, h = img.size
    g = Image.new('L', (1, h))
    for y in range(h):
        t = y / h
        a = top * max(0, 1 - t / 0.25) + (bottom * min(1, (t - start) / (1 - start)) if t > start else 0)
        g.putpixel((0, y), int(255 * min(1, a)))
    over = Image.new('RGB', (w, h), NIGHT)
    return Image.composite(over, img.convert('RGB'), g.resize((w, h)))


def txt(d, xy, s, f, fill=CREAM, anchor='ms', lang=None):
    d.text(xy, s, font=f, fill=fill, anchor=anchor, language=lang)


def pill(d, cx, y, s, f, bg=GOLD, fg=NIGHT, pad=34):
    b = d.textbbox((0, 0), s, font=f)
    w, h = b[2] - b[0] + pad * 2, b[3] - b[1] + pad
    d.rounded_rectangle((cx - w // 2, y, cx + w // 2, y + h), radius=h // 2, fill=bg)
    d.text((cx, y + h // 2), s, font=f, fill=fg, anchor='mm')
    return y + h


def brand(d, w, y, color=GOLD):
    txt(d, (w // 2, y), 'ROAMWISE · ROAMWISE.CO.IN/SHOP', F('bebas', 44), color)


def lp(i, k):
    return CUR / i / f'lifestyle-{k}.jpg'


SLOGAN = 'auto-20261203-slogan-'
ADS = [  # file, photo, kicker, headline (lines), sub
    ('ad-slogans', lp(SLOGAN + 'guldaar-mode', 'tm'), 'NEW DROP', ['Pahadi', 'slogans'], '27 designs in Kumaoni, Hindi & English'),
    ('ad-hair-sweet', lp(SLOGAN + 'my-hair-is-sweet', 'tf'), 'ALMORA ORIGINAL', ['My hair', 'is sweet.'], 'Baal mithai on your back · oversized tee ₹1,099'),
    ('ad-rave-hoodie', lp('auto-20261130-rave-to-passion', 'hd'), 'RAVE SERIES', ['Rave to', 'Passion'], 'KumAIonyX hoodie · ₹2,399 · art by Mohit Pandey'),
    ('ad-kumaon-heaven', lp(SLOGAN + 'kumaon-is-heaven', 'cr'), "WOMEN'S CROP TOPS", ['Kumaon', 'is heaven'], 'Crop tops from ₹649 · baby tees · tanks'),
]

FASHION = [  # 4 Dec 2026: fashion-editorial poses (couples, squads, mirror selfies, over-the-shoulder)
    ('ad-couple', lp(SLOGAN + 'kumaon-is-heaven', 'cb'), 'COUPLE GOALS', ['Matching', 'sets for two'], 'Same design, his & hers · oversized tees ₹1,099'),
    ('ad-squad', lp('auto-20261130-agni-wolf', 'sq'), 'SQUAD GOALS', ['Same vibe,', 'whole squad.'], 'Order 10+ and save up to 20% automatically'),
    ('ad-mirror', lp(SLOGAN + 'my-hair-is-sweet', 'cm'), "WOMEN'S CROP TOPS", ['Mirror,', 'mirror…'], 'Crop tops from ₹649 · baby tees · tanks'),
    ('ad-shoulder', lp('auto-20261130-rave-to-passion', 'fs'), 'LOOK BACK', ['Turn heads', 'going away.'], 'Back-print oversized tees · art from the hills'),
]


def image_ad(photo, kicker, lines, sub, w=1080, h=1350, code=True, cy=0.2):
    """Photo on top (the model and the print stay clean), a night-blue text panel below."""
    ph = 850
    img = Image.new('RGB', (w, h), NIGHT)
    img.paste(shade(cover(Image.open(photo), w, ph, cy), top=0.4, bottom=0.85, start=0.7), (0, 0))
    d = ImageDraw.Draw(img)
    pill(d, w // 2, 50, kicker, F('bebas', 46))
    txt(d, (w // 2, ph + 70), lines[0], F('abril', 104), CREAM)
    txt(d, (w // 2, ph + 175), lines[1], F('pacifico', 92), MARIGOLD)
    txt(d, (w // 2, ph + 252), sub, F('mukta', 38), CREAM, lang='hi')
    if code:
        pill(d, w // 2, ph + 285, '10% OFF · CODE ROAMWISE10', F('bebas', 50), RED, CREAM)
    brand(d, w, h - 22)
    return img


def shop_banner(w=1600, h=600):
    img = Image.new('RGB', (w, h), NIGHT)
    for k, (i, key) in enumerate(((SLOGAN + 'guldaar-mode', 'tm'), (SLOGAN + 'my-hair-is-sweet', 'tf'), ('auto-20261130-rave-to-passion', 'hd'))):
        p = cover(Image.open(lp(i, key)), 360, h, 0.3)
        img.paste(p, (w - 3 * 360 + k * 360, 0))
    fade = Image.new('L', (w, 1))
    for x in range(w):
        fade.putpixel((x, 0), 255 if x < w - 1080 else max(0, int(255 * (1 - (x - (w - 1080)) / 500))))
    img = Image.composite(Image.new('RGB', (w, h), NIGHT), img, fade.resize((w, h)))
    d = ImageDraw.Draw(img)
    pill(d, 290, 70, 'NEW · PAHADI SLOGANS', F('bebas', 44))
    txt(d, (290, 280), 'Worn in', F('abril', 110), CREAM)
    txt(d, (290, 400), 'the hills.', F('pacifico', 100), MARIGOLD)
    pill(d, 290, 450, '10% OFF · ROAMWISE10', F('bebas', 48), RED, CREAM)
    return img


def fashion_banner(photo, kicker, l1, l2, pill_txt, w=1600, h=600, photo_w=1000, cy=0.35):
    """Campaign banner: the models fill the right side, melting into night blue under the words on the left."""
    img = Image.new('RGB', (w, h), NIGHT)
    p = cover(Image.open(photo), photo_w, h, cy)
    img.paste(p, (w - photo_w, 0))
    fade = Image.new('L', (w, 1))
    for x in range(w):
        t = (x - (w - photo_w)) / 420
        fade.putpixel((x, 0), 255 if t <= 0 else max(0, int(255 * (1 - t))))
    img = Image.composite(Image.new('RGB', (w, h), NIGHT), img, fade.resize((w, h)))
    d = ImageDraw.Draw(img)
    pill(d, 330, 70, kicker, F('bebas', 44))
    txt(d, (330, 290), l1, F('abril', 88), CREAM)
    txt(d, (330, 400), l2, F('pacifico', 92), MARIGOLD)
    pill(d, 330, 450, pill_txt, F('bebas', 46), RED, CREAM)
    return img


def books_ad(w=1080, h=1350):
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    for k in range(40):  # soft gold glow
        r = 900 - k * 18
        d.ellipse((w // 2 - r, 520 - r, w // 2 + r, 520 + r), fill=tuple(int(NIGHT[j] + (40 - k) / 40 * 0.08 * (GOLD[j] - NIGHT[j])) for j in range(3)))
    pill(d, w // 2, 60, 'MEDIA SHOP · BOOKS', F('bebas', 46))
    names = ['book-yuga-the-silicon-age.webp', 'book-ai-ki-pathshala.webp', 'book-volts-and-vengeance.webp']
    for k, (n, dx, rot, sc) in enumerate(zip(names, (-300, 0, 300), (8, 0, -8), (0.85, 1.0, 0.85))):
        c = Image.open(ROOT / 'shop/img' / n).convert('RGBA')
        c.thumbnail((int(420 * sc), int(620 * sc)))
        sh = Image.new('RGBA', (c.width + 60, c.height + 60), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rectangle((30, 40, c.width + 30, c.height + 40), fill=(0, 0, 0, 170))
        sh = sh.filter(ImageFilter.GaussianBlur(18))
        sh.alpha_composite(c, (30, 30))
        sh = sh.rotate(rot, expand=True, resample=Image.BICUBIC)
        if k == 1:
            continue
        img.paste(sh, (w // 2 + dx - sh.width // 2, 520 - sh.height // 2), sh)
    c = Image.open(ROOT / 'shop/img' / names[1]).convert('RGBA'); c.thumbnail((460, 680))
    img.paste(c, (w // 2 - c.width // 2, 520 - c.height // 2), c)
    txt(d, (w // 2, 1010), 'Read the author', F('abril', 92), CREAM)
    txt(d, (w // 2, 1110), 'order direct.', F('pacifico', 86), MARIGOLD)
    txt(d, (w // 2, 1175), 'Books by Mohit Pandey · printed & shipped across India', F('mukta', 36), CREAM)
    txt(d, (w // 2, h - 40), 'ROAMWISE.CO.IN/MEDIA-SHOP', F('bebas', 44), GOLD)
    return img


def music_ad(covers, w=1080, h=1350):
    img = Image.new('RGB', (w, h), NIGHT)
    d = ImageDraw.Draw(img)
    pill(d, w // 2, 60, 'MEDIA SHOP · MUSIC', F('bebas', 46))
    cs = sorted(pathlib.Path(covers).glob('*.jpg'))[:6]
    s, gap = 300, 24
    x0 = (w - 3 * s - 2 * gap) // 2
    for k, f in enumerate(cs):
        c = cover(Image.open(f), s, s)
        m = Image.new('L', (s, s), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, s - 1, s - 1), radius=26, fill=255)
        img.paste(c, (x0 + (k % 3) * (s + gap), 160 + (k // 3) * (s + gap)), m)
    img = shade(img, bottom=0.6, start=0.6)
    d = ImageDraw.Draw(img)
    pill(d, w // 2, 60, 'MEDIA SHOP · MUSIC', F('bebas', 46))
    txt(d, (w // 2, 1090), 'Pahadi soul,', F('abril', 96), CREAM)
    txt(d, (w // 2, 1195), 'new beats.', F('pacifico', 90), MARIGOLD)
    txt(d, (w // 2, 1255), 'Kumaoni, Hindi & rave originals by Mohit Pandey · stream free', F('mukta', 34), CREAM)
    txt(d, (w // 2, h - 30), 'ROAMWISE.CO.IN/MEDIA-SHOP', F('bebas', 44), GOLD)
    return img


# ---------------------------------------------------------------- video reels (1080x1920, 30 fps)

def card(photo, lines, w=1080, h=1920, kicker=None, cy=0.3, code=False):
    """A full-frame scene still at 1.12x so the camera can push in without showing an edge."""
    W, H = int(w * 1.12), int(h * 1.12)
    img = Image.new('RGB', (W, H), NIGHT)
    if photo is not None:  # photo in the top 70 %, melting into a night-blue caption panel (text never covers the print)
        ph = int(H * 0.70)
        img.paste(shade(cover(photo, W, ph, cy), top=0.35, bottom=1.0, start=0.78), (0, 0))
    d = ImageDraw.Draw(img)
    if kicker:
        pill(d, W // 2, 190, kicker, F('bebas', 58))
    y = int(H * 0.78)
    for k, (s, fnt, size, col) in enumerate(lines):
        txt(d, (W // 2, y), s, F(fnt, size), col, lang='hi')
        y += int(size * 1.08)
    if code:
        pill(d, W // 2, y + 10, '10% OFF · CODE ROAMWISE10', F('bebas', 66), RED, CREAM)
    return img


def render_reel(scenes, music, start, out, dur=2.4, fps=30):
    """One encoded file per scene (slow push-in, same encoder settings), concat with -c copy, then add the music."""
    tmp = pathlib.Path(tempfile.mkdtemp())
    parts = []
    for k, im in enumerate(scenes):
        src = tmp / f's{k}.jpg'; im.save(src, quality=92)
        n = int(dur * fps)
        part = tmp / f'p{k}.mp4'; part_tmp = tmp / f'p{k}.tmp.mp4'
        z = "zoompan=z='1+0.1*on/{n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={n}:s=1080x1920:fps={fps}".format(n=n, fps=fps)
        vf = f"scale=2160:-2,{z},fade=t=in:st=0:d=0.18,format=yuv420p"
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-framerate', str(fps), '-i', str(src), '-vf', vf, '-frames:v', str(n),
                        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-r', str(fps), str(part_tmp)], check=True)
        os.replace(part_tmp, part); parts.append(part)
    lst = tmp / 'list.txt'; lst.write_text(''.join(f"file '{p}'\n" for p in parts))
    silent = tmp / 'silent.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(lst), '-c', 'copy', str(silent)], check=True)
    total = dur * len(scenes)
    out_tmp = str(out) + '.tmp.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(silent), '-ss', str(start), '-t', str(total), '-i', str(music), '-map', '0:v', '-map', '1:a',
                    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-af', f'afade=t=in:d=0.4,afade=t=out:st={total - 1.2}:d=1.2', '-shortest',
                    '-movflags', '+faststart', out_tmp], check=True)
    os.replace(out_tmp, out)
    scenes[0].convert('RGB').resize((1080, 1920)).save(str(out).replace('.mp4', '-cover.jpg'), quality=82)


def shop_reel(out):
    L = lambda i, k: Image.open(lp(i, k))
    M = lambda i, s: Image.open(CUR / i / f'mockup-{s}.jpg')
    scenes = [
        card(L(SLOGAN + 'guldaar-mode', 'tm'), [('Merch from', 'abril', 120, CREAM), ('the mountains', 'pacifico', 120, MARIGOLD)], kicker='ROAMWISE SHOP'),
        card(L(SLOGAN + 'my-hair-is-sweet', 'tf'), [("Almora's sweetest", 'abril', 110, CREAM), ('flex.', 'pacifico', 120, MARIGOLD)], kicker='PAHADI SLOGANS'),
        card(L('auto-20261130-rave-to-passion', 'hd'), [('KumAIonyX hoodies', 'abril', 104, CREAM), ('from my Rave Series', 'pacifico', 90, MARIGOLD)], kicker='RAVE SERIES'),
        card(L(SLOGAN + 'kumaon-is-heaven', 'cb'), [('Matching sets', 'abril', 110, CREAM), ('for two.', 'pacifico', 120, MARIGOLD)], kicker='COUPLE GOALS', cy=0.25),
        card(L(SLOGAN + 'my-hair-is-sweet', 'cm'), [("Women's crop tops", 'abril', 104, CREAM), ('from ₹649', 'pacifico', 110, MARIGOLD)], kicker="WOMEN'S"),
        card(L('auto-20261130-agni-wolf', 'sq'), [('Same vibe,', 'abril', 120, CREAM), ('whole squad.', 'pacifico', 120, MARIGOLD)], kicker='SQUAD GOALS', cy=0.25),
        card(L('auto-20261130-rave-to-passion', 'fs'), [('Turn heads', 'abril', 120, CREAM), ('going away.', 'pacifico', 120, MARIGOLD)], kicker='LOOK BACK'),
        card(M('auto-20261130-agni-wolf', 'sf'), [('Scarves, stoles,', 'abril', 100, CREAM), ('bandanas & more', 'pacifico', 90, MARIGOLD)], kicker='ALL-OVER PRINT', cy=0.5),
        card(L(SLOGAN + 'chai-chill-chotiyan', 'mg'), [('Mugs for', 'abril', 120, CREAM), ('chai o\'clock', 'pacifico', 120, MARIGOLD)], kicker='MUGS'),
        card(L('auto-20261202-ghughu-full-moon', 'hd'), [('Wear the hills.', 'abril', 120, CREAM), ('roamwise.co.in/shop', 'bebas', 110, GOLD)], kicker='PRINTED ON ORDER · SHIPPED ACROSS INDIA', code=True),
    ]
    render_reel(scenes, ROOT / 'assets/audio/rave-to-hell-lite.mp3', 48, out)


def media_reel(covers, out):
    cs = sorted(pathlib.Path(covers).glob('*.jpg'))
    titles = ['Akele Hain', 'Jaad Haigo', 'Pahadon Ki Oor', 'Almar Ko Mall Ma', 'Hanste Rehna', 'Bheege Badan']
    grid = Image.new('RGB', (1210, 1510), NIGHT)
    for k, f in enumerate(cs[4:10]):
        grid.paste(cover(Image.open(f), 590, 490), ((k % 2) * 620 + 5, (k // 2) * 505 + 5))
    scenes = [card(grid, [('Music, books', 'abril', 120, CREAM), ('& films', 'pacifico', 120, MARIGOLD), ('by Mohit Pandey', 'bebas', 90, GOLD)], kicker='ROAMWISE MEDIA SHOP')]
    for f, t in list(zip(cs, titles))[:4]:
        scenes.append(card(Image.open(f), [(t, 'abril', 120, CREAM), ('stream free · Spotify · YouTube', 'bebas', 80, GOLD)], kicker='MUSIC', cy=0.5))
    for n, t, p in (('book-yuga-the-silicon-age.webp', 'Yuga: The Silicon Age', '₹999 direct'), ('book-ai-ki-pathshala.webp', 'AI Ki Pathshala', '₹599 direct')):
        bg = Image.new('RGB', (1210, 2150), NIGHT)
        c = Image.open(ROOT / 'shop/img' / n).convert('RGB'); c.thumbnail((900, 1300))
        bg.paste(c, ((1210 - c.width) // 2, 330))
        scenes.append(card(bg, [(t, 'abril', 100, CREAM), (p, 'pacifico', 100, MARIGOLD)], kicker='BOOKS', cy=0.0))
    scenes.append(card(Image.open(lp('auto-20261130-rave-to-passion', 'hd')), [('Wear the music.', 'abril', 110, CREAM), ('roamwise.co.in/media-shop', 'bebas', 96, GOLD)], kicker='MERCH × MUSIC'))
    render_reel(scenes, ROOT / 'assets/audio/opening-theme-30s.mp3', 0, out, dur=2.6)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--covers', required=True, help="folder of Mohit's album covers (jpg)")
    ap.add_argument('--no-video', action='store_true')
    a = ap.parse_args()
    sd, md = ROOT / 'shop/ads', ROOT / 'media-shop/ads'
    sd.mkdir(exist_ok=True); md.mkdir(exist_ok=True)
    for name, photo, kicker, lines, sub in ADS:
        image_ad(photo, kicker, lines, sub).save(sd / f'{name}.webp', quality=82)
    shop_banner().save(sd / 'banner-shop.webp', quality=82)
    fashion_banner(lp(SLOGAN + 'my-hair-is-sweet', 'bd'), 'COUPLE GOALS', 'Matching sets', 'for two.', '10% OFF · ROAMWISE10', cy=0.2).save(sd / 'banner-couple.webp', quality=82)
    fashion_banner(lp('auto-20261130-agni-wolf', 'sq'), 'SQUAD GOALS', 'Same vibe,', 'whole squad.', '10+ ITEMS · UP TO 20% OFF', cy=0.3).save(sd / 'banner-squad.webp', quality=82)
    for name, photo, kicker, lines, sub in FASHION:
        image_ad(photo, kicker, lines, sub, cy=0.62 if name == 'ad-mirror' else 0.2).save(sd / f'{name}.webp', quality=82)
    books_ad().save(md / 'ad-books.webp', quality=82)
    music_ad(a.covers).save(md / 'ad-music.webp', quality=82)
    if not a.no_video:
        shop_reel(sd / 'reel-shop.mp4')
        media_reel(a.covers, md / 'reel-media.mp4')
    print('ads written')


if __name__ == '__main__':
    main()
