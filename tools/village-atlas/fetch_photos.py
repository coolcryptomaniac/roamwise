#!/usr/bin/env python3
"""Find openly licensed photos for atlas villages on Wikimedia Commons (run in CI, not in the browser).

For each village without photos yet: a Commons API call (geosearch within 3 km + licence metadata; widened to 8 km
when fewer than 3 are found), keep up to 10 free-licensed landscape photos (CC0 / public domain / CC BY / CC BY-SA), record author,
licence and file page. Incremental and polite: 1 request per second, stops on HTTP 429.
Writes itinerary-library/villages/photos.json. --download DIR also saves 1280 px WebP copies for R2.

Usage: python3 tools/village-atlas/fetch_photos.py [--max 800] [--download /tmp/village-photos]
"""
import argparse, json, re, time, urllib.request, urllib.parse, io, datetime, html, math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIR = ROOT / 'itinerary-library' / 'villages'
UA = 'RoamWiseVillageAtlas/1.0 (https://roamwise.co.in; support@roamwise.co.in)'
API = 'https://commons.wikimedia.org/w/api.php'
FREE = re.compile(r'^(cc0|public domain|pd|cc by(-sa)? [\d.]+( \w+)?|cc by(-sa)?)$', re.I)
SKIP = re.compile(r'idol|murti|statue|selfie|portrait|people|wedding|logo|map|diagram|\.svg$|\.gif$|^ISS\d|view of (earth|india)|astronaut|satellite|landsat', re.I)
# Astronaut photos are geotagged with ground coordinates; they are never a picture OF a village.
SKIP_AUTHOR = re.compile(r'earth science and remote sensing|nasa', re.I)


def strip(s): return html.unescape(re.sub(r'<[^>]+>', '', s or '')).strip()[:120]


def hav(a, b, c, d):
    p = math.pi / 180; x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))


def query(lat, lon, get=None, radius=3000):
    params = {'action': 'query', 'format': 'json', 'generator': 'geosearch', 'ggscoord': f'{lat}|{lon}', 'ggsradius': radius,
              'ggsnamespace': 6, 'ggslimit': 30, 'prop': 'imageinfo|coordinates', 'iiprop': 'url|size|extmetadata', 'iiurlwidth': 1280}
    url = API + '?' + urllib.parse.urlencode(params)
    if get: return get(url)
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60))


def pick(data, la=None, lo=None, keep=10):
    out = []
    for page in (data.get('query', {}).get('pages') or {}).values():
        title = page.get('title', ''); info = (page.get('imageinfo') or [{}])[0]; meta = info.get('extmetadata') or {}
        lic = strip((meta.get('LicenseShortName') or {}).get('value'))
        if not FREE.match(lic) or SKIP.search(title) or SKIP_AUTHOR.search(strip((meta.get('Artist') or {}).get('value'))): continue
        w, h = info.get('width', 0), info.get('height', 0)
        if w < 1000 or w < h: continue  # landscape, reasonably large
        c = (page.get('coordinates') or [{}])[0]
        dist = round(hav(la, lo, c['lat'], c['lon']), 1) if la is not None and 'lat' in c else None
        out.append({'km': dist, 'f': title[5:] if title.startswith('File:') else title, 'w': w, 'h': h, 'a': strip((meta.get('Artist') or {}).get('value')) or 'Unknown',
                    'l': lic, 'u': (meta.get('LicenseUrl') or {}).get('value', ''), 'p': info.get('descriptionurl', ''), 't': info.get('thumburl', '')})
    out.sort(key=lambda x: ((x['km'] or 0) > 3, -x['w'] * x['h']))  # closest first, then the biggest
    return out[:keep]


def run(max_n, download=None, get=None, sleep=1.0, remaining_file=None, every=20, recheck_days=0):
    store = DIR / 'photos.json'
    db = json.loads(store.read_text()) if store.exists() else {'schema': 1, 'photos': {}, 'checked': {}}
    villages = []
    for region in json.loads((DIR / 'manifest.json').read_text())['regions']:
        villages += json.loads((DIR / (region + '.json')).read_text())['villages']
    villages.sort(key=lambda v: (not v.get('known'), -v['s']))  # famous villages first, then the best scored
    if recheck_days:  # photo watch: look again for villages still without their own photo
        imgs = DIR / 'images.json'
        own = {k for k, i in (json.loads(imgs.read_text()).get('images', {}) if imgs.exists() else {}).items() if i.get('kind') == 'photo'}
        cutoff = (datetime.date.today() - datetime.timedelta(days=recheck_days)).isoformat()
        stale = [v['id'] for v in villages if v['id'] not in own and db['checked'].get(v['id'], '9999') < cutoff]
        for vid in stale[:max_n]:
            db['checked'].pop(vid, None)
        print(f'photo watch: re-checking {min(len(stale), max_n)} villages last checked before {cutoff}')
    done = 0
    for v in villages:
        if done >= max_n: break
        if v['id'] in db['checked']: continue
        try:
            photos = pick(query(v['la'], v['lo'], get), v['la'], v['lo'])
            if len(photos) < 3:  # widen once; photos taken farther away keep their distance so the app can say so
                time.sleep(sleep); wide = pick(query(v['la'], v['lo'], get, 8000), v['la'], v['lo'])
                seen = {p['f'] for p in photos}; photos += [p for p in wide if p['f'] not in seen]; photos = photos[:10]
        except urllib.error.HTTPError as e:
            if e.code == 429: print('Commons rate limit reached; stopping politely.'); break
            continue
        except Exception: continue
        db['checked'][v['id']] = datetime.date.today().isoformat()
        if photos:
            keep = {p['f']: p for p in db['photos'].get(v['id'], [])}  # a re-check keeps R2 copies already made
            for p in photos:
                if p['f'] in keep and keep[p['f']].get('r2'): p['r2'] = keep[p['f']]['r2']
            db['photos'][v['id']] = [p for p in db['photos'].get(v['id'], []) if p.get('src') in ('wikidata', 'category', 'mapillary')] + photos
        done += 1
        if download and photos: save_copies(v['id'], photos, Path(download))
        if done % every == 0: save(db, store)
        if sleep: time.sleep(sleep)
    save(db, store)
    left = sum(1 for v in villages if v['id'] not in db['checked'])
    print(f'checked {done} villages; {len(db["photos"])} villages now have photos; {left} still to check')
    if remaining_file: Path(remaining_file).write_text(str(left))
    return db


def save(db, store):
    """Written after every few villages too, so a run that is stopped early still keeps what it found."""
    db['built'] = datetime.date.today().isoformat()
    store.write_text(json.dumps(db, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    man = DIR / 'manifest.json'; m = json.loads(man.read_text()); m['photos'] = 'photos.json'; m['photoCount'] = len(db['photos'])
    m['photoChecked'] = len(db['checked'])
    man.write_text(json.dumps(m, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')  # tells the app photos exist


def save_copies(vid, photos, out):
    from PIL import Image
    out.mkdir(parents=True, exist_ok=True)
    for i, p in enumerate(photos[:3]):  # R2 keeps permanent copies of the best three; the rest stay Commons links
        try:
            raw = urllib.request.urlopen(urllib.request.Request(p['t'], headers={'User-Agent': UA}), timeout=60).read()
            img = Image.open(io.BytesIO(raw)).convert('RGB'); img.thumbnail((1280, 1280))
            img.save(out / f'{vid}-{i}.webp', 'WEBP', quality=74, method=6)
            p['r2'] = f'villages/photos/{vid}-{i}.webp'
            time.sleep(0.5)
        except Exception as e:
            print('skip copy', vid, e)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--max', type=int, default=800); ap.add_argument('--download')
    ap.add_argument('--remaining', help='write how many villages are still unchecked to this file')
    ap.add_argument('--recheck-days', type=int, default=0, help='re-check villages without their own photo after this many days')
    a = ap.parse_args(); run(a.max, a.download, remaining_file=a.remaining, recheck_days=a.recheck_days)
