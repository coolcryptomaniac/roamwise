#!/usr/bin/env python3
"""Mug and framed-poster versions of a shop-engine design, made from its transparent print.png.
 - mug.png    2700x1050 (9 x 3.5 in @300 dpi) on black, for Qikink's black 11 oz mug: art centred, so it
              faces the drinker on both sides of the handle-free wrap.
 - poster.png 3508x4961 (A3 @300 dpi) on deep night blue, for the black-framed A3 poster.
 - mug-mockup.jpg / poster-mockup.jpg  honest flat previews drawn in code.
Modes:
  extras.py --dir build/shop-engine/<design>      make files next to an existing print.png (new designs)
  extras.py --backfill --out build/extras [--limit 200]   existing D1 designs without extras: download
              print.png from R2, make the files, upload them and write extras-updates.sql (needs wrangler)."""
import argparse, json, pathlib, subprocess, sys

BUCKET, DB = 'roamwise-media', 'roamwise-db'
MUG = (2700, 1050)
POSTER = (3508, 4961)
NIGHT = (14, 16, 30, 255)


def make(print_png, out):
    from PIL import Image, ImageDraw, ImageFilter
    art = Image.open(print_png).convert('RGBA')
    bbox = art.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox() or (0, 0, art.width, art.height)
    art = art.crop(bbox)
    out = pathlib.Path(out)
    # mug: art fits a 960 px tall band, centred
    mug = Image.new('RGBA', MUG, (0, 0, 0, 255))
    a = art.copy(); a.thumbnail((MUG[0] - 300, MUG[1] - 90), Image.LANCZOS)
    mug.alpha_composite(a, ((MUG[0] - a.width) // 2, (MUG[1] - a.height) // 2))
    mug.convert('RGB').save(out / 'mug.png', dpi=(300, 300), optimize=True)
    # poster: art on night blue with a soft glow, 9% margins
    poster = Image.new('RGBA', POSTER, NIGHT)
    glow = Image.new('L', POSTER, 0); d = ImageDraw.Draw(glow)
    d.ellipse((POSTER[0] * 0.08, POSTER[1] * 0.18, POSTER[0] * 0.92, POSTER[1] * 0.78), fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(260))
    poster.paste((60, 48, 110, 255), mask=glow)
    a = art.copy(); a.thumbnail((int(POSTER[0] * 0.82), int(POSTER[1] * 0.82)), Image.LANCZOS)
    poster.alpha_composite(a, ((POSTER[0] - a.width) // 2, (POSTER[1] - a.height) // 2))
    poster.convert('RGB').save(out / 'poster.png', dpi=(300, 300), optimize=True)
    # mockups
    bg = Image.new('RGB', (1600, 1200), (232, 228, 222)); d = ImageDraw.Draw(bg)
    d.rounded_rectangle((330, 300, 1150, 1000), 60, fill=(0, 0, 0))
    d.arc((1050, 450, 1400, 850), -90, 90, fill=(0, 0, 0), width=70)
    m = Image.open(out / 'mug.png'); m.thumbnail((800, 640)); bg.paste(m, (740 - m.width // 2, 650 - m.height // 2))
    bg.save(out / 'mug-mockup.jpg', quality=88)
    bg = Image.new('RGB', (1400, 1800), (232, 228, 222)); d = ImageDraw.Draw(bg)
    d.rectangle((210, 150, 1190, 1530), fill=(18, 18, 20))
    p = Image.open(out / 'poster.png'); p.thumbnail((900, 1300)); bg.paste(p, (700 - p.width // 2, 840 - p.height // 2))
    bg.save(out / 'poster-mockup.jpg', quality=88)
    return 'mug,poster'


FILES = (('mug.png', 'image/png'), ('poster.png', 'image/png'), ('mug-mockup.jpg', 'image/jpeg'), ('poster-mockup.jpg', 'image/jpeg'))


def upload(design_id, folder):
    for name, ctype in FILES:
        subprocess.run(['wrangler', 'r2', 'object', 'put', f'{BUCKET}/shop/designs/{design_id}/{name}', '--remote',
                        '--file', str(pathlib.Path(folder) / name), '--content-type', ctype,
                        '--cache-control', 'public, max-age=31536000, immutable'], check=True, capture_output=True)


def backfill(a):
    out = subprocess.run(['wrangler', 'd1', 'execute', DB, '--remote', '--json', '--command',
                          "SELECT id FROM shop_designs WHERE extras = '' AND status IN ('review','live') "
                          f"AND json_extract(qc_json, '$.passed') = 1 ORDER BY created_at LIMIT {int(a.limit)}"],
                         check=True, capture_output=True, text=True).stdout
    data = json.loads(out); rows = (data[0] if isinstance(data, list) else data).get('results', [])
    sql = []
    for r in rows:
        did = r['id']; folder = pathlib.Path(a.out) / did; folder.mkdir(parents=True, exist_ok=True)
        try:
            subprocess.run(['wrangler', 'r2', 'object', 'get', f'{BUCKET}/shop/designs/{did}/print.png', '--remote',
                            '--file', str(folder / 'print.png')], check=True, capture_output=True)
            extras = make(folder / 'print.png', folder)
            upload(did, folder)
            sql.append(f"UPDATE shop_designs SET extras = '{extras}' WHERE id = '{did}';")
            print('extras', did)
        except Exception as e:  # one bad design must not stop the batch
            print('skip', did, str(e)[:120])
    (pathlib.Path(a.out) / 'extras-updates.sql').write_text('\n'.join(sql) + '\n')
    print('backfilled', len(sql), 'of', len(rows))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dir'); ap.add_argument('--backfill', action='store_true')
    ap.add_argument('--out', default='build/extras'); ap.add_argument('--limit', type=int, default=200)
    a = ap.parse_args()
    if a.backfill:
        pathlib.Path(a.out).mkdir(parents=True, exist_ok=True); backfill(a); return 0
    print(make(pathlib.Path(a.dir) / 'print.png', a.dir)); return 0


if __name__ == '__main__':
    sys.exit(main())
