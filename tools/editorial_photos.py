#!/usr/bin/env python3
"""tools/editorial_photos.py — relevant, freely licensed photos for every editorial article.

For each content/editorial/articles/<slug>.json that has `photoQueries` (hero first) and no
`photos` yet (or with --refresh), search Wikimedia Commons, keep only CC0 / public domain /
CC BY / CC BY-SA images at least 1200 px wide, download a 1600 px rendition, save it as WebP in
assets/editorial/<slug>/, and record author, licence and source in the article's `photos`.
tools/build-editorial.js renders the hero photo, inline figures with credits and the credits
list. No API key, no cost. Wikimedia's API policy asks for a descriptive User-Agent.

  python3 tools/editorial_photos.py              # fill articles missing photos
  python3 tools/editorial_photos.py --refresh    # re-pick all
  python3 tools/editorial_photos.py binsar-india # one article
"""
import io, json, re, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'content/editorial/articles'
OUT = ROOT / 'assets/editorial'
UA = 'RoamWiseEditorialPhotos/1.0 (https://roamwise.co.in; founder@roamwise.co.in)'
API = 'https://commons.wikimedia.org/w/api.php'
OK_LICENCE = re.compile(r'^(CC0|Public domain|PD|CC BY(-SA)? \d(\.\d)?( [A-Za-z]+)?)$', re.I)
GENERIC = {'view','views','india','indian','travel','photo','image','town','city','street','early','morning','quiet','old','road','season','mountains','mountain','station','national','touring','ready','packed','small'}
AVOID = re.compile(r'\b(logo|map|diagram|chart|flag|coat of arms|icon|svg|screenshot|poster|signature)\b', re.I)


def get(url, binary=False):
    for attempt in range(5):  # polite back-off: Wikimedia answers 429 when we go too fast
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                data = r.read()
            return data if binary else json.loads(data)
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 4:
                raise
            time.sleep(int(e.headers.get('Retry-After') or 0) or 8 * (attempt + 1))


def strip(html):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', html or '')).strip()


def search(query, used):
    q = urllib.parse.urlencode({'action': 'query', 'format': 'json', 'generator': 'search', 'gsrnamespace': 6,
                                'gsrsearch': query + ' filetype:bitmap', 'gsrlimit': 20, 'prop': 'imageinfo',
                                'iiprop': 'url|size|extmetadata|mime', 'iiurlwidth': 1600})
    pages = (get(API + '?' + q).get('query') or {}).get('pages') or {}
    for p in sorted(pages.values(), key=lambda x: x.get('index', 99)):
        ii = (p.get('imageinfo') or [{}])[0]
        meta = ii.get('extmetadata') or {}
        lic = strip((meta.get('LicenseShortName') or {}).get('value'))
        title = p.get('title', '')
        if title in used or AVOID.search(title) or not OK_LICENCE.match(lic):
            continue
        if ii.get('width', 0) < 1200 or ii.get('mime') not in ('image/jpeg', 'image/png', 'image/webp'):
            continue
        if (meta.get('Restrictions') or {}).get('value'):
            continue
        desc = strip((meta.get('ImageDescription') or {}).get('value'))
        hay = (title + ' ' + desc).lower()
        keys = [k for k in re.findall(r'[a-z]{4,}', query.lower()) if k not in GENERIC]
        if keys and not all(k in hay for k in keys[:2]):   # the subject must really be in the photo's own title/description
            continue
        return {'title': title, 'thumb': ii.get('thumburl') or ii.get('url'), 'licence': lic,
                'licenceUrl': strip((meta.get('LicenseUrl') or {}).get('value')),
                'author': strip((meta.get('Artist') or {}).get('value'))[:120] or 'Unknown author',
                'desc': desc[:200],
                'source': ii.get('descriptionurl') or ('https://commons.wikimedia.org/wiki/' + urllib.parse.quote(title.replace(' ', '_')))}
    return None


def save(slug, n, hit):
    img = Image.open(io.BytesIO(get(hit['thumb'], binary=True))).convert('RGB')
    if img.width > 1400:
        img = img.resize((1400, round(img.height * 1400 / img.width)), Image.LANCZOS)
    path = OUT / slug / f'{n}.webp'
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, 'WEBP', quality=72, method=6)
    return path, img.size


def main(args):
    refresh = '--refresh' in args
    only = [a for a in args if not a.startswith('--')]
    done = 0
    for f in sorted(SRC.glob('*.json')):
        a = json.loads(f.read_text())
        if only and a['slug'] not in only:
            continue
        queries = a.get('photoQueries') or []
        if not queries or (a.get('photos') and not refresh):
            continue
        used, photos = set(), []
        for i, q in enumerate(queries[:4]):
            try:
                hit = search(q, used)
            except Exception as e:  # network or API trouble: keep what we have
                print(f'{a["slug"]}: search failed for {q!r}: {e}')
                continue
            if not hit:
                print(f'{a["slug"]}: no freely licensed photo for {q!r}', flush=True)
                continue
            used.add(hit['title'])
            try:
                path, (w, h) = save(a['slug'], i + 1, hit)
            except Exception as e:
                print(f'{a["slug"]}: download failed for {hit["title"]}: {e}')
                continue
            # Alt text describes what the photo really shows (its own Commons title/description), never what we hoped for.
            alt = re.sub(r'\.(jpe?g|png|webp)$', '', hit['title'].replace('File:', '', 1), flags=re.I).replace('_', ' ')
            if hit['desc'] and len(hit['desc']) < 140 and not re.search(r'https?://|own work', hit['desc'], re.I):
                alt = hit['desc']
            alt = re.sub(r'\s+\d{2,}[\w-]*$', '', alt).strip()[:140]
            photos.append({'src': '/' + str(path.relative_to(ROOT)), 'width': w, 'height': h, 'alt': alt,
                           'author': hit['author'], 'license': hit['licence'], 'licenseUrl': hit['licenceUrl'],
                           'source': hit['source'], 'file': hit['title'].replace('File:', '', 1)})
            time.sleep(3)
        if photos:
            a['photos'] = photos
            f.write_text(json.dumps(a, ensure_ascii=False, indent=2) + '\n')
            done += 1
            print(f'{a["slug"]}: {len(photos)} photos', flush=True)
    print(f'Updated {done} articles.')


if __name__ == '__main__':
    main(sys.argv[1:])
