#!/usr/bin/env python3
"""Compact village index for the RoamWise AI-assistant connector (ChatGPT / Claude).

Reads itinerary-library/villages/<region>.json + photos.json + curated.json and writes
itinerary-library/villages/mcp/<region>.json: only the fields the connector shows, with the
best photo and its credit (Commons licences need author + licence). Small enough for the
Worker to parse per request.

  python3 tools/village-atlas/build_mcp_index.py          # write
  python3 tools/village-atlas/build_mcp_index.py --check  # fail if out of date
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from curate_photos import card_image
ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'itinerary-library', 'villages')
REGIONS = ['kumaon', 'garhwal', 'himachal', 'northeast', 'ladakh']

def load(name):
    with open(os.path.join(ROOT, name), encoding='utf-8') as f:
        return json.load(f)

def near_for_card(v):
    """The two closest features, plus the one that backs the trek and temple tags, so the card can name it."""
    near = v.get('near') or []
    out = near[:2]
    for tag, kinds in (('trek', ('peak', 'pass', 'glacier')), ('temple', ('temple',))):
        hit = next((f for f in near if f[0] in kinds), None)
        if tag in v.get('tags', []) and hit and hit not in out:
            out.append(hit)
    return out


def build():
    photos = load('photos.json').get('photos', {})
    featured = {f['id']: f for f in load('featured.json')['villages']} if os.path.exists(os.path.join(ROOT, 'featured.json')) else {}
    images = load('images.json').get('images', {}) if os.path.exists(os.path.join(ROOT, 'images.json')) else None
    curated = load('curated.json') if os.path.exists(os.path.join(ROOT, 'curated.json')) else {}
    curated = curated.get('villages', curated) if isinstance(curated, dict) else {}
    urls = {}
    up = os.path.join(ROOT, '..', '..', 'villages', 'urls.json')
    if os.path.exists(up):
        urls = json.load(open(up, encoding='utf-8'))
    out = {}
    for region in REGIONS:
        data = load(region + '.json')
        rows = []
        for v in data['villages']:
            c = curated.get(v['id'], {}) if isinstance(curated, dict) else {}
            if c.get('hide'):
                continue
            ph = next((p for p in photos.get(v['id'], []) if p.get('r2')), None)
            row = {
                'id': v['id'], 'n': c.get('nameFix') or v['n'],
                'd': v.get('d', ''), 'e': v.get('e'), 'tags': v.get('tags', []),
                'near': [[k, n, km] for k, n, km in near_for_card(v)],
                'town': v.get('town'), 'rail': v.get('rail'), 'air': v.get('air'),
                'hotels': v.get('hotels', 0), 's': v.get('s', 0),
                'la': round(float(v['la']), 4), 'lo': round(float(v['lo']), 4),
            }
            if v.get('known'):
                row['k'] = 1
            if c.get('hiFix') or v.get('hi'):
                row['hi'] = c.get('hiFix') or v.get('hi')
            if urls.get(v['id']):
                row['u'] = urls[v['id']]
            if region == 'northeast':
                row['st'] = v.get('st', '')
            if v.get('cl'):
                row['cl'] = {'tx': v['cl']['tx'], 'tn': v['cl']['tn'], 'p': v['cl']['p']}
            if images is not None:
                ci = card_image(images.get(v['id']))
                if ci:
                    # [url, credit, kind ('photo' | 'map'), km from the village or null, district]
                    row['img'] = [ci['url'], ci['credit'], ci['kind'], ci['km'], ci['district']]
            elif ph:
                # Legacy: [r2 key, author, licence]. The Worker serves r2 keys under /media/r2/villages/photos/.
                row['ph'] = [ph['r2'], (ph.get('a') or 'Unknown author')[:60], ph.get('l', '')]
            if v['id'] in featured:
                f = featured[v['id']]
                row['feat'] = [f['themes'], f['why'], f['source']]  # [themes, known for, 'editorial' | 'data']
            if c.get('homestays'):
                row['stays'] = [h.get('name', '') for h in c['homestays']][:3]
            rows.append(row)
        rows.sort(key=lambda r: -(r['s'] or 0))
        out[region] = {'schema': 1, 'region': region, 'label': data.get('label', region), 'villages': rows}
    return out

def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n'

def main():
    check = '--check' in sys.argv
    built = build()
    os.makedirs(os.path.join(ROOT, 'mcp'), exist_ok=True)
    stale = []
    for region, obj in built.items():
        path = os.path.join(ROOT, 'mcp', region + '.json')
        text = dump(obj)
        old = open(path, encoding='utf-8').read() if os.path.exists(path) else None
        if old != text:
            stale.append(region)
            if not check:
                open(path, 'w', encoding='utf-8').write(text)
    if check and stale:
        print('build_mcp_index: out of date for ' + ', '.join(stale) + '. Run python3 tools/village-atlas/build_mcp_index.py')
        sys.exit(1)
    print('build_mcp_index: ' + ('OK' if check else 'wrote ' + ', '.join(f'{r} ({len(o["villages"])})' for r, o in built.items())))

if __name__ == '__main__':
    main()
