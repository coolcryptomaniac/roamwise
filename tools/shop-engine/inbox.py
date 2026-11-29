#!/usr/bin/env python3
"""Art inbox -> shop-engine designs. Reads 'new' rows of D1 shop_art_inbox (uploaded at /shop/art/, e.g.
ChatGPT art), downloads each image from R2, runs it through the engine's pipeline (upscale, black key-out,
title typography, QC, mockup) and writes build/shop-engine/<design>/ for publish.py. Then marks each inbox
row made/rejected. Needs wrangler 4 + CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID.
Usage: inbox.py --out build/shop-engine [--limit 40]"""
import argparse, json, pathlib, re, subprocess, sys, types

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import design  # noqa: E402

BUCKET, DB = 'roamwise-media', 'roamwise-db'
ID = re.compile(r'^art-\d{8}-[a-f0-9]{6}$')


def d1(sql):
    out = subprocess.run(['wrangler', 'd1', 'execute', DB, '--remote', '--json', '--command', sql],
                         check=True, capture_output=True, text=True).stdout
    data = json.loads(out)
    return (data[0] if isinstance(data, list) else data).get('results', [])


def q(v):
    return "'" + str(v).replace("'", "''") + "'"


def slug(t):
    return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')[:24] or 'art'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='build/shop-engine')
    ap.add_argument('--limit', type=int, default=40)
    ap.add_argument('--rows', help='JSON file of rows instead of D1 (tests)')
    ap.add_argument('--images', help='folder with <id> image files instead of R2 (tests)')
    ap.add_argument('--date', default=design.ist_today())
    ap.add_argument('--media-base', default='https://roamwise-api.founder-f53.workers.dev/media/r2')
    a = ap.parse_args()
    rows = json.loads(pathlib.Path(a.rows).read_text()) if a.rows else d1(
        "SELECT id, r2_key, title, tagline, product_type, collection, placement, source FROM shop_art_inbox "
        f"WHERE status = 'new' ORDER BY created_at LIMIT {int(a.limit)}")
    if not rows:
        print('art inbox empty'); return 0
    fdir = design.fonts()
    tmp = pathlib.Path(a.out) / '_inbox'; tmp.mkdir(parents=True, exist_ok=True)
    updates = []
    for r in rows:
        if not ID.match(str(r.get('id', ''))) or r.get('product_type') not in ('oversized-tee', 'hoodie', 'tote', 'sweatshirt', 'classic-tee'):
            continue
        img = (pathlib.Path(a.images) / r['id']) if a.images else tmp / r['id']
        if not a.images:
            subprocess.run(['wrangler', 'r2', 'object', 'get', f"{BUCKET}/{r['r2_key']}", '--remote', '--file', str(img)], check=True)
        design_id = 'auto-' + a.date.replace('-', '') + '-' + slug(r['title']) + '-' + r['id'][-4:]
        theme = {'key': r['id'], 'inbox': True, 'design_id': design_id, 'title': r['title'], 'tagline': r.get('tagline') or '',
                 'collection': r.get('collection') or 'kumaon', 'type': r['product_type'], 'placement': r.get('placement') or 'back',
                 'text': r['title'].upper(), 'art': 'uploaded', 'source': (r.get('source') or 'upload') + ' art'}
        args = types.SimpleNamespace(out=a.out, art=str(img), tries=1, date=a.date, media_base=a.media_base)
        note = ''
        try:
            design.make_one(theme, args, fdir, 0)
            row = json.loads((pathlib.Path(a.out) / design_id / 'design.json').read_text())
            rep = json.loads(row['qc_json'])
            ok = rep.get('passed') is True
            if not ok:
                note = 'failed: ' + ', '.join(k for k, v in rep['checks'].items() if not v)
        except SystemExit as e:
            ok, note = False, str(e.code)[:120]
        except Exception as e:  # a broken image must not stop the batch
            ok, note = False, ('error: ' + str(e))[:120]
        status = 'made' if ok else 'rejected'
        print(r['id'], status, design_id if ok else note)
        updates.append(f"UPDATE shop_art_inbox SET status = {q(status)}, design_id = {q(design_id) if ok else 'NULL'}, "
                       f"note = {q(note)}, done_at = datetime('now') WHERE id = {q(r['id'])};")
    (pathlib.Path(a.out) / 'inbox-updates.sql').write_text('\n'.join(updates) + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
