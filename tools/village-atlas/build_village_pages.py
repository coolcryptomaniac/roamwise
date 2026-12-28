#!/usr/bin/env python3
"""Village Corner static pages: /villages/, /villages/<region>/ and one page per village.

Static HTML on GitHub Pages, so every village is a real, shareable, search-indexable page (and the
RoamWise connector links to it). Built from itinerary-library/villages/*.json (atlas + climate),
photos.json (credited Commons photos in R2) and curated.json (team-verified notes and homestays).

  python3 tools/village-atlas/build_village_pages.py          # write villages/
  python3 tools/village-atlas/build_village_pages.py --check  # fail if villages/ is out of date
"""
import html, json, os, re, sys, unicodedata
sys.path.insert(0, os.path.dirname(__file__))
from village_profile import profile, haversine, MONTHS  # noqa: E402
from curate_photos import card_image  # noqa: E402
from village_i18n import S, fill, client_js, place_hi, num_words, HI_NAMES, KEY_OF_BEST, KEY_OF_BIZ  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'itinerary-library', 'villages')
OUT = os.path.join(ROOT, 'villages')
SITE = 'https://roamwise.co.in'
MEDIA = 'https://roamwise-api.founder-f53.workers.dev/media/r2/'
REGIONS = [('kumaon', 'Kumaon', 'Uttarakhand'), ('garhwal', 'Garhwal', 'Uttarakhand'), ('himachal', 'Himachal Pradesh', 'Himachal Pradesh'),
           ('northeast', 'North East India', ''), ('ladakh', 'Ladakh', 'Ladakh')]
# RoamWise partner stay pages and their town points (public listings only).
STAYS = [('Almora', 29.5971, 79.6591, '/stays/almora/'), ('Tirthan Valley', 31.64, 77.41, '/stays/tirthan-valley/'), ('Lansdowne', 29.8418, 78.6801, '/stays/lansdowne/')]
PURPOSES = [('remote-work', 'Remote work'), ('wedding', 'Weddings'), ('trek', 'Trekking base'), ('less-visited', 'Offbeat'), ('temple', 'Temples'), ('snow', 'Snow')]
e = html.escape



def _rj(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def _rt(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def _wt(p, text):
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)

def slugify(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-') or 'village'


def load():
    photos = _rj(os.path.join(SRC, 'photos.json')).get('photos', {})
    images = _rj(os.path.join(SRC, 'images.json')).get('images', {}) if os.path.exists(os.path.join(SRC, 'images.json')) else None
    fpath = os.path.join(SRC, 'featured.json')
    featured = {f['id']: f for f in _rj(fpath)['villages']} if os.path.exists(fpath) else {}
    data = {}
    for key, label, state in REGIONS:
        d = _rj(os.path.join(SRC, key + '.json'))
        data[key] = [v for v in d['villages'] if not v.get('hidden')]
        for v in data[key]:
            if v['id'] in featured:
                v['feat'] = featured[v['id']]
        for v in data[key]:
            if not v.get('hi') and v['n'] in HI_NAMES.get(key, {}): v['hi'] = HI_NAMES[key][v['n']]
    # Stable, unique slugs per region: name, then name-district, then name-id.
    for key, rows in data.items():
        seen = {}
        for v in sorted(rows, key=lambda x: (-(x.get('s') or 0), x['id'])):
            base = slugify(v['n'])
            slug = base if base not in seen else f"{base}-{slugify(v.get('d') or '')}"
            if slug in seen: slug = f"{base}-{v['id']}"
            seen[slug] = 1
            v['slug'] = slug
            v['url'] = f"/villages/{key}/{slug}.html"
            ph = next((p for p in photos.get(v['id'], []) if p.get('r2')), None)
            if v.get('photo') and v['photo'].get('url'):
                v['img'] = {'src': v['photo']['url'], 'credit': v['photo'].get('credit', ''), 'lic': v['photo'].get('licence', '')}
            elif images is not None:
                ci = card_image(images.get(v['id']))
                if ci:
                    credit = ci['credit'].replace('Photo: ', '', 1).replace(', via Wikimedia Commons', '') if ci['kind'] == 'photo' else ci['credit']
                    v['img'] = {'src': ci['url'], 'credit': credit, 'lic': ci['licence'] if ci['kind'] == 'photo' else '', 'page': ci['page'], 'kind': ci['kind'], 'km': ci['km']}
            elif ph:
                v['img'] = {'src': MEDIA + ph['r2'], 'credit': ph.get('a') or 'Unknown author', 'lic': ph.get('l', ''), 'page': ph.get('p', '')}
    return data


CSS = """:root{--bg:#0b1020;--card:#121a33;--card2:#172045;--ink:#eef1fb;--mut:#b4bbd6;--acc:#f2a541;--acc2:#5ad1c4;--line:#26325e}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;font-family:Outfit,"Noto Sans Devanagari","Nirmala UI","Mangal",system-ui,sans-serif;background:radial-gradient(1200px 600px at 10% -10%,#1f2b5c 0,transparent 60%),var(--bg);color:var(--ink);line-height:1.6;font-size:16.5px;-webkit-font-smoothing:antialiased}
html[data-lang=hi] body,html[data-lang=kfy] body,html[data-lang=gbm] body{font-size:17.5px;line-height:1.75}
a{color:var(--acc2)}main{max-width:1000px;margin:0 auto;padding:10px 16px 70px}nav.crumb{font-size:13px;color:var(--mut)}nav.crumb a{color:var(--mut)}
.top{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;gap:8px 14px;justify-content:space-between;align-items:center;padding:10px 16px;background:rgba(11,16,32,.86);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top a.brand{color:var(--ink);font-weight:700;text-decoration:none;font-size:18px}.top nav{display:flex;gap:14px;font-size:14px}.top nav a{color:var(--mut);text-decoration:none}
.langbar{display:flex;gap:4px;align-items:center;flex-wrap:wrap}.langbar button{font:inherit;font-size:13px;padding:5px 10px;border-radius:99px;border:1px solid var(--line);background:transparent;color:var(--mut);cursor:pointer}
.langbar button[aria-pressed=true]{background:var(--acc);color:#1a1300;border-color:var(--acc);font-weight:700}
.draft{font-size:12.5px;color:var(--mut);background:var(--card2);border:1px dashed var(--line);border-radius:10px;padding:6px 10px;margin:10px 0 0}
.hero{position:relative;border-radius:24px;overflow:hidden;min-height:340px;background:#1a2346 center/cover no-repeat;display:flex;align-items:flex-end;margin:14px 0 8px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
.hero:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 30%,rgba(5,8,20,.9))}
.hero .t{position:relative;z-index:1;padding:24px}.hero h1{margin:0;font-size:clamp(30px,5.4vw,50px);line-height:1.08;letter-spacing:-.01em}.hero p{margin:8px 0 0;color:#dfe4f5}
.hero .badges{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.badge{font-size:12.5px;padding:4px 10px;border-radius:99px;background:rgba(242,165,65,.18);border:1px solid rgba(242,165,65,.5);color:#ffd9a3}
.say{display:inline-flex;align-items:center;gap:8px;margin-top:12px;font:inherit;font-size:14px;padding:8px 14px;border-radius:99px;border:0;background:var(--acc2);color:#04211d;font-weight:700;cursor:pointer}
.say.on{animation:pulse 1s infinite}@keyframes pulse{50%{opacity:.6}}
.credit{font-size:11.5px;color:var(--mut);margin:-2px 0 10px}.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:12px 0 6px}
.fact{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:10px 12px;font-size:15px}.fact b{display:block;font-size:12px;color:var(--mut);font-weight:500;margin-bottom:2px}
h2{margin:36px 0 12px;font-size:clamp(21px,3vw,26px);letter-spacing:-.01em}h2:before{content:"";display:inline-block;width:6px;height:.9em;border-radius:3px;background:var(--acc);margin-right:10px;vertical-align:-.08em}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:15px 16px;transition:transform .15s,border-color .15s}.card:hover{border-color:#3a4a85}
.card h3{margin:0 0 4px;font-size:16.5px}.card p{margin:4px 0 0;color:var(--mut);font-size:14.5px}
.bar{height:8px;background:#22305e;border-radius:9px;overflow:hidden;margin:9px 0 3px}.bar i{display:block;height:100%;background:linear-gradient(90deg,var(--acc2),var(--acc))}
.lvl{float:right;font-size:12px;padding:2px 9px;border-radius:99px;border:1px solid var(--line)}.High{color:#7ef0a4}.Medium{color:#f7d36b}.Low{color:#a8b0cc}
.months{display:grid;grid-template-columns:repeat(12,1fr);gap:4px}.mo{border-radius:10px;padding:7px 2px;text-align:center;font-size:12px;border:1px solid var(--line)}
.mo.good{background:#143a33}.mo.fair{background:#3a3214}.mo.avoid{background:#3a1a1f}.mo b{display:block}.mo small{display:block;color:var(--mut);font-size:10px}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin:22px 0}.btn{display:inline-block;padding:12px 18px;border-radius:14px;background:var(--acc);color:#1a1300;font-weight:700;text-decoration:none}
.btn.alt{background:transparent;color:var(--ink);border:1px solid var(--line)}ul.near{padding-left:20px;color:var(--mut)}ul.near li{margin:5px 0}
.note{font-size:12.5px;color:var(--mut);border-top:1px solid var(--line);margin-top:36px;padding-top:14px}
.pill{display:inline-block;font-size:12px;border:1px solid var(--line);border-radius:99px;padding:3px 10px;margin:2px 4px 2px 0;color:var(--mut)}
.vlist{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}.vc{display:block;border-radius:18px;overflow:hidden;background:var(--card) center/cover;min-height:170px;position:relative;text-decoration:none;color:#fff;border:1px solid var(--line);transition:transform .15s}
.vc:hover{transform:translateY(-2px)}.vc span{position:absolute;inset:auto 0 0 0;padding:11px;background:linear-gradient(180deg,transparent,rgba(0,0,0,.85))}.vc b{display:block}.vc small{color:#d4d9ee}
table{width:100%;border-collapse:collapse;font-size:14.5px}td,th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left}th{color:var(--mut);font-weight:500}
input.s{width:100%;padding:13px 15px;border-radius:14px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit}
.trek{border-left:4px solid var(--d,#5ad1c4)}.trek .tags{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 4px}
.tag{font-size:12px;padding:3px 9px;border-radius:99px;border:1px solid var(--line);color:var(--ink);background:var(--card2)}
.d-very-easy{--d:#62d48f}.d-easy{--d:#9bd66a}.d-moderate{--d:#f2d15b}.d-hard{--d:#f2a541}.d-difficult{--d:#ef7d4a}.d-very-hard{--d:#e44f5d}.d-impossible{--d:#9b7bea}
.tag.dl{background:color-mix(in srgb,var(--d) 22%,transparent);border-color:var(--d)}
.filters{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.filters button{font:inherit;font-size:13px;padding:6px 11px;border-radius:99px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
.filters button[aria-pressed=true]{background:var(--acc2);color:#04211d;border-color:var(--acc2);font-weight:700}
.scale{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 2px}
@media(max-width:600px){.months{grid-template-columns:repeat(6,1fr)}.hero{min-height:280px}}"""


def T(key, args=None, tag='span', cls=''):
    """A translatable sentence: English in the HTML (for search engines), key + arguments for lang.js."""
    args = args or {}
    a = f" data-a='{e(json.dumps(args, ensure_ascii=False, separators=(',', ':')), quote=True)}'" if args else ''
    c = f' class="{cls}"' if cls else ''
    return f'<{tag}{c} data-t="{key}"{a}>{e(fill("en", key, args))}</{tag}>'


def head(title, desc, url, img=None, extra=''):
    og = f'<meta property="og:image" content="{e(img)}">' if img else ''
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title><meta name="description" content="{e(desc)}"><link rel="canonical" href="{SITE}{url}">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{SITE}{url}">{og}
<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#0b1020"><link rel="preload" href="/assets/fonts/outfit-latin-wght.woff2" as="font" type="font/woff2" crossorigin>
<style>@font-face{{font-family:Outfit;src:url(/assets/fonts/outfit-latin-wght.woff2) format("woff2");font-weight:100 900;font-display:swap}}</style>
<link rel="stylesheet" href="/villages/village.css">{extra}<script src="/features/i18n/pahari-voice.js" defer></script><script src="/villages/lang.js" defer></script></head><body>
<header class="top"><a class="brand" href="/">RoamWise</a><nav><a href="/villages/">{T('corner')}</a><a href="/villages/treks/">Treks</a></nav><div class="langbar" aria-label="Language"></div></header><main>
<p class="draft" id="lang-draft" hidden><span></span> · <a href="https://wa.me/919987379730?text=Village%20Corner%20translation%20fix">WhatsApp</a></p>"""


ROAD_JS = ('<script>function rwRoad(f){var o=f.querySelector(".out"),q=f.from.value.trim();if(!q)return false;o.textContent="Checking…";'
           'fetch("https://roamwise-api.founder-f53.workers.dev/road/times?from="+encodeURIComponent(q)+"&to="+encodeURIComponent(f.dataset.to))'
           '.then(function(r){return r.json()}).then(function(d){o.textContent="";if(!d.ok||!d.times[0]){o.textContent=d.message||"Road time not available right now.";return}'
           'var t=d.times[0];o.append(t.text+" by road from "+d.from.name+" ("+t.km+" km). ");var a=document.createElement("a");a.href=d.credit.url;'
           'a.target="_blank";a.rel="noopener";a.textContent=d.credit.text;o.append(a)}).catch(function(){o.textContent="Road time not available right now."});return false}</script>')


def foot():
    return (f'<p class="note">{T("foot")} {T("foot_cta")} <a href="/partner/join">/partner/join</a></p></main></body></html>\n')


def link_treks(data, treks):
    """Each trek -> its start village and route villages (atlas ids), by name near the start, then distance."""
    allv = [v for rows in data.values() for v in rows]
    out = []
    for t in treks:
        nm, la, lo = t['start']
        near = sorted(((haversine(la, lo, v['la'], v['lo']), v) for v in allv if abs(v['la'] - la) < 0.3 and abs(v['lo'] - lo) < 0.3), key=lambda x: x[0])
        start = next((v for d, v in near if v['n'].lower() == nm.lower() and d <= 8), None) or next((v for d, v in near if d <= 3), None)
        via = {x.lower() for x in t.get('via', [])}
        route = [v for d, v in near if d <= 20 and v is not start] + [v for v in allv if v['n'].lower() in via and v['r'] == t['region'] and haversine(la, lo, v['la'], v['lo']) <= 40]
        seen, rv = set(), []
        for v in route:
            if v['id'] not in seen: seen.add(v['id']); rv.append(v)
        out.append(dict(t, start_v=start, route_v=rv[:10]))
    return out


def trek_card(t, here=None):
    sv = t.get('start_v')
    start = f'<a href="{sv["url"]}">{e(sv["n"])}</a>' if sv and sv is not here else e(t['start'][0])
    tags = (f'<span class="tag dl d-{t["diff"]}">{T("d_" + t["diff"])}</span><span class="tag">{T("c_" + t["crowd"])}</span>')
    meta = T('trek_meta', {'max': f"{t['max']:,}", 'days': t['days'], 'months': t['months']}) if t['diff'] != 'impossible' else ''
    return (f'<div class="card trek d-{t["diff"]}" data-diff="{t["diff"]}" data-crowd="{t["crowd"]}" data-region="{t["region"]}"><h3>{e(t["name"])} · <span lang="hi">{e(t["hi"])}</span></h3>'
            f'<div class="tags">{tags}</div><p>{meta}</p><p>{T("start_at")} {start} · {T("trek_permit", {"p": t["permit"]})}</p><p>{e(t["note"])}</p></div>')


def say_lines(v, p, top, treks_here):
    """Short spoken summary in each language (the Listen button; Kumaoni/Garhwali go to the Pahari voice)."""
    out = {}
    for lang in ('en', 'hi', 'kfy', 'gbm'):
        joiner = {'en': ' and ', 'hi': ' और ', 'kfy': ', ', 'gbm': ', '}[lang]
        best = joiner.join(fill(lang, KEY_OF_BEST[b[0]]).lower() if lang == 'en' else fill(lang, KEY_OF_BEST[b[0]]) for b in top[:2])
        name = v['n'] if lang == 'en' else (v.get('hi') or v['n'])
        dist = v.get('d') or v.get('st') or ''
        # Spoken text: numbers as words (voice models read no digits), Devanagari names outside English.
        txt = fill(lang, 'say', {'name': name, 'district': dist, 'district_hi': place_hi(dist), 'e': f"{v['e']:,}" if lang == 'en' else num_words(v['e']), 'best': best})
        if p['good_months']:
            txt += ' ' + fill(lang, 'say_months', {'months_m': p['good_months'][:5]})
        if treks_here:
            txt += ' ' + fill(lang, 'say_trek', {'trek': treks_here[0]['name'] if lang == 'en' else treks_here[0]['hi']})
        out[lang] = txt[:300]
    return out


def village_page(v, region, label, state, neighbours, treks_here):
    p = profile(v)
    st = v.get('st') or state
    name = v['n']
    nhi = v.get('hi') or ''
    top = [b for b in p['best_for'] if b[1] >= 50][:3] or p['best_for'][:2]
    best_txt = ', '.join(b[0].lower() for b in top)
    months = ', '.join(p['good_months'][:6]) if p['good_months'] else ''
    trek_bit = f" Start of the {treks_here[0]['name']} trek." if treks_here and treks_here[0].get('start_v') is v else ''
    title = f"{name}, {v.get('d') or label}: village guide, treks, best time and stays | RoamWise"
    desc = f"{name} ({v['e']:,} m) in {v.get('d') or label}, {st}: best for {best_txt}." + (f" Best months: {months}." if months else '') + trek_bit + " Weather, how to reach, nearby places and homestay potential. In English, Hindi, Kumaoni and Garhwali."
    img = v.get('img', {}).get('src')
    ld = {'@context': 'https://schema.org', '@type': 'TouristDestination', 'name': name, 'url': SITE + v['url'],
          'description': desc, 'geo': {'@type': 'GeoCoordinates', 'latitude': v['la'], 'longitude': v['lo'], 'elevation': v['e']},
          'containedInPlace': {'@type': 'AdministrativeArea', 'name': ', '.join(x for x in [v.get('d'), st, 'India'] if x)},
          'touristType': [b[0] for b in top], 'availableLanguage': ['en', 'hi', 'kfy', 'gbm']}
    if nhi: ld['alternateName'] = nhi
    if img: ld['image'] = img
    out = [head(title, desc, v['url'], img, f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>')]
    out.append(f'<nav class="crumb"><a href="/villages/">{T("corner")}</a> › <a href="/villages/{region}/">{e(label)}</a> › {e(v.get("d") or "")} › {e(name)}</nav>')
    bg = f' style="background-image:url(\'{e(img)}\')"' if img else ''
    hi = f' · <span lang="hi">{e(nhi)}</span>' if nhi else ''
    place = ', '.join(x for x in [v.get('d'), st] if x)
    elev = f"{v['e']:,}"
    badges = ''.join(f'<span class="badge">{T(KEY_OF_BEST[b[0]])}</span>' for b in top)
    badges += ''.join(f'<span class="badge">⛰ {T("trek_base")}: {e(t["name"])}</span>' for t in treks_here if t.get('start_v') is v)[:2000]
    say = say_lines(v, p, top, treks_here)
    say_attr = ''.join(f' data-{k}="{e(t, quote=True)}"' for k, t in say.items())
    out.append(f'<section class="hero"{bg}><div class="t"><h1>{e(name)}{hi}</h1><p>{T("hero_sub", {"place": place, "place_hi": place_hi(v.get("d"), st), "e": elev})}</p>'
               f'<div class="badges">{badges}</div><button class="say" id="say" type="button"{say_attr}>🔊 {T("listen")}</button></div></section>')
    if img:
        cr = v['img']
        link = f' (<a href="{e(cr["page"])}" rel="nofollow">source</a>)' if cr.get('page') else ''
        if cr.get('kind') == 'map':
            out.append(f'<div class="credit">{e(cr["credit"])}{link}</div>')
        else:
            away = f' · {cr["km"]:g} km from the village' if cr.get('km') and cr['km'] >= 1 else ''
            out.append(f'<div class="credit">{T("photo", {"credit": cr["credit"], "lic": cr["lic"]})}{e(away)}{link}</div>')
    facts = [('f_elev', f"{v['e']:,} m")]
    if v.get('town'): facts.append(('f_town', f"{v['town'][0]} · {v['town'][1]:g} km"))
    if v.get('rail'): facts.append(('f_rail', f"{v['rail'][0]} · {v['rail'][1]} km"))
    if v.get('air'): facts.append(('f_air', f"{v['air'][0]} · {v['air'][1]} km"))
    facts.append(('f_hotels', str(v.get('hotels') or 0)))
    out.append('<div class="facts">' + ''.join(f'<div class="fact"><b>{T(a)}</b>{e(b)}</div>' for a, b in facts) + '</div>')
    # Live drive time from the visitor's own city (Mappls through the RoamWise Worker; nothing stored in the page).
    out.append(f'<form class="card road" data-to="{v["la"]},{v["lo"]}" onsubmit="return rwRoad(this)"><h3>Drive time from your city</h3>'
               '<p><input name="from" required maxlength="80" placeholder="e.g. Delhi" aria-label="Your city"> <button type="submit">Check</button></p>'
               '<p class="out" aria-live="polite"></p></form>')
    out.append(ROAD_JS)
    if v.get('feat'):
        out.append(f'<div class="card feat"><h3>&#9733; Featured: known for</h3><p>{e(v["feat"]["why"])}</p>'
                   f'<p><a href="/villages/featured/">More featured villages</a></p></div>')
    if v.get('note'):
        out.append(f'<div class="card"><h3>{T("note_h")}</h3><p>{e(v["note"])}' + (f' (verified {e(v["verified"])})' if v.get('verified') else '') + '</p></div>')
    if treks_here:
        out.append(f'<h2>{T("h_treks", {"name": name, "name_hi": nhi})}</h2><div class="grid">' + ''.join(trek_card(t, v) for t in treks_here[:6]) + '</div>'
                   f'<p><a href="/villages/treks/">{T("all_treks")}</a></p>')
    out.append(f'<h2>{T("h_best", {"name": name, "name_hi": nhi})}</h2><div class="grid">')
    for t, sc, why in p['best_for'][:6]:
        rk, ra = p['best_t'][t]
        out.append(f'<div class="card"><h3>{T(KEY_OF_BEST[t])}</h3><div class="bar"><i style="width:{sc}%"></i></div><p>{T("score", {"s": sc})} · {T(rk, ra)}</p></div>')
    out.append('</div>')
    if p.get('thin_map'):
        out.append(f'<p class="credit">{T("thin")}</p>')
    out.append(f'<h2>{T("h_business")}</h2><div class="grid">')
    for t, lvl, why in p['business']:
        rk, ra = p['business_t'][t]
        out.append(f'<div class="card"><span class="lvl {lvl}">{T("lv_" + lvl)}</span><h3>{T(KEY_OF_BIZ[t])}</h3><p>{T(rk, ra)}</p></div>')
    if p['crafts']:
        out.append(f'<div class="card"><h3>{T("h_crafts")}</h3><p>{T("craft_" + region)}</p></div>')
    out.append('</div>')
    if p['months']:
        out.append(f'<h2>{T("h_when")}</h2><div class="months">')
        for m in p['months']:
            out.append(f'<div class="mo {m["g"]}"><b>{T("mon", {"x_m": [m["m"]]})}</b>{m["tn"]}–{m["tx"]}°<small>{m["p"]} mm</small></div>')
        out.append(f'</div><p class="credit">{T("when_legend")}</p>')
    reach = []
    for lk, key in (('f_town', 'town'), ('f_rail', 'rail'), ('f_air', 'air')):
        r = p['reach'][key]
        if r and v.get(key):
            h = r['hours']
            reach.append('<li>' + T('reach', {'label': fill('en', lk), 'place': v[key][0], 'km': f"{r['straight']:g}", 'rkm': r['road_km'], 'h': f"{int(h)}" if h == int(h) else f"{h}"}) + '</li>')
    if reach:
        out.append(f'<h2>{T("h_reach", {"name": name, "name_hi": nhi})}</h2><ul class="near">{"".join(reach)}</ul>')
    if v.get('near'):
        out.append(f'<h2>{T("h_around", {"name": name, "name_hi": nhi})}</h2><ul class="near">' + ''.join(f'<li>{e(n)} <span class="pill">{T("k_" + k) if ("k_" + k) in S else e(k)}</span> {km:g} km</li>' for k, n, km in v['near'][:8]) + '</ul>')
    stays = [(nm, round(haversine(v['la'], v['lo'], la, lo)), url) for nm, la, lo, url in STAYS]
    stays = [s for s in stays if s[1] <= 40]
    if v.get('homestays') or stays:
        out.append(f'<h2>{T("h_stay")}</h2><div class="grid">')
        for hs in (v.get('homestays') or [])[:3]:
            out.append(f'<div class="card"><h3>{e(hs.get("name", "Homestay"))}</h3><p>{T("stay_partner", {"name": name, "name_hi": nhi})}</p></div>')
        for nm, km, url in sorted(stays, key=lambda s: s[1]):
            out.append(f'<a class="card" href="{url}" style="text-decoration:none;color:inherit"><h3>{T("stay_h", {"place": nm})}</h3><p>{T("stay_p", {"km": km})}</p></a>')
        out.append('</div>')
    out.append('<div class="cta">'
               f'<a class="btn" href="/?village={e(v["id"])}">{T("cta_plan", {"name": name, "name_hi": nhi})}</a>'
               f'<a class="btn alt" href="https://wa.me/?text={e(name)}%20-%20{e(SITE + v["url"])}">{T("cta_share")}</a>'
               f'<a class="btn alt" href="/partner/join">{T("cta_list")}</a></div>')
    if neighbours:
        out.append(f'<h2>{T("h_near", {"name": name, "name_hi": nhi})}</h2><div class="vlist">')
        for n, km in neighbours:
            bgn = f' style="background-image:url(\'{e(n["img"]["src"])}\')"' if n.get('img') else ''
            out.append(f'<a class="vc" href="{n["url"]}"{bgn}><span><b>{e(n["n"])}</b><small>{km} km · {n["e"]:,} m</small></span></a>')
        out.append('</div>')
    out.append(foot())
    return ''.join(out), say


def vcard(v, sub=None):
    bg = f' style="background-image:url(\'{e(v["img"]["src"])}\')"' if v.get('img') else ''
    return f'<a class="vc" href="{v["url"]}"{bg}><span><b>{e(v["n"])}</b><small>{sub or e(v.get("d") or "")} · {v["e"]:,} m</small></span></a>'


def region_page(region, label, rows):
    title = f"{label} villages: {len(rows):,} Himalayan village guides | RoamWise Village Corner"
    desc = fill('en', 'region_p', {'n': f"{len(rows):,}", 'label': label})
    out = [head(title, desc, f'/villages/{region}/'), f'<nav class="crumb"><a href="/villages/">{T("corner")}</a> › {e(label)}</nav>',
           f'<h1>{T("region_h", {"label": label})}</h1><p>{T("region_p", {"n": f"{len(rows):,}", "label": label})}</p>']
    bases = [v for v in rows if v.get('trek_base')]
    if bases:
        out.append(f'<h2>{T("imp_h")}</h2><div class="vlist">' + ''.join(vcard(v, e(v['trek_base'])) for v in bases[:16]) + '</div>')
    for tag, tl in PURPOSES:
        top = [v for v in rows if tag in (v.get('tags') or [])][:8]
        if not top: continue
        out.append(f'<h2>{T("p_" + tag)}</h2><div class="vlist">' + ''.join(vcard(v) for v in top) + '</div>')
    out.append(f'<h2>{T("all_villages")}</h2><table><tr><th>{T("t_village")}</th><th>{T("t_district")}</th><th>{T("f_elev")}</th><th>{T("t_good")}</th></tr>')
    for v in sorted(rows, key=lambda x: (x.get('d') or '', x['n'])):
        tags = ', '.join(tl for t, tl in PURPOSES if t in (v.get('tags') or []))
        out.append(f'<tr><td><a href="{v["url"]}">{e(v["n"])}</a></td><td>{e(v.get("d") or "")}</td><td>{v["e"]:,} m</td><td>{e(tags)}</td></tr>')
    out.append('</table>' + foot())
    return ''.join(out)


FEAT_ORDER = ['trek', 'temple', 'monastery', 'culture', 'wildlife', 'food', 'heritage', 'lake', 'peak', 'river', 'border', 'springs', 'snow', 'stars', 'adventure']


def featured_page(data, themes):
    allv = [v for rows in data.values() for v in rows if v.get('feat')]
    allv.sort(key=lambda v: (v['feat']['source'] != 'editorial', REGION_ORDER[v['r']], -(v.get('s') or 0)))
    title = f"{len(allv)} featured Himalayan villages: treks, temples, monasteries, culture and food | RoamWise"
    desc = 'Villages known for something special: famous treks, temples and monasteries, living culture, wildlife, orchards, lakes and last villages before the border.'
    out = [head(title, desc, '/villages/featured/'), f'<nav class="crumb"><a href="/villages/">{T("corner")}</a> › Featured</nav>',
           '<style>.chips{display:flex;flex-wrap:wrap;gap:8px}.chips a{text-decoration:none;white-space:nowrap}'
           'a.card{display:block;text-decoration:none;color:inherit}a.card h3{color:var(--acc2);margin:0 0 4px}a.card h3 small{color:var(--mut);font-weight:400}'
           'a.card p{margin:0;color:var(--ink)}</style>',
           f'<h1>Featured villages</h1><p>{e(desc)} {len(allv)} of the atlas villages.</p>',
           '<p class="chips">' + ''.join(f'<a class="badge" href="#{t}">{e(themes.get(t, t))}</a>' for t in FEAT_ORDER if any(t in v['feat']['themes'] for v in allv)) + '</p>']
    for t in FEAT_ORDER:
        rows = [v for v in allv if t in v['feat']['themes']]
        if not rows: continue
        out.append(f'<h2 id="{t}">{e(themes.get(t, t))}</h2><div class="grid">')
        for v in rows:
            out.append(f'<a class="card" href="{v["url"]}"><h3>{e(v["n"])} <small>{e(v.get("d") or "")}</small></h3><p>{e(v["feat"]["why"])}</p></a>')
        out.append('</div>')
    out.append('<p class="credit">Notes marked by the RoamWise team; other picks come from map data (treks, glaciers, lakes, waterfalls). Check access and permits locally.</p>' + foot())
    return ''.join(out)


def hub_page(data, treks):
    total = sum(len(r) for r in data.values())
    title = f"Village Corner: {total:,} Himalayan villages to stay, work, marry and trek | RoamWise"
    desc = fill('en', 'hub_p', {'n': f"{total:,}"})
    out = [head(title, desc, '/villages/'), f'<h1>{T("hub_h")}</h1><p>{T("hub_p", {"n": f"{total:,}"})}</p>',
           '<input class="s" id="q" data-tp="search_ph" placeholder="' + e(fill('en', 'search_ph')) + '" aria-label="Search villages"><div id="res" class="vlist" style="margin-top:12px"></div>',
           f'<h2>{T("regions")}</h2><div class="vlist">']
    for key, label, state in REGIONS:
        rows = data[key]; pic = next((v for v in rows if v.get('img')), None)
        bg = f' style="background-image:url(\'{e(pic["img"]["src"])}\')"' if pic else ''
        out.append(f'<a class="vc" href="/villages/{key}/"{bg}><span><b>{e(label)}</b><small>{T("n_villages", {"n": f"{len(rows):,}"})}</small></span></a>')
    out.append('</div>')
    allv = [v for rows in data.values() for v in rows]
    feats = sorted([v for v in allv if v.get('feat') and v['feat']['source'] == 'editorial'], key=lambda x: (REGION_ORDER[x['r']], -(x.get('s') or 0)))
    if feats:
        out.append('<h2>&#9733; Featured villages</h2><p>Villages known for a famous trek, temple, monastery, custom, food or view.</p><div class="vlist">'
                   + ''.join(vcard(v, e(v['feat']['why'][:60] + ('…' if len(v['feat']['why']) > 60 else ''))) for v in feats[:16]) + '</div>'
                   f'<p><a class="btn" href="/villages/featured/">All {sum(1 for v in allv if v.get("feat"))} featured villages</a></p>')
    bases = sorted([v for v in allv if v.get('trek_base')], key=lambda x: (REGION_ORDER[x['r']], -(x.get('s') or 0)))
    out.append(f'<h2>{T("imp_h")}</h2><p>{T("imp_p")}</p><div class="vlist">' + ''.join(vcard(v, e(v['trek_base'])) for v in bases[:24]) + '</div>'
               f'<p><a class="btn" href="/villages/treks/">{T("all_treks")}</a></p>')
    scored = []
    for v in allv:
        pr = profile(v); hs = next(b for b in pr['business'] if b[0] == 'Homestay opportunity')
        if hs[1] == 'High' and not pr.get('thin_map'): scored.append(v)
    out.append(f'<h2>{T("hs_h")}</h2><p>{T("hs_p")}</p><div class="vlist">' + ''.join(vcard(v) for v in sorted(scored, key=lambda x: -(x.get('s') or 0))[:12]) + '</div>')
    for tag, tl in PURPOSES[:4]:
        top = sorted([v for v in allv if tag in (v.get('tags') or []) and v.get('img')], key=lambda x: -(x.get('s') or 0))[:8]
        out.append(f'<h2>{T("p_" + tag)}</h2><div class="vlist">' + ''.join(vcard(v) for v in top) + '</div>')
    out.append("""<script>(function(){var q=document.getElementById('q'),res=document.getElementById('res'),idx=null;
function show(){var t=q.value.trim().toLowerCase();res.textContent='';if(t.length<2)return;
(idx?Promise.resolve(idx):fetch('/villages/search-index.json').then(function(r){return r.json()}).then(function(d){idx=d;return d})).then(function(d){
d.filter(function(v){return v[0].toLowerCase().indexOf(t)>=0||v[1].toLowerCase().indexOf(t)>=0||(v[4]||'').indexOf(t)>=0}).slice(0,12).forEach(function(v){
var a=document.createElement('a');a.className='vc';a.href=v[3];var s=document.createElement('span'),b=document.createElement('b'),m=document.createElement('small');
b.textContent=v[0]+(v[4]?' · '+v[4]:'');m.textContent=v[1]+' · '+v[2].toLocaleString('en-IN')+' m';s.append(b,m);a.append(s);res.append(a)})})}
q.addEventListener('input',show)})();</script>""")
    out.append(foot())
    return ''.join(out)


DIFFS = ['very-easy', 'easy', 'moderate', 'hard', 'difficult', 'very-hard', 'impossible']
CROWDS = ['high', 'medium', 'low', 'none']
REGION_ORDER = {k: i for i, (k, _, _) in enumerate(REGIONS)}


def treks_page(treks):
    title = 'Himalayan treks by difficulty and crowd: Kumaon, Garhwal, Himachal, Ladakh, North East | RoamWise'
    desc = fill('en', 'treks_intro')
    ld = {'@context': 'https://schema.org', '@type': 'ItemList', 'name': fill('en', 'treks_title'),
          'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': t['name']} for i, t in enumerate(treks)]}
    out = [head(title, desc, '/villages/treks/', None, f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>'),
           f'<nav class="crumb"><a href="/villages/">{T("corner")}</a> › Treks</nav><h1>{T("treks_title")}</h1><p>{T("treks_intro")}</p>',
           '<div class="filters" id="fd">' + f'<button type="button" data-v="" aria-pressed="true">{T("f_all")}</button>' + ''.join(f'<button type="button" data-v="{d}">{T("d_" + d)}</button>' for d in DIFFS) + '</div>',
           '<div class="filters" id="fc">' + f'<button type="button" data-v="" aria-pressed="true">{T("f_all")}</button>' + ''.join(f'<button type="button" data-v="{c}">{T("c_" + c)}</button>' for c in CROWDS) + '</div>',
           '<div class="filters" id="fr">' + '<button type="button" data-v="" aria-pressed="true">All regions</button>' + ''.join(f'<button type="button" data-v="{k}">{e(l)}</button>' for k, l, _ in REGIONS) + '</div>']
    for d in DIFFS:
        group = [t for t in treks if t['diff'] == d]
        if not group: continue
        out.append(f'<section class="tg" data-diff="{d}"><h2>{T("d_" + d)}</h2><div class="grid">' + ''.join(trek_card(t) for t in sorted(group, key=lambda t: (REGION_ORDER[t['region']], CROWDS.index(t['crowd'])))) + '</div></section>')
    out.append("""<script>(function(){var f={d:'',c:'',r:''};function run(){document.querySelectorAll('.trek').forEach(function(c){
c.hidden=!!(f.d&&c.dataset.diff!==f.d||f.c&&c.dataset.crowd!==f.c||f.r&&c.dataset.region!==f.r)});
document.querySelectorAll('.tg').forEach(function(s){s.hidden=!s.querySelector('.trek:not([hidden])')})}
[['fd','d'],['fc','c'],['fr','r']].forEach(function(p){var box=document.getElementById(p[0]);box.addEventListener('click',function(ev){var b=ev.target.closest('button');if(!b)return;
f[p[1]]=b.dataset.v;box.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',String(x===b))});run()})})})();</script>""")
    out.append(foot())
    return ''.join(out)


def build():
    data = load()
    treks = link_treks(data, _rj(os.path.join(SRC, 'treks.json'))['treks'])
    by_village = {}
    for t in treks:
        if t['start_v']:
            t['start_v'].setdefault('trek_base', t['name'])
            by_village.setdefault(t['start_v']['id'], []).insert(0, t)
        for v in t['route_v']:
            by_village.setdefault(v['id'], []).append(t)
    files = {'villages/village.css': CSS + '\n', 'villages/lang.js': client_js()}
    index, voice = [], {'ids': [], 'kfy': [], 'gbm': []}
    for key, label, state in REGIONS:
        rows = data[key]
        files[f'villages/{key}/index.html'] = region_page(key, label, rows)
        allrows = [v for r in data.values() for v in r]
        for v in rows:
            nb = sorted(((n, round(haversine(v['la'], v['lo'], n['la'], n['lo']))) for n in allrows if n is not v and abs(n['la'] - v['la']) < 0.5 and abs(n['lo'] - v['lo']) < 0.5), key=lambda x: x[1])[:6]
            here = list(dict((t['id'], t) for t in by_village.get(v['id'], [])).values())
            files[f'villages/{key}/{v["slug"]}.html'], say = village_page(v, key, label, state, nb, here)
            # The Pahari voice (Sarvam, free credits) is spent only on important villages: trek bases and well-known ones.
            if v.get('trek_base') or v.get('known'):
                voice['ids'].append(v['id']); voice['kfy'].append(say['kfy']); voice['gbm'].append(say['gbm'])
            index.append([v['n'], v.get('d') or label, v['e'], v['url'], v.get('hi') or ''])
    files['villages/index.html'] = hub_page(data, treks)
    files['villages/treks/index.html'] = treks_page(treks)
    ftheme = _rj(os.path.join(SRC, 'featured.json'))['themes'] if os.path.exists(os.path.join(SRC, 'featured.json')) else {}
    files['villages/featured/index.html'] = featured_page(data, ftheme)
    files['villages/treks.json'] = json.dumps([{k: t[k] for k in ('id', 'name', 'hi', 'region', 'max', 'days', 'diff', 'crowd', 'months', 'permit', 'note')} | {
        'start': t['start'][0], 'start_url': t['start_v']['url'] if t['start_v'] else None, 'villages': [v['url'] for v in t['route_v']]} for t in treks], ensure_ascii=False, indent=0) + '\n'
    files['villages/voice-lines.json'] = json.dumps({'about': 'Village summaries the Pahari voice may read (worker/handlers/pahari-voice.js). Generated.', **voice}, ensure_ascii=False, indent=0) + '\n'
    files['villages/search-index.json'] = json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n'
    urls = ['/villages/', '/villages/treks/', '/villages/featured/'] + [f'/villages/{k}/' for k, _, _ in REGIONS] + [r[3] for r in index]
    files['villages/sitemap.xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{SITE}{u}</loc><changefreq>monthly</changefreq></url>\n' for u in urls) + '</urlset>\n'
    # Village id -> page path, for the app and the connector.
    files['villages/go.html'] = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>RoamWise village</title></head><body>'
        '<script>(function(){var id=new URLSearchParams(location.search).get("id")||"";fetch("/villages/urls.json").then(function(r){return r.json()})'
        '.then(function(m){var u=m[id]||"";location.replace(u.indexOf("/villages/")===0?u:"/villages/")}).catch(function(){location.replace("/villages/")})})();</script>'
        '<p><a href="/villages/">Village Corner</a></p></body></html>\n')
    files['villages/urls.json'] = json.dumps({v['id']: v['url'] for rows in data.values() for v in rows}, separators=(',', ':')) + '\n'
    return files


def main():
    check = '--check' in sys.argv
    files = build()
    stale = []
    for rel, text in files.items():
        path = os.path.join(ROOT, rel)
        old = _rt(path) if os.path.exists(path) else None
        if old != text:
            stale.append(rel)
            if not check:
                os.makedirs(os.path.dirname(path), exist_ok=True)
                _wt(path, text)
    # Pages of villages no longer in the atlas (a rebuild can swap a few) are removed, so links never rot silently.
    keep = {os.path.normpath(os.path.join(ROOT, r)) for r in files}
    for key, _, _ in REGIONS:
        d = os.path.join(OUT, key)
        for fn in (os.listdir(d) if os.path.isdir(d) else []):
            fp = os.path.normpath(os.path.join(d, fn))
            if fn.endswith('.html') and fp not in keep:
                stale.append(os.path.relpath(fp, ROOT))
                if not check: os.remove(fp)
    if check and stale:
        print(f'build_village_pages: {len(stale)} file(s) out of date, e.g. {stale[0]}. Run python3 tools/village-atlas/build_village_pages.py'); sys.exit(1)
    print(f'build_village_pages: {"OK" if check else "wrote"} {len(files)} files')


if __name__ == '__main__':
    main()
