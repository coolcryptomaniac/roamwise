"""Village profile model for RoamWise Village Corner pages.

Turns one atlas record (GeoNames place, OSM features, TerraClimate normals) into:
  - best_for: what the village is best for, each with a 0-100 score and a plain reason
  - business: tourism and small-business signals (homestay gap, cafe/workation, trek outfitting, events)
  - months:   good / fair / avoid per month from temperature and rain
  - reach:    estimated road distance and time using hill-road factors (RoamWise's terrain-aware rule)
Every number is computed from open data and labelled as an estimate on the page. Nothing is invented:
no prices, populations, reviews or facilities that the data does not contain."""
import math

MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
KIND_LABEL = {'mountain': 'mountain', 'pass': 'pass', 'temple': 'temple', 'forest': 'forest', 'lake': 'lake',
              'spring': 'spring', 'peak': 'peak', 'glacier': 'glacier', 'waterfall': 'waterfall', 'valley': 'valley', 'cave': 'cave'}
# Region craft and food context shown as "regional products to feature" (well-documented regional traditions only).
REGION_CRAFTS = {
    'kumaon': ['Aipan folk art', 'Kumaoni woollens', 'Bal mithai and singori sweets', 'Hill millets (mandua, jhangora)'],
    'garhwal': ['Garhwali woollens and ringal (hill bamboo) craft', 'Hill millets (mandua, jhangora)', 'Pahadi rajma and herbs'],
    'himachal': ['Kullu shawls and caps', 'Apple and stone-fruit produce', 'Himachali dham cuisine'],
    'northeast': ['Bamboo and cane craft', 'Handloom textiles', 'Tea and organic spices'],
    'ladakh': ['Pashmina wool', 'Apricot produce', 'Thangka painting'],
}


def clamp(x, lo=0, hi=100):
    return max(lo, min(hi, int(round(x))))


def near_of(v, kinds, within=12):
    return [(k, n, km) for k, n, km in (v.get('near') or []) if k in kinds and km <= within]


def month_grade(v):
    cl = v.get('cl')
    if not cl:
        return None
    out = []
    for i in range(12):
        tx, tn, p = cl['tx'][i], cl['tn'][i], cl['p'][i]
        if p >= 250 or tx <= 3:
            g = 'avoid'
        elif p >= 150 or tx <= 9 or tx >= 33 or tn <= -6:
            g = 'fair'
        else:
            g = 'good'
        out.append({'m': MONTHS[i], 'tx': tx, 'tn': tn, 'p': p, 'g': g})
    return out


def best_months(months):
    if not months:
        return []
    return [m['m'] for m in months if m['g'] == 'good']


def road(straight_km, elevation):
    """Straight-line km -> estimated road km and hours on hill roads (twists ~1.6x, 22-28 km/h)."""
    if straight_km is None:
        return None
    factor = 1.7 if elevation >= 1500 else 1.5
    speed = 22 if elevation >= 2200 else 26
    rkm = straight_km * factor
    hrs = rkm / speed
    return {'straight': round(straight_km, 1), 'road_km': int(round(rkm / 5.0) * 5) or int(round(rkm)), 'hours': round(hrs * 2) / 2}


def profile(v):
    e = v.get('e') or 0
    tags = set(v.get('tags') or [])
    town = (v.get('town') or [None, None])[1]
    rail = (v.get('rail') or [None, None])[1]
    hotels = v.get('hotels') or 0
    months = month_grade(v)
    good = best_months(months)
    temples = near_of(v, {'temple'}, 8)
    lakes = near_of(v, {'lake', 'waterfall', 'spring'}, 10)
    forest = near_of(v, {'forest'}, 8)
    summits = near_of(v, {'peak', 'pass', 'glacier', 'mountain'}, 10)
    big = near_of(v, {'peak', 'glacier', 'pass'}, 15)

    best = []
    rt = {}  # title -> (reason key, args) for the page languages (village_i18n.py)
    # Remote work / workation
    s = 0
    if 1200 <= e <= 2600: s += 40
    elif 900 <= e < 1200 or 2600 < e <= 3000: s += 20
    if town is not None: s += 30 if town <= 15 else 20 if town <= 30 else 5
    s += min(20, len(good) * 2.5)
    if hotels: s += 10
    if town is not None:
        rt['Remote work and long stays'] = ('r_rw_full' if months else 'r_rw_town', {'e': f"{e:,}", 'km': f"{town:g}", 'town': v['town'][0], 'n': len(good)})
    else:
        rt['Remote work and long stays'] = ('r_e', {'e': f"{e:,}"})
    best.append(('Remote work and long stays', clamp(s),
                 f"{e:,} m, {town:g} km from {v['town'][0]} by straight line" + (f", {len(good)} comfortable months a year" if months else '') if town is not None else f"{e:,} m"))
    # Destination wedding / events
    s = 0
    if town is not None: s += 35 if town <= 15 else 22 if town <= 25 else 5
    if rail is not None: s += 25 if rail <= 80 else 15 if rail <= 160 else 0
    if e < 2500: s += 15
    s += min(15, len(good) * 2)
    if lakes or temples: s += 10
    rt['Destination weddings and events'] = (('r_wd_lake' if lakes else 'r_wd'), {'rail': v['rail'][0], 'km': rail}) if rail is not None else ('r_wd_none', {})
    best.append(('Destination weddings and events', clamp(s),
                 f"{v['rail'][0]} railhead about {rail} km away" + (', with a lake or spring nearby' if lakes else '') if rail is not None else 'Access is limited'))
    # Trekking base
    s = 0
    if e >= 3000: s += 45
    elif e >= 2200: s += 35
    elif e >= 1600: s += 15
    s += min(40, len(big) * 15 + len(summits) * 5)
    if 'trek' in tags: s += 15
    reason = (', '.join(n for _, n, _ in big[:2]) + ' within 15 km') if big else (f"{e:,} m elevation")
    rt['Trekking and mountain base'] = ('r_tk', {'names': ', '.join(n for _, n, _ in big[:2])}) if big else ('r_e_elev', {'e': f"{e:,}"})
    best.append(('Trekking and mountain base', clamp(s), reason))
    # Spiritual
    if temples:
        rt['Temples and pilgrimage'] = ('r_tp', {'temple': temples[0][1], 'km': f"{temples[0][2]:g}"})
        best.append(('Temples and pilgrimage', clamp(55 + 15 * len(temples) - 3 * temples[0][2]),
                     f"{temples[0][1]} about {temples[0][2]:g} km away"))
    # Nature
    if forest or lakes:
        rt['Forest, lakes and birding walks'] = ('r_nat', {'names': ', '.join(n for _, n, _ in (forest + lakes)[:2])})
        best.append(('Forest, lakes and birding walks', clamp(45 + 12 * (len(forest) + len(lakes))),
                     ', '.join(n for _, n, _ in (forest + lakes)[:2]) + ' nearby'))
    # Snow
    if months and e >= 1800:
        cold = [m['m'] for m in months if m['tn'] <= 0]
        if cold:
            rt['Snow and winter escapes'] = ('r_snow', {'months_m': cold[:4]})
            best.append(('Snow and winter escapes', clamp(40 + 8 * len(cold) + (e - 1800) / 60),
                         'Nights below 0°C in ' + ', '.join(cold[:4])))
    # Offbeat
    if 'less-visited' in tags and not v.get('known'):
        rt['Offbeat, slow travel'] = ('r_off', {'km': f"{town:g}"}) if town is not None else ('r_off0', {})
        best.append(('Offbeat, slow travel', clamp(60 + min(30, (town or 0))), f"No mapped hotel within 10 km; {town:g} km to the nearest town" if town is not None else 'Far from towns'))
    # Summer escape
    if months:
        may_jun = [m for m in months[4:6]]
        if all(16 <= m['tx'] <= 28 for m in may_jun):
            rt['Summer escape from the plains'] = ('r_sum', {'t': f"{may_jun[0]['tx']}" if may_jun[0]['tx'] == may_jun[1]['tx'] else f"{may_jun[0]['tx']}-{may_jun[1]['tx']}"})
            best.append(('Summer escape from the plains', clamp(70 + (5 if e >= 1800 else 0)),
                         'May-June highs around ' + (f"{may_jun[0]['tx']}°C" if may_jun[0]['tx'] == may_jun[1]['tx'] else f"{may_jun[0]['tx']}-{may_jun[1]['tx']}°C")))
    best.sort(key=lambda x: -x[1])

    # Business and tourism signals
    demand = len(summits) + 2 * len(temples) + 2 * len(lakes) + len(forest) + (3 if v.get('known') else 0) + (v.get('s') or 0) / 5
    gap = demand - 2 * hotels
    business = []
    bt = {}
    n_attr = len(summits) + len(temples) + len(lakes) + len(forest)
    level = 'High' if gap >= 8 else 'Medium' if gap >= 4 else 'Low'
    business.append(('Homestay opportunity', level,
                     f"{hotels} mapped hotel{'s' if hotels != 1 else ''} within 10 km against {len(summits) + len(temples) + len(lakes) + len(forest)} nearby attractions"
                     + ('; few beds for the attractions around it' if level == 'High' else '')))
    bt['Homestay opportunity'] = ('z_hs_gap' if level == 'High' else 'z_hs', {'h': hotels, 'a': n_attr})
    rw = next(x for x in best if x[0].startswith('Remote'))[1]
    business.append(('Workation cafe or co-living', 'High' if rw >= 75 else 'Medium' if rw >= 55 else 'Low',
                     'Comfortable altitude and a town within reach' if rw >= 55 else 'Too remote or extreme for regular remote workers'))
    bt['Workation cafe or co-living'] = ('z_cafe_y' if rw >= 55 else 'z_cafe_n', {})
    tk = next(x for x in best if x[0].startswith('Trekking'))[1]
    business.append(('Guides, porters and trek outfitting', 'High' if tk >= 70 else 'Medium' if tk >= 45 else 'Low',
                     'Base for high trails and passes' if tk >= 45 else 'Gentle day walks rather than treks'))
    bt['Guides, porters and trek outfitting'] = ('z_guide_y' if tk >= 45 else 'z_guide_n', {})
    wd = next(x for x in best if x[0].startswith('Destination'))[1]
    business.append(('Event lawn or small venue', 'High' if wd >= 75 else 'Medium' if wd >= 55 else 'Low',
                     'Reachable for guests and suppliers' if wd >= 55 else 'Guests and suppliers would struggle to reach it'))
    bt['Event lawn or small venue'] = ('z_venue_y' if wd >= 55 else 'z_venue_n', {})
    if temples:
        bt['Pilgrim stays and prasad shops'] = ('z_temples', {'n': len(temples)})
        business.append(('Pilgrim stays and prasad shops', 'Medium' if len(temples) == 1 else 'High', f"{len(temples)} temple{'s' if len(temples) > 1 else ''} within 8 km"))
    attractions = len(summits) + len(temples) + len(lakes) + len(forest)
    thin = not (v.get('near') or []) or (v.get('known') and attractions <= 1)
    return {'thin_map': thin, 'best_for': best, 'business': business, 'months': months, 'good_months': good,
            'reach': {'town': road(town, e), 'rail': road(rail, e), 'air': road((v.get('air') or [None, None])[1], e)},
            'crafts': REGION_CRAFTS.get(v.get('r'), []), 'best_t': rt, 'business_t': bt}


def haversine(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(x))
