#!/usr/bin/env python3
"""One-off: makes shop/curated-src/_blank/tee-black-back.png (back view) from the front tee photo by filling the
front neck opening with the garment's own fabric texture and drawing a back neckline rib. Run from the repo root."""
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
im = Image.open('shop/curated-src/_blank/tee-black-front.png').convert('RGB')
a = np.array(im).astype(np.float32)
H, W = a.shape[:2]
yy, xx = np.mgrid[0:H, 0:W]
cx = 253.0
# whole front collar (opening + rib): ellipse
out = ((xx - cx) / 100.0) ** 2 + ((yy + 4) / 102.0) ** 2 <= 1.0
# keep the grey background above the shoulders: only replace pixels that are garment-dark or inside the opening
src = np.roll(a, 150, axis=0)          # fabric from lower chest, same x
ring = (((xx - cx) / 112.0) ** 2 + ((yy + 4) / 114.0) ** 2 <= 1.0) & ~(((xx - cx) / 100.0) ** 2 + ((yy + 4) / 102.0) ** 2 <= 1.0)
import cv2
low = cv2.GaussianBlur(src, (0, 0), 18)
src = src - low + a[ring].mean(axis=0)
mask = Image.fromarray((out * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4))
m = np.array(mask).astype(np.float32)[:, :, None] / 255
b = a * (1 - m) + src * m
# back neckline: a shallow rib band hugging the top edge
img = Image.fromarray(np.clip(b, 0, 255).astype(np.uint8))
ov = Image.new('RGBA', img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
def ytop(x): return 6 * (1 - ((x - cx) / 92.0) ** 2)
pts_top = [(x, 0) for x in range(161, 346)]
pts_bot = [(x, ytop(x) + 13) for x in range(345, 160, -1)]
d.polygon(pts_top + pts_bot, fill=(20, 20, 20, 235))
d.line([(x, ytop(x) + 13) for x in range(161, 346)], fill=(58, 58, 58, 255), width=2)  # rib seam highlight
d.line([(x, ytop(x) + 16) for x in range(163, 344)], fill=(8, 8, 8, 200), width=2)     # shadow under the rib
d.line([(x, ytop(x) + 9) for x in range(166, 341)], fill=(40, 40, 40, 180), width=1)   # stitch
ov = ov.filter(ImageFilter.GaussianBlur(0.6))
img.paste(ov, (0, 0), ov)
img.save('shop/curated-src/_blank/tee-black-back.png', optimize=True)
img.crop((100, 0, 410, 200)).resize((620, 400)).save('/tmp/backneck.png')
img.save('/tmp/backfull.png')
