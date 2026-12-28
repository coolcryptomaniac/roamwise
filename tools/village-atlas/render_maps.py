#!/usr/bin/env python3
"""Location images for villages without their own photo (run in CI).

Each image is 1280x800 WebP: a free-licensed photo OF THE DISTRICT (from the district's Wikidata item) with a
map panel showing the state outline, the district highlighted, and a pin at the village's own coordinates.
Without a district photo the map fills the image. The district is found by point-in-polygon on the village
coordinates, not from the text field, so a mislabelled district is corrected here.

Sources: geoBoundaries gbOpen IND ADM1/ADM2 (CC BY 4.0); district photos from the district's Commons category tree
(found via Wikidata) and nearby Commons photos, all free-licensed. Each village gets a DIFFERENT district photo,
the nearest unused one, until a district runs out of photos.
Writes itinerary-library/villages/maps.json; --out DIR saves the WebP files for R2 (villages/maps/<id>.webp).

  python3 tools/village-atlas/render_maps.py --out /tmp/village-maps [--max 3000] [--only gn123,gn456]
"""
import argparse, io, json, math, os, re, time, datetime, urllib.request, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIR = ROOT / 'itinerary-library' / 'villages'
UA = 'RoamWiseVillageAtlas/1.0 (https://roamwise.co.in; support@roamwise.co.in)'
VERSION = 2  # 2: a different district photo for each village
W, H, SS = 1280, 800, 2  # output size and supersampling factor
GB_API = 'https://www.geoboundaries.org/api/current/gbOpen/IND/{level}/'
GB_RAW = 'https://github.com/wmgeolab/geoBoundaries/raw/main/releaseData/gbOpen/IND/{level}/geoBoundaries-IND-{level}_simplified.geojson'
MAP_CREDIT = 'Map: geoBoundaries (CC BY 4.0)'
FONT_DIRS = ['/usr/share/fonts/truetype/dejavu', '/usr/share/fonts/dejavu', '/Library/Fonts']


def fetch(url, data=None, accept='*/*'):
    req = urllib.request.Request(url, data=data, headers={'User-Agent': UA, 'Accept': accept})
    return urllib.request.urlopen(req, timeout=120).read()


# ---------------------------------------------------------------- geometry
def rings(geom):
    """Outer rings of a (Multi)Polygon as lists of (lon, lat)."""
    if geom['type'] == 'Polygon':
        return [geom['coordinates'][0]]
    if geom['type'] == 'MultiPolygon':
        return [p[0] for p in geom['coordinates']]
    return []


def inside(lon, lat, ring):
    hit = False
    for i in range(len(ring)):
        x1, y1 = ring[i][:2]; x2, y2 = ring[i - 1][:2]
        if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / ((y2 - y1) or 1e-12) + x1:
            hit = not hit
    return hit


def bbox(rs):
    xs = [p[0] for r in rs for p in r]; ys = [p[1] for r in rs for p in r]
    return min(xs), min(ys), max(xs), max(ys)


class Shapes:
    """ADM1 (states) and ADM2 (districts) with a cheap bbox prefilter for point lookups."""

    def __init__(self, adm1, adm2):
        self.states = [(f['properties'].get('shapeName', ''), rings(f['geometry'])) for f in adm1['features']]
        self.districts = [(f['properties'].get('shapeName', ''), rings(f['geometry'])) for f in adm2['features']]
        self.states = [(n, r, bbox(r)) for n, r in self.states if r]
        self.districts = [(n, r, bbox(r)) for n, r in self.districts if r]

    @staticmethod
    def _find(items, lon, lat):
        for name, rs, (x0, y0, x1, y1) in items:
            if x0 <= lon <= x1 and y0 <= lat <= y1 and any(inside(lon, lat, r) for r in rs):
                return name, rs
        # Simplified borders can miss a village right on the edge: take the nearest box centre within 0.2°.
        best = None
        for name, rs, (x0, y0, x1, y1) in items:
            d = math.hypot(max(x0 - lon, 0, lon - x1), max(y0 - lat, 0, lat - y1))
            if d < 0.2 and (best is None or d < best[0]):
                best = (d, name, rs)
        return (best[1], best[2]) if best else (None, None)

    def state(self, lon, lat): return self._find(self.states, lon, lat)

    def district(self, lon, lat): return self._find(self.districts, lon, lat)

    def districts_in(self, state_rings):
        x0, y0, x1, y1 = bbox(state_rings)
        out = []
        for name, rs, (a, b, c, d) in self.districts:
            cx, cy = (a + c) / 2, (b + d) / 2
            if x0 <= cx <= x1 and y0 <= cy <= y1 and any(inside(cx, cy, r) for r in state_rings):
                out.append((name, rs))
        return out


def load_boundaries(cache):
    cache = Path(cache); cache.mkdir(parents=True, exist_ok=True)
    out = []
    for level in ('ADM1', 'ADM2'):
        f = cache / f'IND-{level}.geojson'
        if not f.exists():
            try:
                meta = json.loads(fetch(GB_API.format(level=level)))
                raw = fetch(meta['simplifiedGeometryGeoJSON'])
            except Exception as e:
                print(f'geoBoundaries API failed for {level} ({e}); trying the GitHub release file')
                raw = fetch(GB_RAW.format(level=level))
            f.write_bytes(raw)
        out.append(json.loads(f.read_text(encoding='utf-8')))
    return Shapes(*out)


# ---------------------------------------------------------------- district photos
FREE_LIC = re.compile(r'^(cc0|public domain|pd|cc by(-sa)?( [\d.]+)?( \w+)?)$', re.I)
NOT_PHOTO = re.compile(r'map|locator|diagram|logo|flag|emblem|seal|chart|graph|\.svg$|\.gif$|\.pdf$|\.tif|^ISS\d|view of (earth|india)|'
                       r'satellite|selfie|portrait|idol|murti|statue', re.I)
COMMONS = 'https://commons.wikimedia.org/w/api.php'


def _clean(x): return re.sub(r'<[^>]+>', '', x or '').strip()


def _records(data):
    """Commons API pages -> free-licensed landscape photo records with coordinates when known."""
    out = []
    for page in (data.get('query', {}).get('pages') or {}).values():
        info = (page.get('imageinfo') or [{}])[0]; meta = info.get('extmetadata') or {}
        title = page.get('title', '')[5:]
        lic = _clean((meta.get('LicenseShortName') or {}).get('value'))
        author = _clean((meta.get('Artist') or {}).get('value'))[:80] or 'Unknown author'
        if not FREE_LIC.match(lic) or NOT_PHOTO.search(title) or re.search(r'nasa|earth science and remote sensing', author, re.I):
            continue
        if info.get('width', 0) < 900 or info.get('width', 0) < info.get('height', 1) or not info.get('thumburl'):
            continue
        c = (page.get('coordinates') or [{}])[0]
        out.append({'f': title, 't': info['thumburl'], 'p': info.get('descriptionurl', ''), 'l': lic, 'a': author,
                    'la': c.get('lat'), 'lo': c.get('lon')})
    return out


def _category_files(cat, get, limit=200):
    params = {'action': 'query', 'format': 'json', 'generator': 'categorymembers', 'gcmtitle': 'Category:' + cat, 'gcmtype': 'file',
              'gcmlimit': limit, 'prop': 'imageinfo|coordinates', 'iiprop': 'url|size|extmetadata', 'iiurlwidth': 1600}
    return _records(get(COMMONS + '?' + urllib.parse.urlencode(params)))


def _subcats(cat, get, limit=25):
    params = {'action': 'query', 'format': 'json', 'list': 'categorymembers', 'cmtitle': 'Category:' + cat, 'cmtype': 'subcat', 'cmlimit': limit}
    data = get(COMMONS + '?' + urllib.parse.urlencode(params))
    return [m['title'][9:] for m in data.get('query', {}).get('categorymembers', [])]


def district_items(shapes, get_json):
    """{district shapeName: {'cat': Commons category, 'img': P18 file}} from Wikidata, matched by point-in-polygon."""
    q = ('SELECT ?d ?coord ?img ?cat WHERE { ?d wdt:P31/wdt:P279* wd:Q1149652 ; wdt:P625 ?coord . '
         'OPTIONAL { ?d wdt:P18 ?img } OPTIONAL { ?d wdt:P373 ?cat } }')
    res = get_json('https://query.wikidata.org/sparql', urllib.parse.urlencode({'query': q, 'format': 'json'}).encode())
    out = {}
    for b in res.get('results', {}).get('bindings', []):
        m = re.match(r'Point\(([-\d.]+) ([-\d.]+)\)', b['coord']['value'])
        if not m:
            continue
        name, _ = shapes.district(float(m.group(1)), float(m.group(2)))
        if not name:
            continue
        row = out.setdefault(name, {'cat': None, 'img': None})
        if b.get('cat') and not row['cat']:
            row['cat'] = b['cat']['value']
        if b.get('img') and not row['img']:
            row['img'] = urllib.parse.unquote(b['img']['value'].rsplit('/', 1)[-1]).replace('_', ' ')
    return out


def district_pools(shapes, cache, needed, extra=None, get=None, get_json=None, per_district=300, sleep=1.0):
    """{district: [photo records]} — many different free-licensed photos of each district.

    Sources, in order: the district's Commons category and its subcategories (towns, temples, lakes, valleys),
    and Commons photos already found near this district's villages (extra). Cached in the cache dir so later
    runs only fetch districts they have not seen.
    """
    f = Path(cache) / 'district-pools.json'
    pools = json.loads(f.read_text()) if f.exists() else {}
    get = get or (lambda url: json.loads(fetch(url)))
    get_json = get_json or (lambda url, data: json.loads(fetch(url, data, 'application/sparql-results+json')))
    todo = [d for d in needed if d not in pools]
    items = {}
    if todo:
        try:
            items = district_items(shapes, get_json)
        except Exception as e:
            print('Wikidata district lookup failed:', e)
    for d in todo:
        recs, seen = [], set()
        def add(rs):
            for r in rs:
                if r['f'] not in seen:
                    seen.add(r['f']); recs.append(r)
        it = items.get(d) or {}
        cats = [it['cat']] if it.get('cat') else []
        cats += [f'{d} district', d]  # common Commons naming, tried when Wikidata has no category
        for cat in dict.fromkeys(cats):
            try:
                add(_category_files(cat, get)); time.sleep(sleep)
                for sub in _subcats(cat, get)[:20]:
                    if len(recs) >= per_district:
                        break
                    add(_category_files(sub, get, 60)); time.sleep(sleep)
            except Exception as e:
                print('Commons category failed', cat, e)
            if len(recs) >= 40:
                break
        if it.get('img'):
            try:
                params = {'action': 'query', 'format': 'json', 'titles': 'File:' + it['img'], 'prop': 'imageinfo|coordinates',
                          'iiprop': 'url|size|extmetadata', 'iiurlwidth': 1600}
                add(_records(get(COMMONS + '?' + urllib.parse.urlencode(params)))); time.sleep(sleep)
            except Exception:
                pass
        pools[d] = recs[:per_district]
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps(pools, ensure_ascii=False))
    out = {d: list(pools.get(d, [])) for d in needed}
    for d, recs in (extra or {}).items():  # nearby Commons photos not used as any village's own photo
        if d in out:
            have = {r['f'] for r in out[d]}
            out[d] += [r for r in recs if r['f'] not in have]
    return out


def assign_district_photos(rows, pools, used_files=()):
    """rows: [(village, district)]. Gives every village a different district photo where the pool allows,
    nearest first (photos without coordinates count as 60 km away); only when a district runs out of photos
    is one reused, choosing the least-used photo nearest the village."""
    def km(v, r):
        if r.get('la') is None:
            return 60.0
        return haversine(float(v['la']), float(v['lo']), r['la'], r['lo'])
    pick, uses = {}, {}
    by_d = {}
    for v, d in rows:
        by_d.setdefault(d, []).append(v)
    for d, vs in by_d.items():
        pool = [r for r in pools.get(d, []) if r['f'] not in used_files]
        if not pool:
            continue
        pairs = sorted((km(v, r), v['id'], i) for v in vs for i, r in enumerate(pool))
        taken = set()
        for dist, vid, i in pairs:
            if vid not in pick and i not in taken:
                pick[vid] = (pool[i], round(dist, 1) if dist < 60 else None); taken.add(i); uses[pool[i]['f']] = 1
        for v in vs:
            if v['id'] not in pick:
                r = min(pool, key=lambda r: (uses.get(r['f'], 0), km(v, r)))
                uses[r['f']] = uses.get(r['f'], 0) + 1
                dist = km(v, r); pick[v['id']] = (r, round(dist, 1) if dist < 60 else None)
    return pick


def haversine(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))


# ---------------------------------------------------------------- drawing
def font(size, bold=False):
    from PIL import ImageFont
    for d in FONT_DIRS:
        p = os.path.join(d, 'DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf')
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default(size)


def projector(state_rings, box):
    """Equirectangular projection fitting the state into box=(x, y, w, h), with cos(lat) scaling."""
    x0, y0, x1, y1 = bbox(state_rings)
    k = math.cos(math.radians((y0 + y1) / 2))
    sw, sh = (x1 - x0) * k, (y1 - y0)
    bx, by, bw, bh = box
    s = min(bw / sw, bh / sh) * 0.9
    ox = bx + (bw - sw * s) / 2; oy = by + (bh - sh * s) / 2
    return lambda lon, lat: (ox + (lon - x0) * k * s, oy + (y1 - lat) * s)


def cover(img, w, h):
    from PIL import Image
    r = max(w / img.width, h / img.height)
    img = img.resize((max(w, round(img.width * r)), max(h, round(img.height * r))), Image.LANCZOS)
    left, top = (img.width - w) // 2, (img.height - h) // 2
    return img.crop((left, top, left + w, top + h))


def render(v, state_name, state_rings, neighbours, district_name, district_rings, photo_img=None):
    from PIL import Image, ImageDraw, ImageFilter
    w, h = W * SS, H * SS
    if photo_img is not None:
        base = cover(photo_img.convert('RGB'), w, h)
        shade = Image.new('L', (w, h)); sd = ImageDraw.Draw(shade)
        for y in range(h):  # darker towards the bottom, for the text
            sd.line([(0, y), (w, y)], fill=int(70 + 120 * (y / h) ** 1.6))
        base = Image.composite(Image.new('RGB', (w, h), (16, 14, 30)), base, shade)
        panel = (w - 520 * SS, 56 * SS, 460 * SS, 460 * SS)
    else:
        base = Image.new('RGB', (w, h), (30, 27, 52))
        g = ImageDraw.Draw(base)
        for y in range(h):
            t = y / h; g.line([(0, y), (w, y)], fill=(int(46 - 20 * t), int(40 - 16 * t), int(78 - 30 * t)))
        panel = (300 * SS, 40 * SS, 680 * SS, 560 * SS)
    d = ImageDraw.Draw(base, 'RGBA')
    px, py, pw, ph = panel
    if photo_img is not None:
        d.rounded_rectangle([px - 18 * SS, py - 18 * SS, px + pw + 18 * SS, py + ph + 18 * SS], radius=28 * SS, fill=(18, 16, 34, 205))
    proj = projector(state_rings, panel)
    for r in state_rings:
        d.polygon([proj(*p[:2]) for p in r], fill=(255, 255, 255, 22), outline=(255, 255, 255, 120))
    for _, rs in neighbours:
        for r in rs:
            d.line([proj(*p[:2]) for p in r] + [proj(*r[0][:2])], fill=(255, 255, 255, 55), width=SS)
    for r in district_rings or []:
        d.polygon([proj(*p[:2]) for p in r], fill=(232, 186, 108, 120), outline=(240, 205, 140, 255))
        d.line([proj(*p[:2]) for p in r] + [proj(*r[0][:2])], fill=(244, 214, 150, 255), width=2 * SS)
    x, y = proj(float(v['lo']), float(v['la']))
    for rad, col in ((22, (232, 186, 108, 70)), (11, (255, 255, 255, 255)), (7, (214, 96, 60, 255))):
        d.ellipse([x - rad * SS, y - rad * SS, x + rad * SS, y + rad * SS], fill=col)
    lab = v['n']; f = font(26 * SS, True); tw = d.textlength(lab, font=f)
    lx = min(max(x - tw / 2, px), px + pw - tw); ly = y - 54 * SS if y - 54 * SS > py else y + 20 * SS
    d.rounded_rectangle([lx - 10 * SS, ly - 6 * SS, lx + tw + 10 * SS, ly + 36 * SS], radius=12 * SS, fill=(18, 16, 34, 215))
    d.text((lx, ly), lab, font=f, fill=(255, 255, 255, 255))
    # Caption
    title = (district_name or v.get('d') or 'District') + ' district'
    d.text((56 * SS, h - 150 * SS), title, font=font(46 * SS, True), fill=(255, 255, 255, 255))
    sub = state_name or v.get('st', '')
    if v.get('e'):
        sub += f"  ·  village at {int(float(v['e'])):,} m"
    d.text((56 * SS, h - 92 * SS), sub, font=font(26 * SS), fill=(230, 226, 240, 255))
    d.text((56 * SS, h - 48 * SS), ('District photo  ·  ' if photo_img is not None else '') + 'Pin shows the village location',
           font=font(19 * SS), fill=(210, 204, 226, 235))
    return base.resize((W, H), Image.LANCZOS)


# ---------------------------------------------------------------- run
def villages():
    out = []
    for region in json.loads((DIR / 'manifest.json').read_text())['regions']:
        out += json.loads((DIR / (region + '.json')).read_text(encoding='utf-8'))['villages']
    return out


def run(out_dir, cache, max_n=3000, only=None, shapes=None, pools=None, image_loader=None, remaining_file=None):
    from PIL import Image
    store = DIR / 'maps.json'
    db = json.loads(store.read_text()) if store.exists() else {'schema': 1, 'maps': {}}
    images = json.loads((DIR / 'images.json').read_text()).get('images', {}) if (DIR / 'images.json').exists() else {}
    own = {vid: i['f'] for vid, i in images.items() if i.get('kind') == 'photo'}
    shapes = shapes or load_boundaries(cache)
    image_loader = image_loader or (lambda url: Image.open(io.BytesIO(fetch(url))))
    # Every village without its own photo, with its real district (point-in-polygon).
    rows = []
    for v in villages():
        if v['id'] in own or (only and v['id'] not in only):
            continue
        lon, lat = float(v['lo']), float(v['la'])
        rows.append((v, shapes.district(lon, lat)[0]))
    needed = sorted({d for _, d in rows if d})
    if pools is None:
        extra = nearby_extra(rows, set(own.values()))
        pools = district_pools(shapes, cache, needed, extra)
    picks = assign_district_photos([(v, d) for v, d in rows if d], pools, set(own.values()))
    done = 0
    out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    for v, dname in rows:
        pick = picks.get(v['id'])
        key = pick[0]['f'] if pick else None
        cur = db['maps'].get(v['id'], {})
        if not only and cur.get('v') == VERSION and cur.get('photo') in (key, f'failed:{key}'):
            continue  # this exact image is already drawn (or its photo would not download; the map alone was drawn)
        if done >= max_n:
            break
        lon, lat = float(v['lo']), float(v['la'])
        sname, srings = shapes.state(lon, lat)
        _, drings = shapes.district(lon, lat)
        if not srings:
            print('no state outline for', v['id'], v['n']); continue
        img = None
        if pick:
            try:
                img = image_loader(pick[0]['t']); time.sleep(0.3)
            except Exception as e:
                print('district photo failed', v['id'], e)
        pic = render(v, sname, srings, shapes.districts_in(srings), dname, drings, img)
        pic.save(out / f"{v['id']}.webp", 'WEBP', quality=78, method=6)
        r, km = (pick if img is not None else (None, None))
        credit = MAP_CREDIT + (f" · District photo: {r['a']}, {r['l']}" + (f', {km:g} km from the village' if km else '') if r else '')
        db['maps'][v['id']] = {'v': VERSION, 'r2': f"villages/maps/{v['id']}.webp", 'district': dname, 'state': sname,
                               'photo': key if r else (f'failed:{key}' if key else None), 'photoKm': km if r else None,
                               'credit': credit[:200], 'licence': r['l'] if r else 'CC BY 4.0',
                               'page': r['p'] if r else 'https://www.geoboundaries.org/'}
        done += 1
        if done % 50 == 0:
            save(db, store)
    save(db, store)
    def current(vid):
        m = db['maps'].get(vid, {}); want = (picks.get(vid) or ({},))[0].get('f')
        return m.get('v') == VERSION and m.get('photo') in (want, f'failed:{want}')
    left = sum(1 for v, _ in rows if not current(v['id']))
    print(f'render_maps: drew {done} location images; {len(db["maps"])} villages have one; {left} still to draw')
    if remaining_file:
        Path(remaining_file).write_text(str(left))
    return db


def nearby_extra(rows, used):
    """Commons photos already found near each district's villages (photos.json), not used as any village's own photo."""
    store = DIR / 'photos.json'
    if not store.exists():
        return {}
    photos = json.loads(store.read_text()).get('photos', {})
    by_id = {v['id']: v for v, _ in rows}
    extra = {}
    for v, d in rows:
        for p in photos.get(v['id'], []):
            if p['f'] in used or not p.get('t') or NOT_PHOTO.search(p['f']) or re.search(r'nasa|earth science and remote sensing', p.get('a', ''), re.I):
                continue
            extra.setdefault(d, []).append({'f': p['f'], 't': p['t'], 'p': p.get('p', ''), 'l': p.get('l', ''), 'a': p.get('a') or 'Unknown author',
                                            'la': float(by_id[v['id']]['la']), 'lo': float(by_id[v['id']]['lo'])})
    return extra


def save(db, store):
    db['built'] = datetime.date.today().isoformat()
    store.write_text(json.dumps(db, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True); ap.add_argument('--cache', default='/tmp/geoboundaries')
    ap.add_argument('--max', type=int, default=3000); ap.add_argument('--only'); ap.add_argument('--remaining')
    a = ap.parse_args()
    run(a.out, a.cache, a.max, set(a.only.split(',')) if a.only else None, remaining_file=a.remaining)
