#!/usr/bin/env python3
"""Choose ONE honest image for every atlas village and write itinerary-library/villages/images.json.

photos.json is the raw list of Commons candidates near each village. Many are wrong for a village card:
astronaut photos taken from the International Space Station are geotagged with ground coordinates, and the
same landscape is often the "nearest photo" for a dozen neighbouring villages. This step:

  1. drops space, satellite and map images,
  2. gives each photo to the ONE village it was taken closest to (a photo is never reused),
  3. keeps a village photo only within MAX_KM and records the distance so cards can say "1.4 km away",
  4. prefers photos linked from the village's own Wikidata item (source 'wikidata'), which are exact,
  5. otherwise falls back to the rendered district map (maps.json, built by render_maps.py).

  python3 tools/village-atlas/curate_photos.py           # write images.json
  python3 tools/village-atlas/curate_photos.py --stats   # print counts only
"""
import json, re, sys, datetime, argparse
from pathlib import Path

DIR = Path(__file__).resolve().parents[2] / 'itinerary-library' / 'villages'
MEDIA = 'https://roamwise-api.founder-f53.workers.dev/media/r2/'
MAX_KM = 3.0
EXACT = ('picked', 'wikidata', 'category')  # chosen by hand in photo-picks.json, or linked from the village's own Wikidata item
SPACE = re.compile(r'^ISS\d|\bISS0\d|view of (earth|india|the himalaya)|from (the )?(iss|space)|astronaut|satellite|landsat|sentinel-?\d|'
                   r'modis|terra ?(sat|modis)|copernicus|\bmap\b|locator|topographic|relief|\.svg$', re.I)
SPACE_AUTHOR = re.compile(r'earth science and remote sensing|nasa|esa\b|jaxa|copernicus', re.I)

# The nearest geotagged file is often a butterfly, a bird or a plate of food: a fine photo, but not of the village.
# iNaturalist imports are "Genus species 94350014.jpg"; species plates carry "(Author, 1758)".
NOT_PLACE = re.compile(r'[a-z]+,? \(?1[789]\d\d\)|'
                       r'\b(wings?|puddling|basking|nectaring|butterfl(y|ies)|moth|dead specimen|matting of)\b|'
                       r'\b(swallow|magpie|flycatcher|jay|siva|sibia|barbet|monal|vulture|eagle|ladybird|leopard|jackal|monkey|marmots?|birdandsnow|yak)\b|'
                       r'^(pinus|pegia|viola|thalictrum|ardisia|gastrochilus|cyclidia|cissa|dahlia|flower)\b|mallow|barberry|'
                       r'\b(thali|roti making|tea \(chai\)|namkeen|sawchiar|ford figo|wiki session)', re.I)
PLACE_WORD = r'temple|mandir|gompa|monastery|village|valley|waterfall|falls|roads?|bridge|lake|river|fort|glacier|peak|hills?|ridge|ranges?|weather|view|mountains?|snow|sunset|clouds?|hymns|huts'
NOT_PLACE_CASED = re.compile(r'^(?!.*\b(' + PLACE_WORD + r')\b)[A-Z][a-z]+ [a-z]{4,}( [a-z]+)? \(?\d{6,}|^[A-Z][a-z]+ [a-z]{4,} - .+ - \d{6,}')


def ok(p):
    if p.get('src') == 'picked':
        return True
    return not (NOT_PLACE.search(p.get('f', '')) or NOT_PLACE_CASED.search(p.get('f', '')) or SPACE.search(p.get('f', '')) or SPACE_AUTHOR.search(p.get('a', '')))


def load(name, default=None):
    f = DIR / name
    return json.loads(f.read_text(encoding='utf-8')) if f.exists() else default


def villages():
    out = []
    for region in load('manifest.json')['regions']:
        out += load(region + '.json')['villages']
    return out


def choose(photos, maps, vids):
    """Return {village id: image}. Each Commons file is the main image of one village at most.

    Exact photos (from the village's own Wikidata item) are taken first. Then every remaining
    (village, nearby photo) pair is considered from the shortest distance up, and a pair is used only
    when both the village and the photo are still free, so a shared view goes to the village
    it was taken closest to, unless that village already has its own picture.
    """
    pick, used = {}, set()
    for vid in vids:
        exact = [p for p in photos.get(vid, []) if p.get('src') in EXACT and ok(p) and p['f'] not in used]
        exact.sort(key=lambda p: (p.get('src') != 'picked', -(p.get('w', 0) >= p.get('h', 0)) * p.get('w', 0) * p.get('h', 0)))
        if exact:
            pick[vid] = exact[0]; used.add(exact[0]['f'])
    pairs = [(p['km'], -(p.get('w', 0) * p.get('h', 0)), vid, p) for vid in vids for p in photos.get(vid, [])
             if p.get('src') not in EXACT and ok(p) and p.get('km') is not None and p['km'] <= MAX_KM]
    # Commons photos first; Mapillary street-level photos only for villages still without one.
    for km, _, vid, p in sorted(pairs, key=lambda x: (x[3].get('src') == 'mapillary',) + x[:3]):
        if vid not in pick and p['f'] not in used:
            pick[vid] = p; used.add(p['f'])
    best = {}
    for vid in vids:
        p = pick.get(vid)
        if p:
            best[vid] = {'kind': 'photo', 'src': p.get('src', 'geosearch'), 'f': p['f'], 'km': None if p.get('src') in EXACT else p.get('km'),
                         'r2': p.get('r2'), 't': p.get('t'), 'a': p.get('a') or 'Unknown author', 'l': p.get('l', ''), 'p': p.get('p', '')}
        elif maps.get(vid):
            m = maps[vid]
            best[vid] = {'kind': 'map', 'r2': m['r2'], 'district': m.get('district'), 'a': m.get('credit', ''), 'l': m.get('licence', ''),
                         'p': m.get('page', '')}
    return best


def card_image(img):
    """{'url','kind','credit','licence','page','km','district'} for a chosen image, or None."""
    if not img:
        return None
    if not img.get('r2'):
        return None  # cards and pages only show images served from RoamWise's own R2 (see mirror())
    url = MEDIA + img['r2']
    if img['kind'] == 'photo':
        via = 'Mapillary' if img.get('src') == 'mapillary' else 'Wikimedia Commons'
        credit = 'Photo: ' + (img.get('a') or 'Unknown author')[:60] + (', ' + img['l'] if img.get('l') else '') + ', via ' + via
    else:
        credit = img.get('a') or 'Map: geoBoundaries (CC BY 4.0)'
    return {'url': url, 'kind': img['kind'], 'credit': credit[:170], 'licence': img.get('l', ''), 'page': img.get('p', ''),
            'km': img.get('km'), 'district': img.get('district')}


def mirror(best, photos, out):
    """Save R2 copies of chosen photos that only had a Commons link, so cards never depend on Commons uptime."""
    import fetch_photos as fp
    n = 0
    for vid, b in best.items():
        if b['kind'] != 'photo' or b.get('r2') or not b.get('t'):
            continue
        rec = next((p for p in photos.get(vid, []) if p['f'] == b['f']), None)
        if rec is None:
            continue
        fp.save_copies(vid + '-c', [rec], Path(out))  # villages/photos/<id>-c-0.webp
        if rec.get('r2'):
            b['r2'] = rec['r2']; n += 1
    return n


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--stats', action='store_true'); ap.add_argument('--download')
    a = ap.parse_args()
    db = load('photos.json', {})
    photos = db.get('photos', {})
    maps = load('maps.json', {}).get('maps', {})
    vids = [v['id'] for v in villages()]
    for vid, pk in load('photo-picks.json', {'picks': {}})['picks'].items():  # hand-picked, licence checked by a person
        kept = photos.get(vid, [])
        # An automatic match may list an R2 copy that never arrived (Mukteshwar did), so a pick only
        # trusts the '-c-' copy that mirror() makes for it.
        old = next((p for p in kept if p['f'] == pk['f']), {})
        photos[vid] = [{**pk, 'km': None, 'src': 'picked', **({'r2': old['r2']} if '-c-' in (old.get('r2') or '') else {})}] + [p for p in kept if p['f'] != pk['f']]
    best = choose(photos, maps, vids)
    kinds = {k: sum(1 for b in best.values() if b['kind'] == k) for k in ('photo', 'map')}
    exact = sum(1 for b in best.values() if b['kind'] == 'photo' and (b['src'] in EXACT or (b['km'] or 0) <= 1))
    print(f"curate_photos: {len(vids)} villages · {kinds['photo']} with their own photo ({exact} exact or within 1 km) · "
          f"{kinds['map']} with a district map · {len(vids) - len(best)} with nothing yet")
    if a.stats:
        return
    if a.download:
        n = mirror(best, photos, a.download)
        if n:
            (DIR / 'photos.json').write_text(json.dumps(db, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
        print(f'curate_photos: saved {n} R2 copies of chosen photos')
    (DIR / 'images.json').write_text(json.dumps({'schema': 1, 'built': datetime.date.today().isoformat(), 'maxKm': MAX_KM, 'images': best},
                                                ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    main()
