#!/usr/bin/env python3
"""Curated designs: founder-made art (ChatGPT or similar, already transparent) -> print files + photo mockups.

Founder decision (30 Nov 2026): the big artwork is a BACK print; the front carries only the small KumAIonyX
badge on the chest pocket area (wearer's left, the right side as you look at the tee).

For every entry in shop/curated-src/designs.json:
  1. back art = the main artwork (largest connected shape; 'all' keeps every shape; cutX drops side stickers;
     the pocket box is blanked first so the badge is not printed twice),
  2. pocket art = the badge inside `pocket` [x0, y0, x1, y1] (source pixels, or `pocketFrom`'s), cleaned to its main shape,
  3. trim, 4x upscale (FSRCNN, same as the engine), fit the back art into 3600x4200 px (12x14 in @300 dpi);
     the badge goes on a full 12x14 in front canvas at the pocket position (POCKET_BOX), so it lands on the
     chest whatever the printer's front alignment is,
  4. composite both on the photographed black oversized tee (front photo; the back view is
     _blank/tee-black-back.png, the same photo with a back neckline) with fabric shading.
Writes shop/curated/<id>/{print.png (back), pocket.png (front), back.jpg, front.jpg, mockup.jpg}.
mockup.jpg is the listing image: the back, with a small front view inset.
30 Nov 2026: every other product with a photographed blank in _blank/ and a print area in blanks.json
(hoodie, sweatshirt, classic tee, mug, framed poster, phone case, cap, tote) gets its own print file and a photo
mockup, mockup-<short>.jpg; products.json lists them and the workflow marks each one 'ph-<short>' in the D1 row,
so the Worker lists the design on that product too. "kind": "painting" entries are full-bleed paintings (no
transparent background): a "crop" [x0, y0, x1, y1] becomes the back print with soft, feathered edges.
usage: python3 tools/shop-engine/curated.py [--only ID]"""
import argparse, json, pathlib, sys
from pathlib import Path
import numpy as np, cv2
from PIL import Image, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
SRC, OUT = ROOT / 'shop/curated-src', ROOT / 'shop/curated'
PRINT_W, PRINT_H = 3600, 4200
# Founder decision (5 Dec 2026): back print + chest badge on the front (both sides). Qikink bills the badge as a
# second full print (Rs 126 + GST); the Worker's cost table counts it. The `pocket` box blanks the badge out of the back art. Keep in step with CHEST_BADGE in worker/lib/shop-engine-core.js.
CHEST_BADGE = True
# Print area on the 508x680 tee template (front, oversized): x, y, w, h
AREA = (129, 120, 250, 292)
MOCK_SCALE = 2
# Pocket badge on the 3600x4200 front canvas: ~3.5 in wide, centred 3.5 in right of the centre line (as seen),
# 1.5 in below the top of the print area. x, y, w, h in print pixels.
POCKET_BOX = (2325, 450, 1050, 1050)


def main_art(img, keep, cut_x=None, hole=None):
    a = np.array(img.convert('RGBA'))
    if cut_x:
        a[:, cut_x:, 3] = 0
    if hole:
        x0, y0, x1, y1 = hole
        a[y0:y1, x0:x1, 3] = 0
    m = (a[:, :, 3] > 20).astype(np.uint8)
    if keep != 'all':
        md = cv2.dilate(m, np.ones((9, 9), np.uint8))
        k, lab, st, _ = cv2.connectedComponentsWithStats(md)
        if k > 1:
            big = 1 + int(np.argmax(st[1:, 4]))
            a[:, :, 3] = np.where(lab == big, a[:, :, 3], 0)
    out = Image.fromarray(a)
    return out.crop(out.getbbox())


def pocket_art(img, box):
    """The badge inside box, reduced to its largest shape (drops slivers of the main art)."""
    x0, y0, x1, y1 = box
    sub = img.convert('RGBA').crop((x0, y0, x1, y1))
    return main_art(sub, 'largest')


def pocket_canvas(badge):
    c = Image.new('RGBA', (PRINT_W, PRINT_H), (0, 0, 0, 0))
    x, y, w, h = POCKET_BOX
    s = min(w / badge.width, h / badge.height)
    r = badge.resize((max(1, round(badge.width * s)), max(1, round(badge.height * s))), Image.LANCZOS)
    c.paste(r, (x + (w - r.width) // 2, y), r)
    return c


def upscale_rgba(img):
    if img.width >= 2000 or img.height >= 2400:  # already print-sized (slogans.py draws at 3000x3500): keep letters sharp
        return img.convert('RGBA'), 'native'
    import design  # the engine's FSRCNN x4 (falls back to Lanczos)
    rgb, how = design.upscale(img.convert('RGB'))
    alpha = img.getchannel('A').resize(rgb.size, Image.LANCZOS)
    rgb.putalpha(alpha)
    return rgb, how


def fit(img, w, h):
    s = min(w / img.width, h / img.height)
    r = img.resize((max(1, round(img.width * s)), max(1, round(img.height * s))), Image.LANCZOS)
    c = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    c.paste(r, ((w - r.width) // 2, 0), r)  # top-aligned, as printers place a back/front graphic
    return c


def mockup(print_png, side='front'):
    tee = Image.open(SRC / f'_blank/tee-black-{side}.png').convert('RGB')
    tee = tee.resize((tee.width * MOCK_SCALE, tee.height * MOCK_SCALE), Image.LANCZOS)
    x, y, w, h = (v * MOCK_SCALE for v in AREA)
    return fabric_print(tee, print_png.resize((w, h), Image.LANCZOS).convert('RGBA'), (x, y, w, h))


def listing(back, front):
    """Back view full size, front view inset bottom-right (clear of the back print area)."""
    out = back.copy()
    iw = round(out.width * 0.36)
    ih = round(front.height * iw / front.width)
    inset = front.resize((iw, ih), Image.LANCZOS)
    pad = round(out.width * 0.02)
    x, y = out.width - iw - pad, out.height - ih - pad
    frame = Image.new('RGB', (iw + 8, ih + 8), (232, 186, 108))  # RoamWise gold edge
    out.paste(frame, (x - 4, y - 4))
    out.paste(inset, (x, y))
    return out


BLANKS = SRC / 'blanks.json'
# print files: (width, height) in px at 300 dpi
SIZES = {'mug': (2700, 1050), 'framed-poster': (3508, 4961), 'phone-case': (960, 1980), 'cap': (1200, 750), 'tote-bag': (3000, 3000),
         # batch A, 3 Dec 2026 (inches in worker/lib/shop-engine-core.js): all-over printed accessories at ~150 dpi, hats at 300 dpi
         'scarf': (3248, 3248), 'stole': (1800, 6300), 'bandana': (3000, 3000), 'headband': (3000, 600), 'scrunchie': (3000, 600),
         'bucket-hat': (1200, 750), 'beanie': (1500, 600),
         # batch B: inches in shop-engine-core.js
         'pet-bandana': (1500, 1500), 'cushion': (2400, 2400), 'canvas': (2400, 3600), 'white-mug': (2700, 1050), 'steel-bottle': (750, 2100), 'notebook': (1740, 2490),
         'trucker-cap': (1200, 750), 'tumbler': (750, 2100), 'sipper': (750, 2100), 'enamel-mug': (2700, 1050),
         'joggers': (1050, 1050), 'sweatpants': (1050, 1050), 'terry-shorts': (1050, 1050)}
FILES = {'mug': 'mug.png', 'framed-poster': 'poster.png', 'phone-case': 'case.png', 'cap': 'cap.png', 'tote-bag': 'tote.png',
         'scarf': 'scarf.png', 'stole': 'stole.png', 'bandana': 'bandana.png', 'headband': 'headband.png', 'scrunchie': 'scrunchie.png',
         'bucket-hat': 'hat.png', 'beanie': 'beanie.png',
         'pet-bandana': 'petbandana.png', 'cushion': 'cushion.png', 'canvas': 'canvas.png', 'white-mug': 'wmug.png', 'steel-bottle': 'bottle.png', 'notebook': 'notebook.png',
         'trucker-cap': 'tcap.png', 'tumbler': 'tumbler.png', 'sipper': 'sipper.png', 'enamel-mug': 'emug.png',
         'joggers': 'legpocket.png', 'sweatpants': 'legpocket.png', 'terry-shorts': 'legpocket.png'}
# extras token the Worker checks (PRODUCT_TYPES[type].extra)
TOKEN = {'mug': 'mug', 'framed-poster': 'poster', 'phone-case': 'case', 'cap': 'cap', 'tote-bag': 'tote', 'scarf': 'scarf', 'stole': 'stole',
         'bandana': 'bandana', 'headband': 'headband', 'scrunchie': 'scrunchie', 'bucket-hat': 'hat', 'beanie': 'beanie',
         'pet-bandana': 'petbandana', 'cushion': 'cushion', 'canvas': 'canvas', 'white-mug': 'wmug', 'steel-bottle': 'bottle', 'notebook': 'notebook',
         'trucker-cap': 'tcap', 'tumbler': 'tumbler', 'sipper': 'sipper', 'enamel-mug': 'emug',
         'joggers': 'legpocket', 'sweatpants': 'legpocket', 'terry-shorts': 'legpocket'}
SHORT = {'hoodie': 'hd', 'sweatshirt': 'sw', 'classic-tee': 'ct', 'mug': 'mg', 'framed-poster': 'fp', 'phone-case': 'pc', 'cap': 'cp', 'tote-bag': 'tb',
         'womens-tee': 'wt', 'crop-top': 'cr', 'crop-tank': 'ck', 'baby-tee': 'bt', 'cropped-hoodie': 'ch', 'scarf': 'sf', 'stole': 'st',
         'bandana': 'bd', 'headband': 'hb', 'scrunchie': 'sc', 'bucket-hat': 'bh', 'beanie': 'bn',
         'kids-tee': 'kt', 'kids-hoodie': 'kh', 'polo': 'po', 'full-sleeve-tee': 'fs', 'varsity': 'vj', 'womens-tank': 'tk', 'dog-tee': 'dg', 'pet-bandana': 'pb',
         'cushion': 'cu', 'canvas': 'cv', 'white-mug': 'wm', 'steel-bottle': 'sb', 'notebook': 'nb',
         'girls-tee': 'gt', 'romper': 'rp', 'acid-wash-tee': 'aw', 'trucker-cap': 'tc', 'tumbler': 'tu', 'sipper': 'sp', 'enamel-mug': 'em',
         'joggers': 'jg', 'sweatpants': 'pt', 'terry-shorts': 'ts'}
# garments that print the design's big art (print.png) as it is: shown by placing it in the photo's print area
GARMENTS = ('hoodie', 'sweatshirt', 'classic-tee', 'womens-tee', 'crop-top', 'crop-tank', 'baby-tee', 'cropped-hoodie',
            'kids-tee', 'kids-hoodie', 'polo', 'full-sleeve-tee', 'varsity', 'womens-tank', 'dog-tee', 'girls-tee', 'romper', 'acid-wash-tee')
AOP = ('scarf', 'stole', 'bandana', 'headband', 'scrunchie', 'pet-bandana', 'cushion')  # white-base sublimation: the print covers the whole item
HATS = ('cap', 'bucket-hat', 'beanie', 'trucker-cap')
# 7 Dec 2026: Qikink prints these on the pocket only; they carry a small emblem (pockets.py) and are listed only where designs.json names them
BOTTOMS = ('joggers', 'sweatpants', 'terry-shorts')
WEAR = ('womens-tee', 'crop-top', 'crop-tank', 'baby-tee', 'cropped-hoodie', 'scarf', 'stole', 'bandana', 'headband', 'scrunchie', 'bucket-hat', 'beanie')
ADULT_B = ('polo', 'full-sleeve-tee', 'varsity', 'womens-tank', 'dog-tee', 'pet-bandana', 'cushion', 'white-mug', 'steel-bottle', 'notebook', 'canvas',
           'acid-wash-tee', 'trucker-cap', 'tumbler', 'sipper', 'enamel-mug')  # batch C, 7 Dec 2026
KIDS = ('kids-tee', 'kids-hoodie', 'girls-tee', 'romper')  # only on gentle designs (designs.json lists them explicitly)
ALL = ['hoodie', 'sweatshirt', 'classic-tee', 'mug', 'framed-poster', 'phone-case', 'cap', 'tote-bag', *WEAR, *ADULT_B]
ALL = [t for t in ALL if t != 'beanie']  # 5 Dec 2026: the beanie is embroidery only; just the wordmark designs (beanies.py) list it
NIGHT = (14, 16, 30, 255)  # RoamWise night blue, behind transparent art on white-base all-over prints


def feather(img, frac=0.07):
    """Full-bleed painting -> RGBA whose edges fade out softly (no hard rectangle on the garment)."""
    img = img.convert('RGB')
    w, h = img.size
    m = Image.new('L', (w, h), 0)
    from PIL import ImageDraw
    p = int(min(w, h) * frac)
    ImageDraw.Draw(m).rounded_rectangle((p, p, w - p, h - p), radius=p, fill=255)
    m = m.filter(ImageFilter.GaussianBlur(p * 0.6))
    out = img.copy(); out.putalpha(m)
    return out


def cover(img, w, h, cx=0.5):
    """Scale to cover w x h and crop around horizontal centre cx (0..1)."""
    s = max(w / img.width, h / img.height)
    r = img.resize((max(w, round(img.width * s)), max(h, round(img.height * s))), Image.LANCZOS)
    x = min(max(0, round(r.width * cx - w / 2)), r.width - w)
    y = (r.height - h) // 2
    return r.crop((x, y, x + w, y + h))


def on(bg, art, w, h, margin=0.08, top=False):
    c = Image.new('RGBA', (w, h), bg)
    a = art.copy(); a.thumbnail((int(w * (1 - 2 * margin)), int(h * (1 - 2 * margin))), Image.LANCZOS)
    c.alpha_composite(a, ((w - a.width) // 2, int(h * margin) if top else (h - a.height) // 2))
    return c


def aop(painting, art, t, w, h, cx):
    """All-over print file: a painting fills the item (a tall stole repeats it, mirrored, so it reads as one
    pattern); transparent art sits on night blue, repeated along long thin items."""
    if painting is not None:
        if t == 'stole':
            tile = cover(painting, w, round(w * 1.3), cx).convert('RGB')
            out = Image.new('RGB', (w, h))
            for i, y in enumerate(range(0, h, tile.height)):
                out.paste(tile if i % 2 == 0 else tile.transpose(Image.FLIP_TOP_BOTTOM), (0, y))
            return out.convert('RGBA')
        return cover(painting, w, h, cx).convert('RGBA')
    c = Image.new('RGBA', (w, h), NIGHT)
    if t in ('stole', 'headband', 'scrunchie'):
        n = 3 if t == 'stole' else 4
        cell = (w, h // n) if t == 'stole' else (w // n, h)
        for i in range(n):
            tile = on((0, 0, 0, 0), art, cell[0], cell[1], margin=0.1)
            c.alpha_composite(tile, (0, i * cell[1]) if t == 'stole' else (i * cell[0], 0))
        return c
    return on(NIGHT, art, w, h, margin=0.12)


def fabric_mask(photo, box, holes=(), convex=False, poly=None):
    """0..1 mask of the item inside box. GrabCut, seeded with: outside the box = backdrop; inside = probably the
    item; pixels clearly brighter than any backdrop pixel = surely the item (GrabCut alone dropped the brightest,
    flattest patches: the cushion's corner, the scarf's tips); `holes` [x, y, r] = surely backdrop (a scarf loop)."""
    x, y, w, h = box
    if poly:  # hand-traced outline (blanks.json 'poly'), for photos GrabCut cannot separate from the backdrop
        fg = np.zeros((photo.height, photo.width), np.uint8)
        polys = poly if isinstance(poly[0][0], (list, tuple)) else [poly]  # one outline, or several (a scarf's loose tip)
        cv2.fillPoly(fg, [np.array(q, np.int32) for q in polys], 255)
        for hx, hy, hr in holes:
            cv2.circle(fg, (int(hx), int(hy)), int(hr), 0, -1)
        return cv2.GaussianBlur(fg[y:y + h, x:x + w], (5, 5), 0).astype(np.float32) / 255
    img = cv2.cvtColor(np.array(photo.convert('RGB')), cv2.COLOR_RGB2BGR)
    lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    border = np.concatenate([lum[:10].ravel(), lum[-10:].ravel(), lum[:, :10].ravel(), lum[:, -10:].ravel()])
    pad = 6
    mask = np.full(img.shape[:2], cv2.GC_BGD, np.uint8)
    y0, y1, x0, x1 = max(0, y - pad), min(img.shape[0], y + h + pad), max(0, x - pad), min(img.shape[1], x + w + pad)
    mask[y0:y1, x0:x1] = cv2.GC_PR_FGD
    sure = np.zeros_like(mask, bool)
    sure[y0:y1, x0:x1] = lum[y0:y1, x0:x1] > np.percentile(border, 99) + 6
    sure = cv2.erode(sure.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    mask[sure] = cv2.GC_FGD
    for hx, hy, hr in holes:
        cv2.circle(mask, (int(hx), int(hy)), int(hr), int(cv2.GC_BGD), -1)
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(img, mask, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)[y:y + h, x:x + w]
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg)
    if n > 1:  # keep the item, drop specks
        keep = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        fg = np.where(lab == keep, 255, 0).astype(np.uint8)
    cs, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if cs:  # flat items (cushion, bandana, headband): the item is its convex outline; others: fill enclosed gaps
        if convex:
            cv2.fillPoly(fg, [cv2.convexHull(max(cs, key=cv2.contourArea))], 255)
        else:
            cv2.drawContours(fg, cs, -1, 255, -1)
    for hx, hy, hr in holes:  # real openings stay empty
        cv2.circle(fg, (int(hx) - x, int(hy) - y), int(hr), 0, -1)
    return cv2.GaussianBlur(fg, (5, 5), 0).astype(np.float32) / 255


def place_on_fabric(photo, art, box, holes=(), convex=False, poly=None):
    """Art over a white all-over-print blank: only the fabric (brighter than the grey studio backdrop) takes the
    print, keeping the item's own outline, folds and shading."""
    x, y, w, h = box
    a = cover(art.convert('RGB'), w, h)
    crop = photo.crop((x, y, x + w, y + h)).convert('L')
    lum = np.array(crop).astype(np.float32)
    m = fabric_mask(photo, box, holes, convex, poly)
    # folds and shadows of the white fabric darken the print as they would in real life
    ref = float(np.percentile(lum[m > 0.5], 95)) if (m > 0.5).any() else 255.0
    shade = np.clip(np.array(crop.filter(ImageFilter.GaussianBlur(2))).astype(np.float32) / max(1.0, ref), 0.45, 1.05)
    arr = np.clip(np.array(a).astype(np.float32) * shade[:, :, None], 0, 255)
    base = np.array(photo.crop((x, y, x + w, y + h)).convert('RGB')).astype(np.float32)
    mix = base * (1 - m[:, :, None]) + arr * m[:, :, None]
    out = photo.copy()
    out.paste(Image.fromarray(mix.astype(np.uint8)), (x, y))
    return out


def garment_mask(photo, box):
    """0..1 mask of the garment inside the print box, or None when the box is not mostly one fabric colour (a mug
    with a handle, a patterned item). The garment colour is read from the middle of the box; anything clearly
    another colour (an arm or hair across the shirt, the backdrop beside a narrow body) takes no ink.
    7 Dec 2026, founder: "design was outflowing the tshirt"."""
    x, y, w, h = box
    crop = cv2.cvtColor(np.array(photo.crop((x, y, x + w, y + h)).convert('RGB')), cv2.COLOR_RGB2LAB).astype(np.float32)
    mid = crop[h // 4: 3 * h // 4, w // 4: 3 * w // 4].reshape(-1, 3)
    ref = np.median(mid, axis=0)
    # lightness may vary a lot across folds; colour (a, b) must stay close
    d = np.sqrt(((crop[:, :, 1] - ref[1]) ** 2 + (crop[:, :, 2] - ref[2]) ** 2) + (0.35 * (crop[:, :, 0] - ref[0])) ** 2)
    spread = float(np.percentile(np.sqrt(((mid[:, 1] - ref[1]) ** 2 + (mid[:, 2] - ref[2]) ** 2) + (0.35 * (mid[:, 0] - ref[0])) ** 2), 97))
    m = (d < max(14.0, spread * 1.6)).astype(np.uint8) * 255
    k = max(3, (min(w, h) // 60) | 1)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((k * 3, k * 3), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((k, k), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
    if n > 1:  # the fabric under the middle of the box, not a same-coloured thing elsewhere
        c = lab[h // 2, w // 2] or (1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA])))
        m = np.where(lab == c, 255, 0).astype(np.uint8)
    if m.mean() / 255 < 0.55:
        return None
    return cv2.GaussianBlur(m, (0, 0), max(1.0, k / 2)).astype(np.float32) / 255


def fabric_print(photo, a, box):
    """RGBA art `a` (already box-sized) printed INTO the fabric at `box`: it bends with the folds (displacement from
    the garment's own light), takes the folds' shadows and highlights at full strength, shows the weave, and never
    leaves the garment. 7 Dec 2026, founder: the print "looks like a pic placed over the tshirt"."""
    x, y, w, h = box
    lum = np.array(photo.crop((x, y, x + w, y + h)).convert('L')).astype(np.float32)
    soft = cv2.GaussianBlur(lum, (0, 0), max(2.0, min(w, h) / 90))
    broad = cv2.GaussianBlur(lum, (0, 0), max(8.0, min(w, h) / 6))
    # folds: where the cloth turns away from the light the print is pulled sideways a little, as real ink is
    gx, gy = cv2.Sobel(soft, cv2.CV_32F, 1, 0, ksize=5), cv2.Sobel(soft, cv2.CV_32F, 0, 1, ksize=5)
    g = max(1.0, float(np.percentile(np.hypot(gx, gy), 98)))
    amp = min(w, h) * 0.012
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    arr = cv2.remap(np.array(a), xx + np.clip(gx / g, -1, 1) * amp, yy + np.clip(gy / g, -1, 1) * amp, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0).astype(np.float32)
    # light: local fold shading relative to the cloth around it (works on black and on white garments)
    shade = np.clip((soft + 14) / (broad + 14), 0.55, 1.35)
    weave = np.clip((lum + 14) / (soft + 14), 0.9, 1.1)
    arr[:, :, :3] = np.clip(arr[:, :, :3] * (shade * weave)[:, :, None], 0, 255)
    arr[:, :, 3] *= 0.96  # ink sits in the cotton, not on top of it
    m = garment_mask(photo, box)
    if m is not None:
        arr[:, :, 3] *= m
    layer = Image.fromarray(arr.astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5))
    out = photo.copy()
    out.paste(layer, (x, y), layer)
    return out


def place(photo, art, box, cover_fit=True):
    """Art into the blank photo's print area with the photo's own light and folds."""
    x, y, w, h = box
    a = (cover(art.convert('RGBA'), w, h) if cover_fit else on((0, 0, 0, 0), art, w, h, margin=0)).convert('RGBA')
    return fabric_print(photo, a, (x, y, w, h))


def products(d, od, pr, pk, painting, badge):
    """Print file + photo mockup for every other product with a photographed blank. Returns the list made."""
    if not BLANKS.exists():
        return []
    cfg = json.loads(BLANKS.read_text())
    want = d.get('products', ALL)
    made = []
    cx = d.get('cx', 0.5)
    for t in want:
        b = cfg.get(t)
        if not b or not (SRC / '_blank' / b['file']).exists():
            continue
        photo = Image.open(SRC / '_blank' / b['file']).convert('RGB')
        if t in GARMENTS:
            view = place(photo, pr, b['box'], cover_fit=False)
            if pk is not None and b.get('front') and (SRC / '_blank' / b['front']['file']).exists():
                fr = place(Image.open(SRC / '_blank' / b['front']['file']).convert('RGB'), pk, b['front']['box'], cover_fit=False)
                view = listing(view, fr)
        else:
            w, h = SIZES[t]
            if t in HATS:
                # each cap carries its own design (a soft-edged patch of the painting, or the art itself), not the shared brand badge
                # beanie: embroidered wordmark, so the art itself fills the cuff panel (crop to the ink, not the tee canvas)
                art_only = pr.crop(pr.getbbox()) if t == 'beanie' and pr.getbbox() else pr
                if t == 'beanie' and b.get('thread') == 'dark':
                    art_only = dark_thread(art_only)  # Qikink's beanie comes in off-white and white only: stitch in dark thread
                f = feather(cover(painting, w, h, cx), frac=0.12) if painting is not None else on((0, 0, 0, 0), art_only, w, h, margin=0.04)
            elif t in BOTTOMS:
                f = on((0, 0, 0, 0), pr.crop(pr.getbbox()) if pr.getbbox() else pr, w, h, margin=0.02)
            elif t in AOP:
                f = aop(painting, pr, t, w, h, cx)
            elif painting is not None:
                f = cover(painting, w, h, cx).convert('RGBA') if t != 'tote-bag' else feather(cover(painting, w, h, cx))
            elif t == 'tote-bag':
                f = on((0, 0, 0, 0), pr, w, h, margin=0.04)
            else:
                bg = {'framed-poster': NIGHT, 'canvas': NIGHT, 'notebook': NIGHT, 'white-mug': (255, 255, 255, 255), 'steel-bottle': (0, 0, 0, 0),
                      'tumbler': NIGHT, 'sipper': NIGHT, 'enamel-mug': NIGHT}.get(t, (0, 0, 0, 255))
                f = on(bg, pr, w, h, margin=0.06 if t not in ('phone-case', 'steel-bottle', 'tumbler', 'sipper') else 0.03)
            (f.convert('RGB') if t in ('mug', 'framed-poster', 'phone-case', 'canvas', 'white-mug', 'notebook', 'tumbler', 'sipper', 'enamel-mug', *AOP) else f).save(od / FILES[t], optimize=True)
            view = place_on_fabric(photo, f, b['box'], b.get('holes', ()), b.get('convex', False), b.get('poly')) if t in AOP else place(photo, f, b['box'], cover_fit=t not in HATS and t not in BOTTOMS)
            for kx, ky, kw, kh in b.get('keep', []):  # parts of the blank that sit above the print (camera module)
                view.paste(photo.crop((kx, ky, kx + kw, ky + kh)), (kx, ky))
        view.convert('RGB').save(od / f'mockup-{SHORT[t]}.jpg', quality=88, optimize=True, progressive=True)
        made.append(t)
    return made


LIFESTYLE = SRC / 'lifestyle.json'


def lifestyle(od, pr, made):
    """The design on fictional models (lifestyle-<key>.jpg) for each lifestyle photo whose product it is sold on."""
    if not LIFESTYLE.exists():
        return []
    out = []
    for k, L in json.loads(LIFESTYLE.read_text()).items():
        if k == 'note' or L['needs'] not in made or not (SRC / '_blank/lifestyle' / L['file']).exists():
            continue
        photo = Image.open(SRC / '_blank/lifestyle' / L['file']).convert('RGB')
        if L['art'] == 'print':  # 'boxes': couples and squads wear the same design (matching sets)
            view = photo
            for box in L.get('boxes') or [L['box']]:
                view = place(view, pr, box, cover_fit=False)
        else:
            f = od / FILES['mug' if L['art'] == 'mug' else 'cap']
            if not f.exists():
                continue
            view = place(photo, Image.open(f).convert('RGBA'), L['box'], cover_fit=L['art'] == 'mug')
        view.save(od / f'lifestyle-{k}.jpg', quality=86, optimize=True, progressive=True)
        out.append(k)
    return out


def build(d):
    src = Image.open(SRC / d['src'])
    painting = src.convert('RGB') if d.get('kind') == 'painting' else None
    if painting is not None:
        x0, y0, x1, y1 = d['crop']
        src = feather(painting.crop((x0, y0, x1, y1)))
    box = d.get('pocket')
    # pocketFrom: take the badge from another sheet (cloud-engine art has no badge of its own); then the
    # box is in that sheet's pixels and nothing is blanked in this one.
    psrc = Image.open(SRC / d['pocketFrom']) if d.get('pocketFrom') else src
    art = src if painting is not None else main_art(src, d.get('keep', 'largest'), d.get('cutX'), hole=None if d.get('pocketFrom') else box)
    big, how = upscale_rgba(art)
    pr = fit(big, PRINT_W, PRINT_H)
    od = OUT / d['id']
    od.mkdir(parents=True, exist_ok=True)
    pr.save(od / 'print.png', optimize=True)
    res = {'id': d['id'], 'upscale': how, 'coverage': round(float((np.array(pr)[:, :, 3] > 20).mean()), 3)}
    badge = pk = None
    if box and not CHEST_BADGE:
        back = mockup(pr, 'back')
        back.save(od / 'back.jpg', quality=88, optimize=True, progressive=True)
        back.save(od / 'mockup.jpg', quality=88, optimize=True, progressive=True)
        res['back'] = True
    elif box:
        badge, _ = upscale_rgba(pocket_art(psrc, box))
        pk = pocket_canvas(badge)
        pk.save(od / 'pocket.png', optimize=True)
        back, front = mockup(pr, 'back'), mockup(pk, 'front')
        back.save(od / 'back.jpg', quality=88, optimize=True, progressive=True)
        front.save(od / 'front.jpg', quality=88, optimize=True, progressive=True)
        listing(back, front).save(od / 'mockup.jpg', quality=88, optimize=True, progressive=True)
        res['pocket'] = True
    else:
        mockup(pr).save(od / 'mockup.jpg', quality=88, optimize=True, progressive=True)
    made = products(d, od, pr, pk, painting, badge)
    looks = lifestyle(od, pr, made)
    (od / 'products.json').write_text(json.dumps({'badge': bool(res.get('pocket')), 'back': bool(box), 'products': made, 'short': [SHORT[t] for t in made],
                                                  'files': list(dict.fromkeys(FILES[t] for t in made if t in FILES)) + [f'mockup-{SHORT[t]}.jpg' for t in made],
                                                  'tokens': list(dict.fromkeys(TOKEN[t] for t in made if t in TOKEN)) + ['ph-' + SHORT[t] for t in made] + ['ls-' + k for k in looks]}))
    for k in looks:
        pj = json.loads((od / 'products.json').read_text()); pj['files'].append(f'lifestyle-{k}.jpg'); (od / 'products.json').write_text(json.dumps(pj))
    res['products'] = made
    res['lifestyle'] = looks
    print(d['id'], 'art', art.size, how, 'print coverage', round(res['coverage'] * 100, 1), '%', 'pocket' if box else '')
    return res


def dark_thread(img):
    """Light-on-dark wordmark -> dark thread for a light beanie: pale ink becomes charcoal, warm accents become geru red."""
    import numpy as np
    a = np.array(img.convert('RGBA')).astype(np.int16)
    r, g, bl = a[..., 0], a[..., 1], a[..., 2]
    pale = (np.minimum(np.minimum(r, g), bl) > 150)
    warm = ~pale & (r > 150) & (r - bl > 60)
    a[pale, :3] = (30, 27, 24)
    a[warm, :3] = (168, 52, 34)
    return Image.fromarray(a.astype(np.uint8), 'RGBA')


def _blank_files(entry):
    """Photo files one blanks.json entry points at (its own and any nested view's)."""
    out = []
    if isinstance(entry, dict):
        if isinstance(entry.get('file'), str):
            out.append(entry['file'])
        for v in entry.values():
            out += _blank_files(v)
    return out


def fingerprint(d, tooling):
    """Changes when the design entry, its art, its badge sheet, the tooling (this script, shared photos) or the blanks
    of the products this design is sold on change. A new photo for one product rebuilds only the designs that use it
    (8 Dec 2026: before this, any blank change rebuilt all 155 designs, a three-hour run that held back new designs)."""
    import hashlib
    h = hashlib.sha256(tooling.encode())
    blanks = json.loads((SRC / 'blanks.json').read_text())
    for t in sorted(set(d.get('products') or ALL)):
        e = blanks.get(t)
        if e is None:
            continue
        h.update(t.encode()); h.update(json.dumps(e, sort_keys=True).encode())
        for f in _blank_files(e):
            if (SRC / '_blank' / f).is_file():
                h.update(hashlib.sha256((SRC / '_blank' / f).read_bytes()).digest())
    h.update(json.dumps(d, sort_keys=True).encode())
    for f in (d.get('src'), d.get('pocketFrom')):
        if f and (SRC / f).exists():
            h.update(hashlib.sha256((SRC / f).read_bytes()).digest())
    return h.hexdigest()[:20]


def tooling_hash():
    import hashlib
    h = hashlib.sha256(Path(__file__).read_bytes())
    blanks = json.loads((SRC / 'blanks.json').read_text())
    per_product = {f for e in blanks.values() for f in _blank_files(e)}  # these are hashed per design, in fingerprint()
    for f in sorted((SRC / '_blank').rglob('*')) + [SRC / 'lifestyle.json']:
        if f.is_file() and not (f.parent.name == '_blank' and f.name in per_product):
            h.update(f.name.encode()); h.update(hashlib.sha256(f.read_bytes()).digest())
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only')
    ap.add_argument('--manifest', help='JSON {id: fingerprint} of what is already published; only changed designs are built')
    ap.add_argument('--built', default='build/curated-built.json', help='writes the ids built this run + the new manifest')
    a = ap.parse_args()
    cfg = json.loads((SRC / 'designs.json').read_text())
    old = {}
    if a.manifest and Path(a.manifest).exists():
        try:
            old = json.loads(Path(a.manifest).read_text())
        except Exception:  # noqa: BLE001 — a broken manifest just means "build everything"
            old = {}
    tool = tooling_hash()
    todo, new = [], dict(old)
    for d in cfg['designs']:
        if a.only and d['id'] != a.only:
            continue
        if d.get('status') == 'hidden':
            new.pop(d['id'], None)
            continue
        fp = fingerprint(d, tool)
        if old.get(d['id']) == fp and not a.only:
            continue
        todo.append(d); new[d['id']] = fp
    print(f'{len(todo)} of {len(cfg["designs"])} designs changed; building those', flush=True)
    import os
    from concurrent.futures import ProcessPoolExecutor
    workers = max(1, min(4, os.cpu_count() or 1, len(todo)))
    if workers > 1:
        with ProcessPoolExecutor(workers) as ex:  # designs are independent; ~4x faster on a 4-core runner
            res = list(ex.map(build, todo))
    else:
        res = [build(d) for d in todo]
    Path(a.built).parent.mkdir(parents=True, exist_ok=True)
    Path(a.built).write_text(json.dumps({'built': [d['id'] for d in todo], 'manifest': new}))
    print(json.dumps(res))


if __name__ == '__main__':
    main()
