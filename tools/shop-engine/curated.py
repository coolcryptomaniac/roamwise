#!/usr/bin/env python3
"""Curated designs: founder-made art (ChatGPT or similar, already transparent) -> print file + photo mockup.

For every entry in shop/curated-src/designs.json:
  1. keep the main artwork (largest connected shape; 'all' keeps every shape; cutX drops side stickers),
  2. trim, 4x upscale (FSRCNN, same as the engine), fit into 3600x4200 px (12x14 in @300 dpi) transparent PNG,
  3. composite it on the photographed black oversized tee (shop/curated-src/_blank/tee-black-front.png)
     with fabric shading, so the listing shows the real garment it is printed on.
Writes shop/curated/<id>/{print.png, mockup.jpg}. Served by GitHub Pages at https://roamwise.co.in/shop/curated/...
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


def main_art(img, keep, cut_x=None):
    a = np.array(img.convert('RGBA'))
    if cut_x:
        a[:, cut_x:, 3] = 0
    m = (a[:, :, 3] > 20).astype(np.uint8)
    if keep != 'all':
        md = cv2.dilate(m, np.ones((9, 9), np.uint8))
        k, lab, st, _ = cv2.connectedComponentsWithStats(md)
        if k > 1:
            big = 1 + int(np.argmax(st[1:, 4]))
            a[:, :, 3] = np.where(lab == big, a[:, :, 3], 0)
    out = Image.fromarray(a)
    return out.crop(out.getbbox())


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


def mockup(print_png):
    tee = Image.open(SRC / '_blank/tee-black-front.png').convert('RGB')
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


def build(d):
    src = Image.open(SRC / d['src'])
    art = main_art(src, d.get('keep', 'largest'), d.get('cutX'))
    big, how = upscale_rgba(art)
    pr = fit(big, PRINT_W, PRINT_H)
    od = OUT / d['id']
    od.mkdir(parents=True, exist_ok=True)
    pr.save(od / 'print.png', optimize=True)
    mockup(pr).save(od / 'mockup.jpg', quality=88, optimize=True, progressive=True)
    cover = (np.array(pr)[:, :, 3] > 20).mean()
    print(d['id'], 'art', art.size, how, 'print coverage', round(float(cover) * 100, 1), '%')
    return {'id': d['id'], 'upscale': how, 'coverage': round(float(cover), 3)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only')
    a = ap.parse_args()
    cfg = json.loads((SRC / 'designs.json').read_text())
    res = [build(d) for d in cfg['designs'] if not a.only or d['id'] == a.only]
    print(json.dumps(res))


if __name__ == '__main__':
    main()
