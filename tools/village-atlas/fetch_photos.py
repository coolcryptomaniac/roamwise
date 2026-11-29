#!/usr/bin/env python3
"""Find openly licensed photos for atlas villages on Wikimedia Commons (run in CI, not in the browser).

For each village without photos yet: one Commons API call (geosearch within 3 km + licence metadata),
keep up to 3 free-licensed landscape photos (CC0 / public domain / CC BY / CC BY-SA), record author,
licence and file page. Incremental and polite: 1 request per second, stops on HTTP 429.
Writes itinerary-library/villages/photos.json. --download DIR also saves 1280 px WebP copies for R2.

Usage: python3 tools/village-atlas/fetch_photos.py [--max 800] [--download /tmp/village-photos]
"""
import argparse, json, re, time, urllib.request, urllib.parse, io, datetime, html
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIR = ROOT / 'itinerary-library' / 'villages'
UA = 'RoamWiseVillageAtlas/1.0 (https://roamwise.co.in; support@roamwise.co.in)'
API = 'https://commons.wikimedia.org/w/api.php'
FREE = re.compile(r'^(cc0|public domain|pd|cc by(-sa)? [\d.]+( \w+)?|cc by(-sa)?)$', re.I)
SKIP = re.compile(r'idol|murti|statue|selfie|portrait|people|wedding|logo|map|diagram|\.svg$|\.gif$', re.I)


def strip(s): return html.unescape(re.sub(r'<[^>]+>', '', s or '')).strip()[:120]


def query(lat, lon, get=None):
    params = {'action': 'query', 'format': 'json', 'generator': 'geosearch', 'ggscoord': f'{lat}|{lon}', 'ggsradius': 3000,
              'ggsnamespace': 6, 'ggslimit': 12, 'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata', 'iiurlwidth': 1280}
    url = API + '?' + urllib.parse.urlencode(params)
    if get: return get(url)
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60))


def pick(data):
    out = []
    for page in (data.get('query', {}).get('pages') or {}).values():
        title = page.get('title', ''); info = (page.get('imageinfo') or [{}])[0]; meta = info.get('extmetadata') or {}
        lic = strip((meta.get('LicenseShortName') or {}).get('value'))
        if not FREE.match(lic) or SKIP.search(title): continue
        w, h = info.get('width', 0), info.get('height', 0)
        if w < 1000 or w < h: continue  # landscape, reasonably large
        out.append({'f': title[5:] if title.startswith('File:') else title, 'w': w, 'h': h, 'a': strip((meta.get('Artist') or {}).get('value')) or 'Unknown',
                    'l': lic, 'u': (meta.get('LicenseUrl') or {}).get('value', ''), 'p': info.get('descriptionurl', ''), 't': info.get('thumburl', '')})
    out.sort(key=lambda x: -x['w'] * x['h'])
    return out[:3]


def run(max_n, download=None, get=None, sleep=1.0):
    store = DIR / 'photos.json'
    db = json.loads(store.read_text()) if store.exists() else {'schema': 1, 'photos': {}, 'checked': {}}
    villages = []
    for region in json.loads((DIR / 'manifest.json').read_text())['regions']:
        villages += json.loads((DIR / (region + '.json')).read_text())['villages']
    villages.sort(key=lambda v: (not v.get('known'), -v['s']))  # famous villages first, then the best scored
    done = 0
    for v in villages:
        if done >= max_n: break
        if v['id'] in db['checked']: continue
        try: data = query(v['la'], v['lo'], get)
        except urllib.error.HTTPError as e:
            if e.code == 429: print('Commons rate limit reached; stopping politely.'); break
            continue
        except Exception: continue
        photos = pick(data)
        db['checked'][v['id']] = datetime.date.today().isoformat()
        if photos: db['photos'][v['id']] = photos
        done += 1
        if download and photos: save_copies(v['id'], photos, Path(download))
        if sleep: time.sleep(sleep)
    db['built'] = datetime.date.today().isoformat()
    store.write_text(json.dumps(db, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    man = DIR / 'manifest.json'; m = json.loads(man.read_text()); m['photos'] = 'photos.json'; m['photoCount'] = len(db['photos'])
    man.write_text(json.dumps(m, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')  # tells the app photos exist
    print(f'checked {done} villages; {len(db["photos"])} villages now have photos')
    return db


def save_copies(vid, photos, out):
    from PIL import Image
    out.mkdir(parents=True, exist_ok=True)
    for i, p in enumerate(photos):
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
    a = ap.parse_args(); run(a.max, a.download)
