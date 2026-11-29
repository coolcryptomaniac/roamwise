#!/usr/bin/env python3
"""Mandir Vision asset builder (offline, deterministic, no network, no paid service).

Learns the look of each mandir style from openly licensed seed photos and writes:
  features/digital-bhakti/mandir/assets/<style>/albedo.webp   tileable 512 px stone/rock/wood colour
  features/digital-bhakti/mandir/assets/<style>/normal.webp   matching normal map (relief from luminance)
  features/digital-bhakti/mandir/assets/<style>/plate.webp    painterly backdrop plate (exteriors only)
  features/digital-bhakti/mandir/profiles.mjs                 learned palettes + asset paths + credits
  features/digital-bhakti/mandir/assets/CREDITS.md            attribution + ShareAlike notice

A plate generated in ChatGPT (see chatgpt-prompts.md) can replace any plate with ingest.py.
Usage: python3 tools/mandir-ai/build_assets.py [--check]
"""
import json, sys, hashlib
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

ROOT = Path(__file__).resolve().parents[2]
SEEDS = Path(__file__).resolve().parent / 'seeds'
OUT = ROOT / 'features/digital-bhakti/mandir/assets'
PROFILES = ROOT / 'features/digital-bhakti/mandir/profiles.mjs'
TEX, PLATE_W = 512, 1600
BUDGET = {'albedo': 110_000, 'normal': 110_000, 'plate': 260_000}

# Seeds: openly licensed Wikimedia Commons photos, verified 29 Nov 2026. Crops avoid people and idols.
STYLES = {
    'hill': dict(seed='kainchi.jpg', wall=(260, 780, 480, 1000), floor=(520, 760, 760, 850), floor_seed='kedar.jpg', plate=(0, 0, 960, 700), plate_arc=200,
                 title='Roadside shrines along the way to Jageshwar', author='Varun Shiv Kapur', license='CC BY 2.0',
                 page='https://commons.wikimedia.org/wiki/File:Roadside_shrines_along_the_way_to_Jageshwar_(6133315755).jpg'),
    'himalayan': dict(seed='kedar.jpg', wall=(910, 640, 1100, 790), floor=(520, 760, 760, 850), plate=(0, 0, 1280, 853), plate_arc=230,
                      title='Jageshwar temples', author='RFIndia', license='CC BY-SA 3.0',
                      page='https://commons.wikimedia.org/wiki/File:Jageshwar_temples..JPG'),
    'nagara': dict(seed='ayodhya.jpg', wall=(700, 1010, 950, 1260), floor=(700, 1010, 950, 1260), plate=(120, 120, 900, 1000), plate_arc=110,
                   title='Kalki Temple Shikhara 2016', author='Logawi', license='CC BY-SA 4.0',
                   page='https://commons.wikimedia.org/wiki/File:Kalki_Temple_Shikhara_2016.jpg'),
    'cave': dict(seed='vaishno.jpg', wall=(300, 600, 620, 790), floor=(120, 650, 420, 790), plate=None,
                 title='Pataleshwar cave temple', author='Mukul Hinge', license='Public domain',
                 page='https://commons.wikimedia.org/wiki/File:Pataleshwar_cave_temple.JPG'),
    'dravida': dict(seed='rameswaram.jpg', wall=(1105, 380, 1275, 600), floor=(430, 860, 850, 960), plate=None,
                    title='Thousand pillar corridor, Rameshwaram temple', author='rajaraman sundaram', license='CC BY 3.0',
                    page='https://commons.wikimedia.org/wiki/File:Thousand_pillar_corridor,Rameshwaram_temple,tamilnadu_-_panoramio.jpg'),
}


def tileable(img):
    """Cross-fade the image with its half-rolled copy so the edges wrap without a seam."""
    a = np.asarray(img.resize((TEX, TEX), Image.LANCZOS), dtype=np.float32)
    rolled = np.roll(np.roll(a, TEX // 2, 0), TEX // 2, 1)
    r = np.linspace(-1, 1, TEX)
    w = np.clip(1 - np.maximum(np.abs(r)[None, :], np.abs(r)[:, None]), 0, 1) ** 0.6
    w = w[..., None]
    return Image.fromarray(np.clip(a * w + rolled * (1 - w), 0, 255).astype(np.uint8))


def delight(img):
    """Remove baked-in large-scale lighting so the 3-D lights do the shading."""
    a = np.asarray(img, dtype=np.float32)
    low = np.asarray(img.filter(ImageFilter.GaussianBlur(48)), dtype=np.float32)
    mean = a.reshape(-1, 3).mean(0)
    return Image.fromarray(np.clip(a / np.maximum(low, 1) * mean, 0, 255).astype(np.uint8))


def normal_map(img, strength=2.2):
    h = np.asarray(img.convert('L').filter(ImageFilter.GaussianBlur(1.2)), dtype=np.float32) / 255.0
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8))


def palette(img, k=5, iters=12):
    """Small deterministic k-means over a 64x64 thumbnail; returns colours dark→light as ints."""
    px = np.asarray(img.resize((64, 64)), dtype=np.float32).reshape(-1, 3)
    idx = np.linspace(0, len(px) - 1, k).astype(int)
    c = px[np.argsort(px.sum(1))][idx]
    for _ in range(iters):
        lab = ((px[:, None, :] - c[None]) ** 2).sum(2).argmin(1)
        c = np.array([px[lab == i].mean(0) if np.any(lab == i) else c[i] for i in range(k)])
    c = c[np.argsort(c.sum(1))]
    return [int(r) << 16 | int(g) << 8 | int(b) for r, g, b in np.clip(c, 0, 255).astype(int)]


def painterly(img):
    """Edge-preserving 'painted' look: mode filter + soft bloom + warm grade (no neural model)."""
    w = PLATE_W
    img = img.resize((w, int(img.height * w / img.width)), Image.LANCZOS)
    img = img.filter(ImageFilter.ModeFilter(5)).filter(ImageFilter.SMOOTH_MORE)
    glow = img.filter(ImageFilter.GaussianBlur(18))
    img = Image.blend(img, glow, 0.18)
    img = ImageEnhance.Color(img).enhance(1.18)
    img = ImageEnhance.Contrast(img).enhance(1.06)
    a = np.asarray(img, dtype=np.float32)
    a[..., 0] *= 1.04; a[..., 2] *= 0.94
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def save(img, path, q):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, 'WEBP', quality=q, method=6)
    return path.stat().st_size


def overrides():
    p = OUT / 'plates.json'
    return json.loads(p.read_text()) if p.exists() else {}


def build(check=False):
    profiles, credits, report, ov = {}, [], [], overrides()
    for style, s in STYLES.items():
        src = Image.open(SEEDS / s['seed']).convert('RGB')
        d = OUT / style
        if check:
            for f in ['albedo', 'normal'] + (['plate'] if s['plate'] else []):
                p = d / f'{f}.webp'
                assert p.exists(), f'missing {p}'
                assert p.stat().st_size < BUDGET[f], f'over budget {p}'
        else:
            wall = tileable(delight(src.crop(s['wall'])))
            sizes = {'albedo': save(wall, d / 'albedo.webp', 80), 'normal': save(normal_map(wall), d / 'normal.webp', 82)}
            fsrc = Image.open(SEEDS / s['floor_seed']).convert('RGB') if s.get('floor_seed') else src
            floor = tileable(delight(fsrc.crop(s['floor'])))
            sizes['floor'] = save(floor, d / 'floor.webp', 78)
            if s['plate'] and style not in ov:  # a ChatGPT plate ingested for this style is never overwritten
                sizes['plate'] = save(painterly(src.crop(s['plate'])), d / 'plate.webp', 66)
            report.append(f'{style}: ' + ', '.join(f'{k} {v // 1024} KB' for k, v in sizes.items()))
            for k, v in sizes.items():
                assert v < BUDGET.get(k, 110_000), f'{style}/{k} over budget: {v}'
        base = f'./assets/{style}/'
        profiles[style] = {
            'albedo': base + 'albedo.webp', 'normal': base + 'normal.webp', 'floor': base + 'floor.webp',
            'plate': (base + 'plate.webp') if s['plate'] else None, 'plateArc': s['plate_arc'] if s['plate'] else 0,
            'palette': palette(src), 'credit': f"{s['title']} — {s['author']}, {s['license']} (Wikimedia Commons)" + (' · floor: Jageshwar temples — RFIndia, CC BY-SA 3.0' if s.get('floor_seed') else ''), 'page': s['page'],
        }
        if style in ov:
            profiles[style].update(plate=base + 'plate.webp', plateArc=ov[style]['arc'])
            profiles[style]['credit'] += ' · backdrop: ' + ov[style]['source']
        credits.append(f"- **{style}** — [{s['title']}]({s['page']}) by {s['author']}, {s['license']}. "
                       f"Derived: tileable textures, normal map{', painterly plate' if s['plate'] else ''}"
                       + (' (floor texture from the himalayan seed).' if s.get('floor_seed') else '.'))
    for style, o in ov.items():  # styles with no seed (e.g. home) can still receive an AI plate
        if style not in profiles:
            profiles[style] = {'albedo': None, 'normal': None, 'floor': None, 'plate': f'./assets/{style}/plate.webp', 'plateArc': o['arc'],
                               'palette': [], 'credit': 'backdrop: ' + o['source'], 'page': './assets/CREDITS.md'}
    body = ('/* GENERATED by tools/mandir-ai/build_assets.py — do not edit by hand.\n'
            '   Style profiles learned from openly licensed seed photos (palettes, textures, plates, credits). */\n'
            'export const PROFILES = ' + json.dumps(profiles, indent=1, ensure_ascii=False) + ';\n')
    if check:
        assert PROFILES.read_text(encoding='utf-8') == body, 'profiles.mjs is stale: run build_assets.py'
        print('mandir-ai check OK:', ', '.join(profiles))
        return
    PROFILES.write_text(body, encoding='utf-8')
    (OUT / 'CREDITS.md').write_text(
        '# Mandir Vision asset credits\n\nTextures, normal maps and plates in this folder are derived from these openly licensed photos.\n'
        'Derivatives of CC BY-SA sources are shared under the same licence (CC BY-SA). The 3-D scenes are\n'
        'procedural evocations of architectural styles; no idol or temple interior image is used as a plate.\n\n'
        + '\n'.join(credits) + '\n\nPlates replaced via `ingest.py` record their own provenance in `plates.json`.\n', encoding='utf-8')
    print('\n'.join(report))
    print('digest', hashlib.sha256(body.encode()).hexdigest()[:12])


if __name__ == '__main__':
    build('--check' in sys.argv)
