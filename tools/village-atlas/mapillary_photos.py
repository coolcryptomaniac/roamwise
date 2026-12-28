#!/usr/bin/env python3
"""Street-level village photos from Mapillary (CC BY-SA 4.0), for villages still without their own photo.

Runs only when the MAPILLARY_TOKEN secret is set (a free client token from mapillary.com/dashboard/developers).
For each village without its own photo: images within about 1 km of the village centre, panoramas skipped,
newest first. Adds up to 3 candidates to photos.json with src 'mapillary' and their distance; curate_photos.py
uses them only when no Commons photo is available, and credits the Mapillary contributor.

Google Maps photos are NOT used: they belong to their contributors and Google's terms forbid storing them.

  MAPILLARY_TOKEN=... python3 tools/village-atlas/mapillary_photos.py [--max 600] [--recheck-days 60] [--download /tmp/village-photos]
"""
import argparse, json, math, os, time, datetime, urllib.request, urllib.parse, urllib.error
from pathlib import Path
import fetch_photos as fp

API = 'https://graph.mapillary.com/images'
FIELDS = 'id,thumb_2048_url,computed_geometry,captured_at,creator,is_pano,width,height'
RADIUS_KM = 1.0


def search(lat, lon, token, get=None):
    d = RADIUS_KM / 111.0
    dx = d / max(0.2, math.cos(math.radians(lat)))
    params = {'access_token': token, 'fields': FIELDS, 'limit': 50, 'bbox': f'{lon - dx:.5f},{lat - d:.5f},{lon + dx:.5f},{lat + d:.5f}'}
    url = API + '?' + urllib.parse.urlencode(params)
    if get:
        return get(url)
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': fp.UA}), timeout=60))


def pick(data, lat, lon, keep=3):
    out = []
    for im in data.get('data', []):
        if im.get('is_pano') or not im.get('thumb_2048_url'):
            continue
        w, h = im.get('width') or 0, im.get('height') or 0
        if w and h and w < h:
            continue  # landscape only, like every other card photo
        c = (im.get('computed_geometry') or {}).get('coordinates')
        if not c:
            continue
        km = round(fp.hav(lat, lon, c[1], c[0]), 1)
        if km > RADIUS_KM:
            continue
        user = (im.get('creator') or {}).get('username') or 'Mapillary contributor'
        out.append({'km': km, 'src': 'mapillary', 'f': f"mapillary-{im['id']}", 'w': w or 2048, 'h': h or 1536,
                    'a': f'{user} (Mapillary)', 'l': 'CC BY-SA 4.0', 'u': 'https://creativecommons.org/licenses/by-sa/4.0/',
                    'p': f"https://www.mapillary.com/app/?pKey={im['id']}", 't': im['thumb_2048_url'],
                    'at': im.get('captured_at')})
    out.sort(key=lambda p: (p['km'] > 0.5, -(p.get('at') or 0)))  # close to the centre, then newest
    return out[:keep]


def run(max_n, token, download=None, get=None, sleep=0.3, recheck_days=60):
    store = fp.DIR / 'photos.json'
    db = json.loads(store.read_text()) if store.exists() else {'schema': 1, 'photos': {}, 'checked': {}}
    seen = db.setdefault('mapillary', {})
    imgs = fp.DIR / 'images.json'
    own = {k for k, i in (json.loads(imgs.read_text()).get('images', {}) if imgs.exists() else {}).items() if i.get('kind') == 'photo'}
    cutoff = (datetime.date.today() - datetime.timedelta(days=recheck_days)).isoformat()
    todo = []
    for region in json.loads((fp.DIR / 'manifest.json').read_text())['regions']:
        todo += [v for v in json.loads((fp.DIR / (region + '.json')).read_text())['villages']
                 if v['id'] not in own and seen.get(v['id'], '0000') < cutoff]
    found = done = 0
    for v in todo[:max_n]:
        try:
            got = pick(search(float(v['la']), float(v['lo']), token, get), float(v['la']), float(v['lo']))
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                print('Mapillary token rejected; stopping.'); break
            if e.code == 429:
                print('Mapillary rate limit reached; stopping politely.'); break
            continue
        except Exception:
            continue
        seen[v['id']] = datetime.date.today().isoformat(); done += 1
        if got:
            have = {p['f'] for p in db['photos'].get(v['id'], [])}
            got = [p for p in got if p['f'] not in have]
            if download and got:
                fp.save_copies(v['id'] + '-m', got[:1], Path(download))  # villages/photos/<id>-m-0.webp
            db['photos'][v['id']] = db['photos'].get(v['id'], []) + got
            found += 1
        if done % 50 == 0:
            fp.save(db, store)
        time.sleep(sleep)
    fp.save(db, store)
    print(f'mapillary_photos: checked {done} villages; {found} have street-level photos')
    return db


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--max', type=int, default=600); ap.add_argument('--download')
    ap.add_argument('--recheck-days', type=int, default=60)
    a = ap.parse_args()
    tok = os.environ.get('MAPILLARY_TOKEN', '').strip()
    if not tok:
        print('mapillary_photos: MAPILLARY_TOKEN not set; skipping (add the free token as a repository secret to enable).')
    else:
        run(a.max, tok, a.download, recheck_days=a.recheck_days)
