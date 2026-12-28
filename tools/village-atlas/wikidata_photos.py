#!/usr/bin/env python3
"""Exact village photos from Wikidata (run in CI, not in the browser).

Every atlas village id is a GeoNames id ("gn1258673"). Wikidata links GeoNames ids (P1566) to the village's own
item, whose image (P18) and Commons category (P373) show THAT village, not just something nearby. This adds
those photos to photos.json with src 'wikidata' / 'category', which curate_photos.py prefers over geosearch.

Polite: SPARQL in batches of 150 ids, Commons metadata 1 request per second, stops on HTTP 429.

  python3 tools/village-atlas/wikidata_photos.py [--max 3000] [--download /tmp/village-photos]
"""
import argparse, json, time, urllib.request, urllib.parse, datetime
from pathlib import Path
import fetch_photos as fp
from curate_photos import ok

SPARQL = 'https://query.wikidata.org/sparql'


def get_json(url, data=None):
    req = urllib.request.Request(url, data=data, headers={'User-Agent': fp.UA, 'Accept': 'application/sparql-results+json'})
    return json.load(urllib.request.urlopen(req, timeout=90))


def wikidata_links(gn_ids, get=get_json):
    """{geonames id: {'img': [file titles], 'cat': category or None}}"""
    values = ' '.join('"%s"' % g for g in gn_ids)
    q = ('SELECT ?gn ?img ?cat WHERE { VALUES ?gn { %s } ?item wdt:P1566 ?gn . '
         'OPTIONAL { ?item wdt:P18 ?img } OPTIONAL { ?item wdt:P373 ?cat } }' % values)
    res = get(SPARQL, urllib.parse.urlencode({'query': q, 'format': 'json'}).encode())
    out = {}
    for b in res.get('results', {}).get('bindings', []):
        row = out.setdefault(b['gn']['value'], {'img': [], 'cat': None})
        if 'img' in b:
            title = urllib.parse.unquote(b['img']['value'].rsplit('/', 1)[-1]).replace('_', ' ')
            if title not in row['img']:
                row['img'].append(title)
        if 'cat' in b:
            row['cat'] = b['cat']['value']
    return out


def commons(params, get=None):
    base = {'action': 'query', 'format': 'json', 'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata', 'iiurlwidth': 1280}
    url = fp.API + '?' + urllib.parse.urlencode({**base, **params})
    return get(url) if get else get_json(url)


def describe(data, src):
    """Commons pages -> photo records in the photos.json shape, free licences and real photos only."""
    out = []
    for page in (data.get('query', {}).get('pages') or {}).values():
        info = (page.get('imageinfo') or [{}])[0]; meta = info.get('extmetadata') or {}
        lic = fp.strip((meta.get('LicenseShortName') or {}).get('value'))
        title = page.get('title', '')
        if not fp.FREE.match(lic) or fp.SKIP.search(title) or info.get('width', 0) < 800:
            continue
        p = {'km': 0.0, 'src': src, 'f': title[5:] if title.startswith('File:') else title, 'w': info.get('width', 0), 'h': info.get('height', 0),
             'a': fp.strip((meta.get('Artist') or {}).get('value')) or 'Unknown', 'l': lic, 'u': (meta.get('LicenseUrl') or {}).get('value', ''),
             'p': info.get('descriptionurl', ''), 't': info.get('thumburl', '')}
        if ok(p):
            out.append(p)
    out.sort(key=lambda p: -(p['w'] >= p['h']) * p['w'] * p['h'])  # landscape and large first
    return out


def run(max_n, download=None, get=None, sleep=1.0, recheck_days=0):
    store = fp.DIR / 'photos.json'
    db = json.loads(store.read_text()) if store.exists() else {'schema': 1, 'photos': {}, 'checked': {}}
    seen = db.setdefault('wikidata', {})
    if recheck_days:  # photo watch: Wikidata gains images over time
        imgs = fp.DIR / 'images.json'
        own = {k for k, i in (json.loads(imgs.read_text()).get('images', {}) if imgs.exists() else {}).items() if i.get('kind') == 'photo'}
        cutoff = (datetime.date.today() - datetime.timedelta(days=recheck_days)).isoformat()
        for vid in [k for k, d in seen.items() if k not in own and d < cutoff]:
            seen.pop(vid)
    todo = []
    for region in json.loads((fp.DIR / 'manifest.json').read_text())['regions']:
        todo += [v for v in json.loads((fp.DIR / (region + '.json')).read_text())['villages'] if v['id'] not in seen and v['id'].startswith('gn')]
    todo = todo[:max_n]
    found = 0
    for i in range(0, len(todo), 150):
        batch = todo[i:i + 150]
        try:
            links = wikidata_links([v['id'][2:] for v in batch], **({'get': get} if get else {}))
        except urllib.error.HTTPError as e:
            if e.code == 429:
                print('Wikidata rate limit reached; stopping politely.'); break
            continue
        except Exception as e:
            print('wikidata batch failed:', e); continue
        for v in batch:
            link = links.get(v['id'][2:])
            today = datetime.date.today().isoformat()
            if not link:
                seen[v['id']] = today; continue
            new = []
            try:
                if link['img']:
                    new += describe(commons({'titles': '|'.join('File:' + t for t in link['img'][:5])}, get), 'wikidata')
                    time.sleep(sleep)
                if link['cat'] and len(new) < 3:
                    new += describe(commons({'generator': 'categorymembers', 'gcmtitle': 'Category:' + link['cat'], 'gcmtype': 'file', 'gcmlimit': 20}, get), 'category')
                    time.sleep(sleep)
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    print('Commons rate limit reached; stopping politely.'); fp.save(db, store); return db
                continue
            except Exception:
                continue
            seen[v['id']] = today
            if new:
                have = {p['f'] for p in db['photos'].get(v['id'], [])}
                new = [p for p in new if p['f'] not in have][:5]
                if download and new:
                    for j, p in enumerate(new[:2]):
                        fp.save_copies(f"{v['id']}-w{j}", [p], Path(download))  # -> villages/photos/<id>-w<j>-0.webp
                db['photos'][v['id']] = new + db['photos'].get(v['id'], [])
                found += 1
        fp.save(db, store)
    left = sum(1 for v in todo if v['id'] not in seen)
    print(f'wikidata_photos: looked up {len(todo) - left} villages; {found} gained an exact photo; {left} left for the next run')
    return db


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--max', type=int, default=3000); ap.add_argument('--download')
    ap.add_argument('--recheck-days', type=int, default=0)
    a = ap.parse_args(); run(a.max, a.download, recheck_days=a.recheck_days)
