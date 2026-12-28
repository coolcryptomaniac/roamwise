#!/usr/bin/env python3
"""Export RoamWise's locked ChatGPT v1.1.1 icon without redrawing the artwork.
Run from any directory: python tools/brand/export_icons.py
Requires Pillow. The submitted connector PNG is deliberately never rewritten.
"""
from pathlib import Path
import hashlib
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "assets/img/roamwise-connector-icon-256.png"
EXPECTED = "c69b2daf0a8147c98926b0359cf41bfd864aaae94a6e134a581230d1161b5433"
NAVY = (7, 9, 15, 255)
LANCZOS = Image.Resampling.LANCZOS
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == EXPECTED, "Connector artwork changed; do not regenerate silently"
source = Image.open(SOURCE).convert("RGBA")
assert source.size == (256, 256)
# The published logo includes dark square corners. Trace the outer edge just
# outside its golden border, leaving all artwork within the border untouched.
scale = 8
mask = Image.new("L", (256*scale, 256*scale))
ImageDraw.Draw(mask).rounded_rectangle((0, 5*scale, 248*scale-1, 254*scale-1), radius=72*scale, fill=255)
source.putalpha(mask.resize((256, 256), LANCZOS))

def png(im, path):
    dst = ROOT / path
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, optimize=True)

def icon(n):
    return source.resize((n, n), LANCZOS)

def center(n, side, background=NAVY):
    out = Image.new("RGBA", (n, n), background)
    out.alpha_composite(icon(side), ((n-side)//2, (n-side)//2))
    return out

for n in (16, 32, 48, 64, 72, 96, 128, 144, 152, 176, 180, 192, 256, 384, 512, 768, 1024):
    png(icon(n), f"icons/icon-{n}.png")
png(icon(1536), "icons/app-icon-source.png")
png(icon(180), "icons/apple-touch-icon.png")
png(icon(32), "icons/favicon-32.png")
png(icon(512), "icon-512.png")
icon(256).save(ROOT / "favicon.ico", sizes=[(n,n) for n in (16,32,48,64,128,256)])
icon(176).save(ROOT / "assets/img/roamwise-logo-176.webp", lossless=True, method=6)
assert (ROOT/"assets/img/roamwise-logo-176.webp").stat().st_size < 40000, "Keep the shared logo compact"
png(icon(176), "assets/email/roamwise-logo.png")
png(icon(199), "certificates/engine/assets/logo.png")
# Full-bleed navy backing for surfaces that apply their own mask. The gold
# outline is part of the logomark, not an artificial outer platform mask.
png(center(512, 416), "icons/play-store-icon-512.png")
png(center(512, 288), "icons/icon-maskable-512.png")
center(1024, 944).convert("RGB").save(ROOT / "assets/img/roamwise-share-20261217.jpg", quality=92, optimize=True)
# The adaptive foreground is within the 66/108 safe region, with extra
# room for round masks. Older splash screens crop a square to fit the device.
png(center(1024, 960), "icons/android/icon-only.png")
png(center(1024, 960), "icons/android/icon.png")
png(center(1024, 560, (0,0,0,0)), "icons/android/icon-foreground.png")
png(Image.new("RGBA", (1024,1024), NAVY), "icons/android/icon-background.png")
png(center(2732, 620), "icons/android/splash.png")
png(center(2732, 620), "icons/android/splash-dark.png")
# Verify all outputs before publishing.
assert Image.open(ROOT/"icons/icon-256.png").getpixel((0,0))[3] == 0
assert Image.open(ROOT/"icons/icon-256.png").getpixel((128,128))[3] == 255
store = ROOT / "icons/play-store-icon-512.png"
assert Image.open(store).mode == "RGBA" and Image.open(store).size == (512,512)
assert store.stat().st_size < 1024*1024
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == EXPECTED
