#!/usr/bin/env python3
"""Cloud art engine: poster-style tee art made entirely in the cloud (GitHub Actions + the RoamWise Worker's
free-tier Workers AI binding). No Mac, no ChatGPT step.

For each item in shop/engine/cloud-art-queue.json (or --only KEY):
  1. ask the Worker bridge (POST /shop/engine/art, one-time nonce in the private R2 bucket) for a full
     back-print poster on pure black, in the founder's KumAIonyX style (FLUX.2 dev with style references;
     Lucid Origin as a second opinion),
  2. key out the black background, check the title by OCR and the shape (coverage, brightness),
  3. save <out>/<key>/<model>-<seed>.{png,jpg} plus report.json.
Stops at the first quota error (Workers AI daily free allocation is shared with Ailon Tusk) and reports how
many images it made. Nothing is listed for sale here: picked art is copied to shop/curated-src by a reviewer.
usage: cloud-art.py --out build/cloud-art [--only KEY] [--models flux-2-dev,lucid-origin] [--max 8] [--seeds 1]
"""
import argparse, base64, io, json, os, pathlib, re, subprocess, sys, urllib.request, uuid

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import design  # key_black, ocr helpers, upscale

QUEUE = ROOT / 'shop/engine/cloud-art-queue.json'
API = os.environ.get('SHOP_API', 'https://roamwise-api.founder-f53.workers.dev').rstrip('/')
W, H = 1024, 1280

PROMPT = ('Premium streetwear back-print T-shirt graphic: one centred vertical poster illustration on a PURE SOLID BLACK '
          'background (#000000), isolated, no T-shirt, no mockup, no frame, no border, no watermark. '
          'Cinematic dark anime-inspired digital painting with crisp ink outlines, high contrast, glowing red and white highlights, '
          'rich detail, edges fading into the black. {style}Scene: {scene}. '
          'Below the illustration, huge bold brush-stroke title lettering that reads exactly "{title}", correctly spelled, '
          'nothing else written anywhere. Original artwork: no real brand, logo, franchise or existing character.')
STYLE_REF = 'Match the illustration style, colour grading and lettering energy of the reference image, but draw a completely NEW scene. '


def bridge(prompt, seed, model, refs):
    nonce = uuid.uuid4().hex + uuid.uuid4().hex
    nf = ROOT / 'build/nonce.txt'; nf.parent.mkdir(parents=True, exist_ok=True); nf.write_text('1')
    subprocess.run(['wrangler', 'r2', 'object', 'put', 'roamwise-records/shop-engine/nonce/' + nonce, '--remote', '--file', str(nf)],
                   check=True, capture_output=True, timeout=120)
    body = {'nonce': nonce, 'prompt': prompt, 'seed': seed, 'model': model, 'width': W, 'height': H}
    if model == 'flux-2-dev' and refs:
        body['refs'] = refs
    req = urllib.request.Request(API + '/shop/engine/art', data=json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'User-Agent': 'RoamWise-CloudArt/1.0 (+https://roamwise.co.in)'})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            d = json.loads(r.read())
        return base64.b64decode(d['image']), d.get('model'), None
    except urllib.error.HTTPError as e:
        return None, None, f'{e.code} {e.read()[:300].decode(errors="replace")}'


QUOTA = re.compile(r'4006|quota|allocation|limit|neuron', re.I)


def title_score(img, title):
    """Brush lettering defeats plain OCR, so: threshold the bright strokes, invert, OCR, then fuzzy-match each
    title word. Informational only (0..1): the reviewer reads the title before anything is listed."""
    import difflib
    from PIL import ImageOps
    g = img.convert('L').point(lambda v: 255 if v > 150 else 0)
    g = ImageOps.invert(g).resize((img.width // 2, img.height // 2))
    try:
        txt = subprocess.run(['tesseract', '-', '-', '--psm', '11'], input=design._png(g), capture_output=True, timeout=90).stdout.decode()
    except Exception:  # noqa: BLE001
        return None, []
    toks = [t.upper() for t in re.findall(r'[A-Za-z]{3,}', txt)]
    want = re.findall(r'[A-Z]{3,}', title.upper())
    best = [max((difflib.SequenceMatcher(None, w, t).ratio() for t in toks), default=0) for w in want]
    return round(sum(best) / max(1, len(best)), 2), toks[:12]


def check(img, title):
    cut = design.key_black(img)
    a = cut.getchannel('A').resize((160, 200))
    px = list(design._pixels(a))
    coverage = sum(1 for v in px if v > 40) / len(px)
    score, toks = title_score(img, title)
    # border must be black (a frame, a garment or art cut off by the canvas edge would show here)
    rgb = img.convert('L')
    border = [rgb.getpixel((x, y)) for x in range(0, img.width, 16) for y in (2, img.height - 3)] + \
             [rgb.getpixel((x, y)) for y in range(0, img.height, 16) for x in (2, img.width - 3)]
    edge_dark = sum(1 for v in border if v < 30) / len(border)
    checks = {'coverage': 0.18 <= coverage <= 0.85, 'black_edges': edge_dark >= 0.9}
    return cut, {'passed': all(checks.values()), 'checks': checks, 'title_score': score, 'coverage': round(coverage, 3),
                 'edge_dark': round(edge_dark, 3), 'ocr': toks}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='build/cloud-art')
    ap.add_argument('--only')
    ap.add_argument('--models', default='flux-2-dev,lucid-origin')
    ap.add_argument('--max', type=int, default=8, help='most AI images this run (shared free quota)')
    ap.add_argument('--seeds', type=int, default=1)
    a = ap.parse_args()
    from PIL import Image
    items = json.loads(QUEUE.read_text())['items']
    if a.only:
        keys = set(a.only.split(','))
        items = [i for i in items if i['key'] in keys]
    else:
        items = [i for i in items if i.get('status') != 'listed']  # already picked and on sale
    out = ROOT / a.out; out.mkdir(parents=True, exist_ok=True)
    report, used, stop = [], 0, None
    for it in items:
        for model in a.models.split(','):
            for s in range(a.seeds):
                if used >= a.max or stop:
                    break
                seed = 7000 + s * 97 + len(it['key'])
                prompt = PROMPT.format(style=STYLE_REF if model == 'flux-2-dev' and it.get('refs') else '',
                                       scene=it['scene'], title=it['title'])
                raw, got_model, err = bridge(prompt, seed, model, it.get('refs') or [])
                used += 1
                if err:
                    print(it['key'], model, 'FAILED', err, file=sys.stderr)
                    report.append({'key': it['key'], 'model': model, 'seed': seed, 'error': err})
                    if QUOTA.search(err):
                        stop = 'quota: ' + err[:120]
                    continue
                img = Image.open(io.BytesIO(raw)).convert('RGB')
                d = out / it['key']; d.mkdir(exist_ok=True)
                name = f'{got_model}-{seed}'
                img.save(d / f'{name}.jpg', quality=92)
                cut, q = check(img, it['title'])
                cut.save(d / f'{name}.png', optimize=True)
                report.append({'key': it['key'], 'title': it['title'], 'model': got_model, 'seed': seed, 'file': f'{it["key"]}/{name}.png', **q})
                print(it['key'], got_model, seed, 'QC', 'pass' if q['passed'] else 'FAIL', q['checks'], 'title', q['title_score'], q['ocr'])
    (out / 'report.json').write_text(json.dumps({'images': used, 'stopped': stop, 'results': report}, indent=1))
    print(f'AI images used this run: {used} (max {a.max}).', ('Stopped: ' + stop) if stop else '')


if __name__ == '__main__':
    main()
