#!/usr/bin/env python3
"""Drop a ChatGPT-generated backdrop into Mandir Vision.

  python3 tools/mandir-ai/ingest.py hill ~/Downloads/chatgpt-hill.png [--arc 200] [--note "dawn, v2"]

Validates the image (landscape, >= 1024 px wide), resizes to 1600 px, writes
features/digital-bhakti/mandir/assets/<style>/plate.webp, records provenance in assets/plates.json,
then rebuilds profiles.mjs so the engine uses it. No network, no paid API.
"""
import argparse, json, datetime
from pathlib import Path
from PIL import Image
import build_assets as B

STYLES = ['hill', 'himalayan', 'nagara', 'cave', 'dravida', 'home']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('style', choices=STYLES)
    ap.add_argument('image')
    ap.add_argument('--arc', type=int, default=None, help='degrees of backdrop around the viewer (60-300)')
    ap.add_argument('--note', default='')
    a = ap.parse_args()
    img = Image.open(a.image).convert('RGB')
    if img.width < 1024 or img.width < img.height:
        raise SystemExit('Need a landscape image at least 1024 px wide (ChatGPT: ask for 1536x1024).')
    arc = a.arc or {'hill': 200, 'himalayan': 230, 'nagara': 110}.get(a.style, 160)
    if not 60 <= arc <= 300:
        raise SystemExit('--arc must be 60-300')
    img = img.resize((B.PLATE_W, int(img.height * B.PLATE_W / img.width)), Image.LANCZOS)
    out = B.OUT / a.style / 'plate.webp'
    for q in (72, 62, 52, 42):  # step quality down until the plate fits the download budget
        size = B.save(img, out, q)
        if size < B.BUDGET['plate']:
            break
    else:
        out.unlink(); raise SystemExit(f'plate still too large ({size} bytes); use a less noisy image')
    log = B.OUT / 'plates.json'
    data = json.loads(log.read_text()) if log.exists() else {}
    data[a.style] = {'arc': arc, 'source': 'AI-generated with ChatGPT image generation (RoamWise account)',
                     'date': datetime.date.today().isoformat(), 'note': a.note[:120], 'file': Path(a.image).name}
    log.write_text(json.dumps(data, indent=1, ensure_ascii=False) + '\n')
    B.build()
    print(f'{a.style}: plate.webp {size // 1024} KB, arc {arc}°. Reload /bhakti/ to see it.')


if __name__ == '__main__':
    main()
