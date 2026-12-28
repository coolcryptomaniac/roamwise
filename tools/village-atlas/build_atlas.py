#!/usr/bin/env python3
"""RoamWise Village Atlas builder — open data only, every fact computed, nothing invented.

Source: GeoNames India dump (CC BY 4.0, https://www.geonames.org) — populated places with coordinates,
SRTM elevation and district, plus mountains, passes, glaciers, lakes, temples, waterfalls, hot springs,
rail stations, airports and hotels used to COMPUTE each village's facts (straight-line distances).

Selection (Kumaon and Garhwal first): hill villages above a regional elevation floor, scored by real nearby
features, then spatially thinned so the list covers whole valleys instead of one cluster.

Writes itinerary-library/villages/ (mirrored to R2 by r2-mirror-site-media.yml):
  manifest.json              regions, counts, sources, schema
  <region>.json              compact village records for that region (paged by the app)
Curated team edits live in itinerary-library/villages/curated.json and are merged on every build.

Usage: python3 tools/village-atlas/build_atlas.py [--geonames DIR] [--check]
"""
import argparse, csv, json, math, sys, urllib.request, zipfile, io, hashlib, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'itinerary-library' / 'villages'
SCHEMA = 1
# region: (states admin1, districts admin2 or None=all, min elevation m, quota, min spacing km, label, hi)
REGIONS = {
    'kumaon': (['39'], ['062', '063', '064', '065', '066'], 1000, 755, 1.6, 'Kumaon', 'कुमाऊँ'),
    'garhwal': (['39'], ['056', '057', '058', '059', '060', '061'], 1000, 752, 1.6, 'Garhwal', 'गढ़वाल'),
    'himachal': (['11'], None, 1200, 600, 3.0, 'Himachal Pradesh', 'हिमाचल प्रदेश'),
    'northeast': (['29', '30', '18', '20', '17', '31'], None, 500, 420, 3.0, 'North East', 'पूर्वोत्तर'),
    'ladakh': (['41'], None, 2500, 160, 3.0, 'Ladakh', 'लद्दाख'),
}
FEATURE = {  # GeoNames code → (kind shown in the app, scoring weight, search radius km)
    'PK': ('peak', 3, 15), 'MT': ('mountain', 2, 12), 'PASS': ('pass', 3, 15), 'GLCR': ('glacier', 4, 20), 'LK': ('lake', 3, 12),
    'FLLS': ('waterfall', 3, 10), 'TMPL': ('temple', 2, 8), 'SPNG': ('spring', 2, 8), 'CAVE': ('cave', 2, 10), 'MNMT': ('monument', 1, 8),
    'VAL': ('valley', 1, 10), 'FRST': ('forest', 1, 8), 'RSRT': ('resort', 0, 10), 'HTL': ('hotel', 0, 10),
}
# Well-known rural destinations that must be in the atlas when GeoNames has them (name or alternate spelling).
FAMOUS = {
    'kumaon': ['munsiyari', 'munsyari', 'kausani', 'jageshwar', 'khati', 'dhakuri', 'gunji', 'kuti', 'kuthi', 'dhanachuli', 'pangot', 'binsar', 'chaukori',
               'didihat', 'sattal', 'mukteshwar', 'ramgarh', 'jalna', 'shitlakhet', 'lohaghat', 'abbott mount', 'patal bhuvaneshwar', 'bageshwar', 'kapkot', 'loharkhet',
               # trek trailheads (Village Corner trek routes)
               'milam', 'lilam', 'namik', 'martoli',
               'bari chhina', 'peora'],
    'garhwal': ['mana', 'harsil', 'gangi', 'chopta', 'khirsu', 'lansdowne', 'auli', 'saur', 'sankri', 'osla', 'kalap', 'lohajung', 'wan', 'ghes', 'ukhimath',
                'sari', 'triyuginarayan', 'niti', 'malari', 'dharali', 'mukhba', 'raithal', 'dayara', 'jakhol', 'dodital', 'agoda', 'kanatal', 'dhanaulti',
                'ghangaria', 'govindghat', 'gangotri', 'gaurikund', 'ransi', 'lata', 'kanol', 'gwaldam', 'kharsali'],
    'himachal': ['malana', 'chitkal', 'chitkul', 'kibar', 'kibber', 'pangi', 'kalpa', 'sangla', 'rakchham', 'dhankar', 'tabo', 'langza', 'komic', 'nako',
                 'jibhi', 'shoja', 'gushaini', 'barot', 'bir', 'tosh', 'kalga', 'pulga', 'naggar', 'jana', 'chhitkul', 'kaza', 'sethan', 'prashar',
                 'barshaini', 'kasol', 'bharmour', 'kugti', 'thangi', 'jaon', 'vashisht'],
    'northeast': ['lachung', 'lachen', 'yuksom', 'pelling', 'ziro', 'hong', 'mechuka', 'tawang', 'dirang', 'mawlynnong', 'nongriat', 'khonoma', 'dzukou', 'reiek', 'sandakphu'],
    'ladakh': ['turtok', 'turtuk', 'hanle', 'hemis', 'diskit', 'hunder', 'lamayuru', 'alchi', 'likir', 'korzok', 'sumur', 'panamik', 'stok', 'chilling'],
}
# Where the well-known place of a common name actually is. GeoNames often has several villages called Auli, Chopta,
# Binsar or Saur; without this the build picked the lowest one, e.g. an Auli in Dehradun instead of the ski slope
# above Joshimath. The nearest same-name candidate within 20 km of these points wins.
FAMOUS_AT = {
    'auli': (30.528, 79.566), 'chopta': (30.485, 79.213), 'binsar': (29.704, 79.752), 'sari': (30.505, 79.130), 'saur': (31.080, 78.170),
    'wan': (30.160, 79.620), 'ghes': (30.130, 79.660), 'osla': (31.080, 78.330), 'gangi': (30.680, 78.840), 'khirsu': (30.170, 78.860),
    'lata': (30.496, 79.713), 'mana': (30.771, 79.493), 'ransi': (30.583, 79.145), 'gunji': (30.179, 80.858), 'kuti': (30.310, 80.760),
    'khati': (30.113, 79.984), 'pangot': (29.420, 79.420), 'lohajung': (30.115, 79.585), 'martoli': (30.350, 80.200), 'milam': (30.430, 80.150),
    'lilam': (30.210, 80.200), 'namik': (30.095, 80.087), 'sankri': (31.075, 78.183), 'jakhol': (31.120, 78.250), 'kharsali': (31.000, 78.460),
    'agoda': (30.835, 78.470), 'raithal': (30.820, 78.600), 'dharali': (31.040, 78.790), 'mukhba': (31.030, 78.730), 'malari': (30.680, 79.890),
    'niti': (30.780, 79.860), 'triyuginarayan': (30.650, 78.980), 'gaurikund': (30.660, 79.032), 'ukhimath': (30.520, 79.100),
    'chaukori': (29.880, 80.030), 'kanol': (30.330, 79.590), 'ramgarh': (29.437, 79.553), 'jalna': (29.450, 79.720),
    'bari chhina': (29.6434, 79.7530), 'peora': (29.4961, 79.6533),
    'bir': (32.040, 76.720), 'naggar': (32.120, 77.170), 'tosh': (32.020, 77.450), 'kalga': (32.000, 77.430), 'pulga': (32.000, 77.430),
    'thangi': (31.555, 78.483), 'jaon': (31.646, 77.168), 'kugti': (32.420, 76.630), 'barot': (31.970, 76.830), 'kalpa': (31.540, 78.260),
    'sangla': (31.420, 78.260), 'nako': (31.880, 78.630), 'tabo': (32.090, 78.380), 'kibar': (32.330, 78.010), 'kibber': (32.330, 78.010),
    'langza': (32.270, 78.080), 'komic': (32.250, 78.090), 'dhankar': (32.090, 78.220), 'jana': (32.140, 77.200),
}
# Every Uttarakhand district keeps at least this many villages. The score counts mapped features, and GeoNames maps
# Nainital and Almora far better than Pithoragarh, Uttarkashi or Tehri, so on score alone those almost vanished
# (Pithoragarh had 9 villages). Villages are only ADDED for this; nobody loses a page.
DISTRICT_MIN = {'kumaon': 40, 'garhwal': 40}
# Out-of-date or misspelt source names -> the name travellers know. Towns, features and districts only.
NAME_FIX = {'Naini Tal': 'Nainital', 'Kulu': 'Kullu', 'Darjiling': 'Darjeeling',
            "Imperial Bacteriological Labratory's Forest": 'Mukteshwar forest (old Imperial Bacteriological Laboratory)'}
# Same, but the name is common elsewhere: (name, lat, lon) within 3 km. Cheena/China Peak was renamed after 1962.
NAME_FIX_AT = [('China', 29.4044, 79.4423, 'Naina Peak')]
UT_BOX = (28.7, 31.5, 77.5, 81.1)
# Geographic sanity box per region: some GeoNames records carry a wrong state code (e.g. a Tamil Nadu village coded 18)
BOX = {'kumaon': UT_BOX, 'garhwal': UT_BOX, 'himachal': (30.3, 33.3, 75.5, 79.1), 'northeast': (21.5, 29.6, 87.9, 97.5), 'ladakh': (32.2, 36.1, 75.2, 80.5)}  # old GeoNames records still carry the pre-2000 Uttar Pradesh code (36) here
STATE = {'39': 'Uttarakhand', '11': 'Himachal Pradesh', '29': 'Sikkim', '30': 'Arunachal Pradesh', '18': 'Meghalaya', '20': 'Nagaland',
         '17': 'Manipur', '31': 'Mizoram', '41': 'Ladakh'}
KUMAON_GARHWAL_DISTRICT = {'056': 'Uttarkashi', '057': 'Chamoli', '058': 'Rudraprayag', '059': 'Tehri Garhwal', '060': 'Dehradun', '061': 'Pauri Garhwal',
                           '062': 'Pithoragarh', '063': 'Bageshwar', '064': 'Almora', '065': 'Champawat', '066': 'Nainital'}


def hav(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))


class Grid:
    """Tiny spatial hash for 'nearest X' queries on tens of thousands of points."""
    def __init__(self, pts, cell=0.25):
        self.cell, self.g = cell, {}
        for p in pts:
            self.g.setdefault((int(p['la'] // cell), int(p['lo'] // cell)), []).append(p)

    def near(self, la, lo, km):
        r = int(km / (111 * self.cell)) + 1; ci, cj = int(la // self.cell), int(lo // self.cell); out = []
        for i in range(ci - r, ci + r + 1):
            for j in range(cj - r, cj + r + 1):
                for p in self.g.get((i, j), ()):
                    d = hav(la, lo, p['la'], p['lo'])
                    if d <= km: out.append((d, p))
        out.sort(key=lambda x: x[0]); return out

    def nearest(self, la, lo, start=15, limit=400):
        km = start
        while km <= limit:
            hits = self.near(la, lo, km)
            if hits: return hits[0]
            km *= 2
        return None


def fix_name(n, la, lo):
    for name, a, b, new in NAME_FIX_AT:
        if n == name and hav(la, lo, a, b) <= 3: return new
    return NAME_FIX.get(n, n)


def purpose_tags(e, town_km, rail_km, hotels, nearby, known=False, trek_start=False):
    """What a village suits. A tag most villages carry tells a traveller nothing, so each needs a real reason."""
    def within(kinds, km): return any(k in kinds and d <= km for k, _, d in nearby)
    town = town_km if town_km is not None else 999
    tags = []
    if 1200 <= e <= 2600 and town <= 15: tags.append('remote-work')
    # Guests need beds: a mapped hotel within 10 km, a town close enough to host them, or an established destination
    # (GeoNames maps few hotels, e.g. none in Mukteshwar).
    if e <= 2400 and town <= 25 and rail_km is not None and rail_km <= 160 and (hotels > 0 or town <= 8 or known): tags.append('wedding')
    # A lake or a far-off summit is a view, not a trek.
    if trek_start or e >= 2600 or within({'glacier'}, 15) or within({'peak', 'pass'}, 6): tags.append('trek')
    # An established destination with no mapped hotel is a gap in the map, not an undiscovered village.
    if town_km is not None and town_km >= 25 and hotels == 0 and not known: tags.append('less-visited')
    if e >= 2200: tags.append('snow')
    if within({'temple'}, 8): tags.append('temple')
    return tags


def devanagari(alts):
    for a in alts.split(','):
        if any('ऀ' <= ch <= 'ॿ' for ch in a): return a.strip()
    return ''


def admin2_names(gdir):
    path = Path(gdir) / 'admin2Codes.txt'
    if not path.exists():
        path.write_bytes(urllib.request.urlopen(urllib.request.Request('https://download.geonames.org/export/dump/admin2Codes.txt', headers={'User-Agent': 'RoamWiseVillageAtlas/1.0'}), timeout=300).read())
    out = {}
    for line in path.read_text(encoding='utf-8').splitlines():
        parts = line.split('\t')
        if parts[0].startswith('IN.'): out[parts[0][3:]] = NAME_FIX.get(parts[2] or parts[1], parts[2] or parts[1])
    return out


def load(gdir):
    path = Path(gdir) / 'IN.txt'
    if not path.exists():
        data = urllib.request.urlopen(urllib.request.Request('https://download.geonames.org/export/dump/IN.zip', headers={'User-Agent': 'RoamWiseVillageAtlas/1.0'}), timeout=300).read()
        zipfile.ZipFile(io.BytesIO(data)).extract('IN.txt', gdir)
    places, feats, towns, rail, air = [], [], [], [], []
    for r in csv.reader(open(path, encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE):
        try: la, lo = float(r[4]), float(r[5])
        except ValueError: continue
        code, pop = r[7], int(r[14] or 0)
        rec = {'id': int(r[0]), 'n': r[2] or r[1], 'alt': [a.strip().lower() for a in r[3].split(',') if a.strip()][:12], 'la': la, 'lo': lo, 'a1': r[10], 'a2': r[11], 'e': int(r[16]) if r[16].lstrip('-').isdigit() else None,
               'hi': devanagari(r[3]), 'pop': pop, 'code': code}
        if r[6] != 'P' or code in ('PPLA', 'PPLA2', 'PPLA3') or pop >= 10000: rec['n'] = fix_name(rec['n'], la, lo)
        if r[6] == 'P':
            if code in ('PPLA', 'PPLA2', 'PPLA3') or pop >= 10000: towns.append(rec)
            if code in ('PPL', 'PPLX', 'PPLA3', 'PPLA4') and pop < 15000: places.append(rec)
        elif code in FEATURE: feats.append(rec)
        elif code == 'RSTN': rail.append(rec)
        elif code == 'AIRP': air.append(rec)
    return places, feats, towns, rail, air


def fix_states(places):
    """Hill places inside Uttarakhand still coded 36 (old UP) or uncoded: re-home them and borrow the district of
    their nearest correctly coded Uttarakhand neighbours (majority of 7). Plains below 900 m are left alone."""
    coded = [p for p in places if p['a1'] == '39' and p['a2']]
    G = Grid(coded, 0.2)
    for p in places:
        if p['a1'] in ('36', '') and p['e'] and p['e'] >= 900 and UT_BOX[0] <= p['la'] <= UT_BOX[1] and UT_BOX[2] <= p['lo'] <= UT_BOX[3]:
            near = G.near(p['la'], p['lo'], 25)[:7]
            if not near: continue
            votes = {}
            for _, q in near: votes[q['a2']] = votes.get(q['a2'], 0) + 1
            p['a1'], p['a2'], p['moved'] = '39', max(votes, key=votes.get), True


def build(gdir, check=False):
    places, feats, towns, rail, air = load(gdir)
    fix_states(places); A2 = admin2_names(gdir)
    FG, TG, RG, AG = Grid(feats), Grid(towns), Grid(rail, 0.5), Grid(air, 1.0)
    curated = json.loads((OUT / 'curated.json').read_text(encoding='utf-8')) if (OUT / 'curated.json').exists() else {'villages': {}}
    # A rebuild must not throw away climate normals added by enrich_climate.py (8 Dec 2026 lost all of them
    # when the climate server was unreachable on the same run). Carry them over by village id.
    prev_climate = {}
    for f in OUT.glob('*.json'):
        try:
            for v in json.loads(f.read_text(encoding='utf-8')).get('villages', []):
                if isinstance(v, dict) and v.get('cl'): prev_climate[v['id']] = v['cl']
        except Exception:
            pass
    manifest = {'schema': SCHEMA, 'built': datetime.date.today().isoformat(), 'regions': {}, 'total': 0,
                'sources': [{'name': 'GeoNames', 'url': 'https://www.geonames.org/', 'licence': 'CC BY 4.0'}],
                'notes': ['Distances are straight-line (as the crow flies), not road distance.',
                          'Tags are computed from elevation and nearby mapped features; RoamWise has not visited or verified each village.',
                          '"Less-visited" means far from towns with no hotel mapped nearby — not that nobody has been there.']}
    # Published trek start points, and villages our own notes describe as trek bases (Munsiyari, Namik...).
    trek_starts = [t['start'][1:] for t in json.loads((OUT / 'treks.json').read_text(encoding='utf-8'))['treks']]
    trek_known = {(e['r'], e['n']) for e in json.loads((OUT / 'featured-editorial.json').read_text(encoding='utf-8'))['villages'] if 'trek' in e['themes']}
    written = {}
    for key, (states, districts, floor, quota, spacing, label, hi) in REGIONS.items():
        cand = []
        for p in places:
            if p['a1'] not in states or (districts and p['a2'] not in districts) or p['e'] is None or p['e'] < floor: continue
            if key != 'ladakh' and p['e'] > 4500: continue  # implausible for a permanent village: a mis-placed point
            bx = BOX[key]
            if not (bx[0] <= p['la'] <= bx[1] and bx[2] <= p['lo'] <= bx[3]): continue  # wrong state code in the source
            near = FG.near(p['la'], p['lo'], 20)
            score, seen, nearby, hotels = p['e'] / 1000, set(), [], 0
            for d, f in near:
                kind, w, rad = FEATURE[f['code']]
                if d > rad: continue
                if kind in ('hotel', 'resort'): hotels += 1; continue
                if (kind, f['n']) in seen: continue
                seen.add((kind, f['n'])); score += w * (1 - d / (rad + 1)); nearby.append([kind, f['n'], round(d, 1)])
            t = TG.nearest(p['la'], p['lo'])
            town_km = t[0] if t else 99
            score += min(town_km, 40) / 25  # reward some remoteness, capped
            cand.append((score, p, nearby[:6], hotels, t))
        famous = set(FAMOUS.get(key, []))
        def is_famous(p): return p['n'].lower() in famous or any(a in famous for a in p.get('alt', []))
        # famous villages first (best-scoring duplicate of each name), then everything else by score
        best_famous = {}
        def fame_key(c):
            nm = c[1]['n'].lower()
            at = FAMOUS_AT.get(nm) or next((FAMOUS_AT[a] for a in c[1].get('alt', []) if a in FAMOUS_AT), None)
            if at:  # the known place: nearest same-name point, if any lies within 20 km
                km = hav(at[0], at[1], c[1]["la"], c[1]["lo"])
                return (0, km) if km <= 20 else (2, km)
            return (1, c[1]['e'])  # otherwise the lower one: stray GeoNames points sit on ridges
        for c in cand:
            if is_famous(c[1]):
                nm = c[1]['n'].lower()
                if nm not in best_famous or fame_key(c) < fame_key(best_famous[nm]): best_famous[nm] = c
        for nm in [n for n, c in best_famous.items() if fame_key(c)[0] == 2]:
            del best_famous[nm]  # only far-away namesakes of a pinned place: not the famous one, do not force it in
        fam_ids = {c[1]['id'] for c in best_famous.values()}
        cand.sort(key=lambda x: -x[0])
        cand = list(best_famous.values()) + [c for c in cand if c[1]['id'] not in fam_ids]
        picked, grid = [], {}
        for score, p, nearby, hotels, t in cand:  # spatial thinning so a valley does not take the whole quota
            cell = (round(p['la'] / (spacing / 111)), round(p['lo'] / (spacing / 100)))
            if cell in grid and p['id'] not in fam_ids: continue
            grid[cell] = True; picked.append((score, p, nearby, hotels, t))
            if len(picked) >= quota: break
        if DISTRICT_MIN.get(key):  # top up thinly mapped districts, best-scoring first, same spacing
            have = {}
            for c in picked: have[c[1]['a2']] = have.get(c[1]['a2'], 0) + 1
            chosen = {c[1]['id'] for c in picked}
            for c in cand:
                p = c[1]; cell = (round(p['la'] / (spacing / 111)), round(p['lo'] / (spacing / 100)))
                if p['id'] in chosen or cell in grid or have.get(p['a2'], 0) >= DISTRICT_MIN[key]: continue
                grid[cell] = True; picked.append(c); have[p['a2']] = have.get(p['a2'], 0) + 1
        rows = []
        for score, p, nearby, hotels, t in picked:
            r = RG.nearest(p['la'], p['lo'], 25, 800); a = AG.nearest(p['la'], p['lo'], 50, 1600)
            town_km = round(t[0], 1) if t else None
            tags = purpose_tags(p['e'], town_km, r[0] if r else None, hotels, nearby, p['id'] in fam_ids,
                                any(hav(p['la'], p['lo'], a, b) <= 2 for a, b in trek_starts) or (key, p['n']) in trek_known)
            row = {'id': 'gn' + str(p['id']), 'n': p['n'], 'hi': p['hi'], 'r': key, 'd': KUMAON_GARHWAL_DISTRICT.get(p['a2']) if p['a1'] == '39' else A2.get(p['a1'] + '.' + p['a2'], ''), 'st': STATE.get(p['a1'], ''),
                   'la': round(p['la'], 4), 'lo': round(p['lo'], 4), 'e': p['e'], 'tags': tags, 'near': nearby,
                   'town': [t[1]['n'], town_km] if t else None, 'rail': [r[1]['n'], round(r[0])] if r else None,
                   'air': [a[1]['n'], round(a[0])] if a else None, 'hotels': hotels, 's': round(score, 2)}
            if p['id'] in fam_ids: row['known'] = True
            cur = curated['villages'].get(row['id'])
            if cur:
                if cur.get('hidden'): continue
                for k in ('homestays', 'note', 'photo', 'verified', 'nameFix', 'hiFix'):
                    if k in cur: row[k] = cur[k]
                if cur.get('nameFix'): row['n'] = cur['nameFix']
                if cur.get('hiFix'): row['hi'] = cur['hiFix']
            if row['id'] in prev_climate: row['cl'] = prev_climate[row['id']]  # keep climate normals across rebuilds
            rows.append(row)
        body = json.dumps({'schema': SCHEMA, 'region': key, 'label': label, 'hi': hi, 'villages': rows}, ensure_ascii=False, separators=(',', ':'))
        written[key] = body
        manifest['regions'][key] = {'label': label, 'hi': hi, 'count': len(rows), 'file': key + '.json', 'sha': hashlib.sha256(body.encode()).hexdigest()[:16]}
        manifest['total'] += len(rows)
    if check:
        old = json.loads((OUT / 'manifest.json').read_text())
        assert old['schema'] == SCHEMA and old['total'] >= 2000, 'atlas below 2000 villages'
        print('village atlas check OK:', old['total']); return
    OUT.mkdir(parents=True, exist_ok=True)
    if (OUT / 'photos.json').exists():  # keep the photo pointer written by fetch_photos.py
        manifest['photos'] = 'photos.json'
    try:
        prev_manifest = json.loads((OUT / 'manifest.json').read_text())
        if prev_manifest.get('climate') and prev_climate: manifest['climate'] = prev_manifest['climate']
    except Exception:
        pass
    for key, body in written.items(): (OUT / (key + '.json')).write_text(body + '\n', encoding='utf-8')
    (OUT / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(json.dumps({k: v['count'] for k, v in manifest['regions'].items()}), 'total', manifest['total'])


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--geonames', default='/tmp/geonames'); ap.add_argument('--check', action='store_true')
    a = ap.parse_args(); Path(a.geonames).mkdir(parents=True, exist_ok=True); build(a.geonames, a.check)
