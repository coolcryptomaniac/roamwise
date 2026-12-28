#!/usr/bin/env python3
"""Featured villages: the 1-in-10 villages worth a special trip, with what each is known for.

Two sources, merged into itinerary-library/villages/featured.json:
  1. featured-editorial.json: team-written notes (temples, customs, food, heritage, wildlife...).
  2. Data picks, each with a reason taken from the data itself, never invented:
     - trek start villages from treks.json ("Start of the Roopkund trek, 8 days, up to 4,800 m"),
     - villages close to a mapped glacier, waterfall, lake or named peak (GeoNames features).
Editorial villages come first, then data picks by atlas score, up to MAX villages.

  python3 tools/village-atlas/build_featured.py           # write
  python3 tools/village-atlas/build_featured.py --check   # fail if out of date
"""
import json, math, re, sys
from pathlib import Path

DIR = Path(__file__).resolve().parents[2] / 'itinerary-library' / 'villages'
MAX = 200
# feature kind -> (max km, theme, phrase)
NEAR = {'glacier': (6, 'trek', 'Nearest village to the {n} ({km} km)'), 'waterfall': (2, 'river', '{n} {km} km away'),
        'lake': (2, 'lake', '{n} {km} km away')}
SUFFIX = {'glacier': (r'glacier|bamak|gal$', ' glacier'), 'waterfall': (r'falls?$|jharna|prapat', ' waterfall'),
          'lake': (r'(tal|taal|lake|chho|tso|kund|sar|pokhari|pokhri)$', ' lake')}


def label(kind, name):
    pat, add = SUFFIX[kind]
    return name if re.search(pat, name, re.I) else name + add


def hav(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))


def load(name):
    return json.loads((DIR / name).read_text(encoding='utf-8'))


def build():
    villages = []
    for region in load('manifest.json')['regions']:
        for v in load(region + '.json')['villages']:
            villages.append({**v, 'r': region})
    by_name = {}
    for v in villages:
        by_name.setdefault((v['n'], v['r']), []).append(v)
    ed = load('featured-editorial.json')
    out, missing = {}, []
    for e in ed['villages']:
        cands = by_name.get((e['n'], e['r']))
        if not cands:
            missing.append(e['n']); continue
        v = max(cands, key=lambda v: (bool(v.get('known')), v.get('s') or 0))
        out[v['id']] = {'id': v['id'], 'n': v['n'], 'r': v['r'], 'd': v.get('d', ''), 'themes': e['themes'], 'why': e['why'], 'source': 'editorial', 's': v.get('s') or 0}
    # Trek starts: the atlas village at (or within 2 km of) the trek's start point.
    for t in load('treks.json')['treks']:
        name, la, lo = t['start']
        near = [v for v in villages if v['r'] == t['region'] and hav(la, lo, float(v['la']), float(v['lo'])) <= 2.0]
        same = [v for v in near if v['n'].lower() == name.lower()]
        v = (same or sorted(near, key=lambda v: hav(la, lo, float(v['la']), float(v['lo']))) or [None])[0]
        if not v:
            continue
        what = t['name'] if re.search(r'trek|yatra|walk|parikrama|summit', t['name'], re.I) else t['name'] + ' trek'
        line = f"Start of the {what} ({t['days']} {'day' if str(t['days']) == '1' else 'days'}, up to {t['max']:,} m)"
        row = out.setdefault(v['id'], {'id': v['id'], 'n': v['n'], 'r': v['r'], 'd': v.get('d', ''), 'themes': ['trek'], 'why': line + '.', 'source': 'data', 's': v.get('s') or 0})
        row.setdefault('treks', []).append(t['name'])
        if 'trek' not in row['themes']:
            row['themes'].append('trek')
    # Striking named features from the map data: each glacier, lake or waterfall features ONE village, the closest.
    owner = {}
    told = ' '.join(e['why'].lower() + ' ' + e['n'].lower() for e in ed['villages'])
    for v in villages:
        if v['id'] in out or (v['r'] == 'ladakh' and float(v['lo']) < 75.9):  # west of Zanskar: mis-regioned Kashmir points
            continue
        for kind, name, km in v.get('near') or []:
            rule = NEAR.get(kind)
            if rule and km <= rule[0] and name.lower() not in told:
                key = (kind, name)
                if key not in owner or km < owner[key][0]:
                    owner[key] = (km, v)
    picks = {}
    for (kind, name), (km, v) in owner.items():
        row = picks.setdefault(v['id'], {'v': v, 'reasons': [], 'themes': []})
        row['reasons'].append(NEAR[kind][2].format(n=label(kind, name), km=f'{km:g}')); row['themes'].append(NEAR[kind][1])
    for p in sorted(picks.values(), key=lambda p: (-len(p['reasons']), -(p['v'].get('s') or 0))):
        if len(out) >= MAX:
            break
        v = p['v']
        out[v['id']] = {'id': v['id'], 'n': v['n'], 'r': v['r'], 'd': v.get('d', ''), 'themes': list(dict.fromkeys(p['themes'])),
                        'why': '; '.join(p['reasons'][:2]) + '.', 'source': 'data', 's': v.get('s') or 0}
    rows = sorted(out.values(), key=lambda x: (x['source'] != 'editorial', -x['s']))
    pos = {v['id']: (round(float(v['la']), 4), round(float(v['lo']), 4)) for v in villages}
    for r in rows:
        r.pop('s'); r['la'], r['lo'] = pos[r['id']]  # for live road times from a traveller's city
    return {'schema': 1, 'themes': ed['themes'], 'count': len(rows), 'villages': rows}, missing


def main():
    data, missing = build()
    text = json.dumps(data, ensure_ascii=False, indent=0) + '\n'
    f = DIR / 'featured.json'
    if '--check' in sys.argv:
        if not f.exists() or f.read_text(encoding='utf-8') != text:
            print('build_featured: featured.json is out of date. Run python3 tools/village-atlas/build_featured.py'); sys.exit(1)
        print('build_featured: OK'); return
    f.write_text(text, encoding='utf-8')
    ed = sum(1 for v in data['villages'] if v['source'] == 'editorial')
    print(f"build_featured: {data['count']} featured villages ({ed} with team notes)" + (f"; not in the atlas: {', '.join(missing)}" if missing else ''))


if __name__ == '__main__':
    main()
