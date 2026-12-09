"""Village Corner: open facts from Wikidata (CC0) for every atlas village, matched by GeoNames ID (P1566).

Few Indian villages carry a GeoNames ID on Wikidata, so a second pass also matches by place: every Wikidata item
with coordinates in the 0.5-degree tiles around atlas villages, whose English or Hindi label equals the village
name, within 5 km. Writes itinerary-library/villages/wikidata.json: {geonames id: {q, hi, pop, pop_year, en, hiw, img}}.
  q     Wikidata item          hi   Hindi label        pop / pop_year  latest population (Census of India)
  en    English Wikipedia title  hiw  Hindi Wikipedia title  img  Commons image file name
Re-run any time; the pages only show what Wikidata states. Polite: batches of 250, one request at a time."""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'itinerary-library', 'villages')
OUT = os.path.join(SRC, 'wikidata.json')
UA = 'RoamWiseVillageCorner/1.0 (https://roamwise.co.in; support@roamwise.co.in)'
Q = """SELECT ?g ?item ?hi ?pop ?popTime ?en ?hiw ?img WHERE {
  VALUES ?g { %s }
  ?item wdt:P1566 ?g .
  OPTIONAL { ?item rdfs:label ?hi FILTER(LANG(?hi) = "hi") }
  OPTIONAL { ?item p:P1082 ?ps . ?ps ps:P1082 ?pop . OPTIONAL { ?ps pq:P585 ?popTime } }
  OPTIONAL { ?en_ schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?en . }
  OPTIONAL { ?hiw_ schema:about ?item ; schema:isPartOf <https://hi.wikipedia.org/> ; schema:name ?hiw . }
  OPTIONAL { ?item wdt:P18 ?img }
}"""


def run(ids):
    body = urllib.parse.urlencode({'query': Q % ' '.join(f'"{i}"' for i in ids), 'format': 'json'}).encode()
    req = urllib.request.Request('https://query.wikidata.org/sparql', data=body, headers={'User-Agent': UA, 'Accept': 'application/sparql-results+json'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)['results']['bindings']
        except Exception as ex:  # 429/timeouts: back off and retry
            print('retry', attempt, ex, file=sys.stderr); time.sleep(10 * (attempt + 1))
    raise SystemExit('Wikidata unreachable')


TILE = """SELECT ?item ?en ?hi ?coord ?pop ?popTime ?enw ?hiw ?img WHERE {
  SERVICE wikibase:box { ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point(%s %s)"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point(%s %s)"^^geo:wktLiteral . }
  OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en) = "en") }
  OPTIONAL { ?item rdfs:label ?hi FILTER(LANG(?hi) = "hi") }
  OPTIONAL { ?item p:P1082 ?ps . ?ps ps:P1082 ?pop . OPTIONAL { ?ps pq:P585 ?popTime } }
  OPTIONAL { ?enw_ schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enw . }
  OPTIONAL { ?hiw_ schema:about ?item ; schema:isPartOf <https://hi.wikipedia.org/> ; schema:name ?hiw . }
  OPTIONAL { ?item wdt:P18 ?img }
} LIMIT 20000"""


def sparql(q):
    body = urllib.parse.urlencode({'query': q, 'format': 'json'}).encode()
    req = urllib.request.Request('https://query.wikidata.org/sparql', data=body, headers={'User-Agent': UA, 'Accept': 'application/sparql-results+json'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)['results']['bindings']
        except Exception as ex:
            print('retry', attempt, ex, file=sys.stderr); time.sleep(10 * (attempt + 1))
    return []


def norm(s):
    import re, unicodedata
    s = unicodedata.normalize('NFKD', s.lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'[^a-z\u0900-\u097f]', '', re.sub(r'\s*\(.*?\)|,.*$', '', s))


def by_place(villages, out):
    import math
    tiles = {(math.floor(v['la'] * 2) / 2, math.floor(v['lo'] * 2) / 2) for v in villages}
    items = {}
    for n, (la, lo) in enumerate(sorted(tiles)):
        for b in sparql(TILE % (lo, la, lo + 0.5, la + 0.5)):
            q = b['item']['value'].rsplit('/', 1)[1]
            pt = b['coord']['value'].replace('Point(', '').rstrip(')').split()
            it = items.setdefault(q, {'q': q, 'lo': float(pt[0]), 'la': float(pt[1]), 'names': set()})
            for k in ('en', 'hi'):
                if k in b: it['names'].add(norm(b[k]['value']))
            if 'hi' in b: it['hi'] = b['hi']['value']
            if 'enw' in b: it['en'] = b['enw']['value']
            if 'hiw' in b: it['hiw'] = b['hiw']['value']
            if 'img' in b: it['img'] = urllib.parse.unquote(b['img']['value'].rsplit('/', 1)[1])
            if 'pop' in b:
                yr = b.get('popTime', {}).get('value', '')[:4]
                if 'pop' not in it or (yr and yr > it.get('pop_year', '')): it['pop'] = int(float(b['pop']['value'])); it['pop_year'] = yr
        if n % 20 == 0: print(f'tile {n + 1}/{len(tiles)}: {len(items)} items', file=sys.stderr)
        time.sleep(0.5)
    def hav(a, b, c, d):
        r = math.radians
        x = math.sin(r(c - a) / 2) ** 2 + math.cos(r(a)) * math.cos(r(c)) * math.sin(r(d - b) / 2) ** 2
        return 12742 * math.asin(math.sqrt(x))
    grid = {}
    for it in items.values(): grid.setdefault((round(it['la'], 1), round(it['lo'], 1)), []).append(it)
    added = 0
    for v in villages:
        if v['id'] in out: continue
        names = {norm(v['n'])} | ({norm(v['hi'])} if v.get('hi') else set())
        best = None
        for dla in (-0.1, 0, 0.1):
            for dlo in (-0.1, 0, 0.1):
                for it in grid.get((round(v['la'] + dla, 1), round(v['lo'] + dlo, 1)), []):
                    if it['names'] & names:
                        d = hav(v['la'], v['lo'], it['la'], it['lo'])
                        if d <= 5 and (best is None or d < best[0]): best = (d, it)
        if best:
            it = best[1]
            out[v['id']] = {k: it[k] for k in ('q', 'hi', 'en', 'hiw', 'img', 'pop', 'pop_year') if it.get(k)} | {'match': 'place'}
            added += 1
    print(f'by place: {added} more villages matched from {len(items)} Wikidata items', file=sys.stderr)


def main():
    man = json.load(open(os.path.join(SRC, 'manifest.json')))
    villages = []
    for key in man['regions']:
        with open(os.path.join(SRC, key + '.json'), encoding='utf-8') as f:
            villages += json.load(f)['villages']
    gids = [v['id'][2:] for v in villages if v['id'].startswith('gn')]
    out = {}
    for i in range(0, len(gids), 250):
        for b in run(gids[i:i + 250]):
            g = 'gn' + b['g']['value']
            row = out.setdefault(g, {'q': b['item']['value'].rsplit('/', 1)[1]})
            if 'hi' in b: row['hi'] = b['hi']['value']
            if 'en' in b: row['en'] = b['en']['value']
            if 'hiw' in b: row['hiw'] = b['hiw']['value']
            if 'img' in b: row['img'] = urllib.parse.unquote(b['img']['value'].rsplit('/', 1)[1])
            if 'pop' in b:
                yr = b.get('popTime', {}).get('value', '')[:4]
                if 'pop' not in row or (yr and yr > row.get('pop_year', '')):
                    row['pop'] = int(float(b['pop']['value'])); row['pop_year'] = yr
        print(f'{min(i + 250, len(gids))}/{len(gids)}', file=sys.stderr); time.sleep(1)
    by_place(villages, out)
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump({'about': 'Wikidata (CC0) facts per atlas village, by GeoNames ID. Generated by tools/village-atlas/enrich_wikidata.py.',
                   'villages': dict(sorted(out.items()))}, f, ensure_ascii=False, indent=0, sort_keys=False)
    print(f'enrich_wikidata: {len(out)} of {len(gids)} villages found on Wikidata; '
          f"{sum('pop' in r for r in out.values())} with population, {sum('en' in r for r in out.values())} with English Wikipedia")


if __name__ == '__main__':
    main()
