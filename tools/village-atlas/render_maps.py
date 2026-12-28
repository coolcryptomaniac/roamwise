#!/usr/bin/env python3
"""Location images for villages without their own photo (run in CI).

Each image is 1280x800 WebP: a free-licensed photo OF THE DISTRICT (from the district's Wikidata item) with a
map panel showing the state outline, the district highlighted, and a pin at the village's own coordinates.
Without a district photo the map fills the image. The district is found by point-in-polygon on the village
coordinates, not from the text field, so a mislabelled district is corrected here.

Sources: geoBoundaries gbOpen IND ADM1/ADM2 (CC BY 4.0), Wikidata district images (Commons, free licences).
Writes itinerary-library/villages/maps.json; --out DIR saves the WebP files for R2 (villages/maps/<id>.webp).

  python3 tools/village-atlas/render_maps.py --out /tmp/village-maps [--max 3000] [--only gn123,gn456]
"""
import argparse, io, json, math, os, re, time, datetime, urllib.request, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIR = ROOT / 'itinerary-library' / 'villages'
UA = 'RoamWiseVillageAtlas/1.0 (https://roamwise.co.in; support@roamwise.co.in)'
VERSION = 1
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
def district_photos(shapes, cache, get_json=None):
    """{district shapeName: photo record} from Wikidata districts of India that have an image (P18)."""
    f = Path(cache) / 'district-photos.json'
    if f.exists():
        return json.loads(f.read_text())
    q = ('SELECT ?d ?label ?coord ?img WHERE { ?d wdt:P31/wdt:P279* wd:Q1149652 ; wdt:P625 ?coord ; wdt:P18 ?img . '
         'OPTIONAL { ?d rdfs:label ?label FILTER(lang(?label)="en") } }')
    get_json = get_json or (lambda url, data: json.loads(fetch(url, data, 'application/sparql-results+json')))
    res = get_json('https://query.wikidata.org/sparql', urllib.parse.urlencode({'query': q, 'format': 'json'}).encode())
    picks = {}
    for b in res.get('results', {}).get('bindings', []):
        m = re.match(r'Point\(([-\d.]+) ([-\d.]+)\)', b['coord']['value'])
        if not m:
            continue
        name, _ = shapes.district(float(m.group(1)), float(m.group(2)))
        title = urllib.parse.unquote(b['img']['value'].rsplit('/', 1)[-1]).replace('_', ' ')
        if name and name not in picks and not re.search(r'map|locator|\.svg$', title, re.I):
            picks[name] = {'f': title, 'wd': b['d']['value'], 'label': b.get('label', {}).get('value', name)}
    # Licence and author for each chosen file (Commons, 40 titles per request).
    names = list(picks)
    for i in range(0, len(names), 40):
        chunk = names[i:i + 40]
        params = {'action': 'query', 'format': 'json', 'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata', 'iiurlwidth': 1600,
                  'titles': '|'.join('File:' + picks[n]['f'] for n in chunk)}
        try:
            data = json.loads(fetch('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(params)))
        except Exception as e:
            print('Commons metadata failed:', e); continue
        by_title = {p.get('title', '')[5:]: p for p in (data.get('query', {}).get('pages') or {}).values()}
        norm = {n['from']: n['to'] for n in data.get('query', {}).get('normalized', [])}
        for n in chunk:
            page = by_title.get(norm.get('File:' + picks[n]['f'], 'File:' + picks[n]['f'])[5:])
            info = ((page or {}).get('imageinfo') or [{}])[0]; meta = info.get('extmetadata') or {}
            lic = re.sub(r'<[^>]+>', '', (meta.get('LicenseShortName') or {}).get('value', '')).strip()
            if not re.match(r'^(cc0|public domain|pd|cc by(-sa)?( [\d.]+)?( \w+)?)$', lic, re.I) or not info.get('thumburl'):
                picks.pop(n); continue
            picks[n].update({'t': info['thumburl'], 'p': info.get('descriptionurl', ''), 'l': lic,
                             'a': re.sub(r'<[^>]+>', '', (meta.get('Artist') or {}).get('value', '')).strip()[:80] or 'Unknown author'})
        time.sleep(1)
    f.write_text(json.dumps(picks, ensure_ascii=False))
    return picks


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


def run(out_dir, cache, max_n=3000, only=None, shapes=None, dphotos=None, image_loader=None):
    from PIL import Image
    store = DIR / 'maps.json'
    db = json.loads(store.read_text()) if store.exists() else {'schema': 1, 'maps': {}}
    images = json.loads((DIR / 'images.json').read_text()).get('images', {}) if (DIR / 'images.json').exists() else {}
    shapes = shapes or load_boundaries(cache)
    dphotos = dphotos if dphotos is not None else district_photos(shapes, cache)
    image_loader = image_loader or (lambda url: Image.open(io.BytesIO(fetch(url))))
    photo_cache, done = {}, 0
    out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    for v in villages():
        if done >= max_n:
            break
        if only and v['id'] not in only:
            continue
        if not only and (images.get(v['id'], {}).get('kind') == 'photo' or db['maps'].get(v['id'], {}).get('v') == VERSION):
            continue  # has its own photo, or its map is current
        lon, lat = float(v['lo']), float(v['la'])
        sname, srings = shapes.state(lon, lat)
        dname, drings = shapes.district(lon, lat)
        if not srings:
            print('no state outline for', v['id'], v['n']); continue
        ph = dphotos.get(dname) if dname else None
        img = None
        if ph:
            if dname not in photo_cache:
                try:
                    photo_cache[dname] = image_loader(ph['t']); time.sleep(0.5)
                except Exception as e:
                    print('district photo failed', dname, e); photo_cache[dname] = None
            img = photo_cache[dname]
        pic = render(v, sname, srings, shapes.districts_in(srings), dname, drings, img)
        pic.save(out / f"{v['id']}.webp", 'WEBP', quality=78, method=6)
        credit = MAP_CREDIT + (f" · District photo: {ph['a']}, {ph['l']}" if img is not None else '')
        db['maps'][v['id']] = {'v': VERSION, 'r2': f"villages/maps/{v['id']}.webp", 'district': dname, 'state': sname,
                               'credit': credit[:160], 'licence': ph['l'] if img is not None else 'CC BY 4.0',
                               'page': ph['p'] if img is not None else 'https://www.geoboundaries.org/'}
        done += 1
        if done % 50 == 0:
            save(db, store)
    save(db, store)
    print(f'render_maps: drew {done} location images; {len(db["maps"])} villages have one')
    return db


def save(db, store):
    db['built'] = datetime.date.today().isoformat()
    store.write_text(json.dumps(db, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True); ap.add_argument('--cache', default='/tmp/geoboundaries')
    ap.add_argument('--max', type=int, default=3000); ap.add_argument('--only')
    a = ap.parse_args()
    run(a.out, a.cache, a.max, set(a.only.split(',')) if a.only else None)
