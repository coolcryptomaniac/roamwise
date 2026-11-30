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
Only the oversized tee is listed for these designs (the one garment with a real photo template).
usage: python3 tools/shop-engine/curated.py [--only ID]"""
import argparse, json, pathlib, sys
import numpy as np, cv2
from PIL import Image, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
SRC, OUT = ROOT / 'shop/curated-src', ROOT / 'shop/curated'
PRINT_W, PRINT_H = 3600, 4200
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
    art = print_png.resize((w, h), Image.LANCZOS)
    # fabric shading: modulate the print by the garment's own light/fold pattern
    shade = np.array(tee.crop((x, y, x + w, y + h)).convert('L').filter(ImageFilter.GaussianBlur(3))).astype(np.float32)
    shade = 0.82 + 0.18 * (shade - shade.min()) / max(1.0, shade.max() - shade.min())
    a = np.array(art).astype(np.float32)
    a[:, :, :3] *= shade[:, :, None]
    a[:, :, 3] *= 0.97  # ink sits in the cotton
    tex = np.random.default_rng(7).normal(0, 4, a.shape[:2])[:, :, None]
    a[:, :, :3] = np.clip(a[:, :, :3] + tex, 0, 255)
    art = Image.fromarray(a.astype(np.uint8))
    tee.paste(art, (x, y), art)
    return tee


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


def build(d):
    src = Image.open(SRC / d['src'])
    box = d.get('pocket')
    # pocketFrom: take the badge from another sheet (cloud-engine art has no badge of its own); then the
    # box is in that sheet's pixels and nothing is blanked in this one.
    psrc = Image.open(SRC / d['pocketFrom']) if d.get('pocketFrom') else src
    art = main_art(src, d.get('keep', 'largest'), d.get('cutX'), hole=None if d.get('pocketFrom') else box)
    big, how = upscale_rgba(art)
    pr = fit(big, PRINT_W, PRINT_H)
    od = OUT / d['id']
    od.mkdir(parents=True, exist_ok=True)
    pr.save(od / 'print.png', optimize=True)
    res = {'id': d['id'], 'upscale': how, 'coverage': round(float((np.array(pr)[:, :, 3] > 20).mean()), 3)}
    if box:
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
    print(d['id'], 'art', art.size, how, 'print coverage', round(res['coverage'] * 100, 1), '%', 'pocket' if box else '')
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only')
    a = ap.parse_args()
    cfg = json.loads((SRC / 'designs.json').read_text())
    res = [build(d) for d in cfg['designs'] if not a.only or d['id'] == a.only]
    print(json.dumps(res))


if __name__ == '__main__':
    main()
