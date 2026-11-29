#!/usr/bin/env python3
"""Compact "near you" index for the Worker's location suggestions (worker/lib/near-core.js).

The region files are ~1.1 MB together; the Worker runs on the free plan (10 ms CPU), so it reads this small
file instead: one row per village [id, name, district, state, lat, lon, tag bits], grouped by 1-degree cell.
Rebuilt by the village-atlas workflow on rebuild runs; safe to run any time (deterministic output).
Usage: python3 tools/village-atlas/build_near_index.py
"""
import json, os, sys

ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'itinerary-library', 'villages')
TAGS = ['trek', 'remote-work', 'wedding', 'snow', 'temple', 'less-visited']


def main():
    manifest = json.load(open(os.path.join(ROOT, 'manifest.json'), encoding='utf-8'))
    cells, total = {}, 0
    for key, reg in sorted(manifest['regions'].items()):
        data = json.load(open(os.path.join(ROOT, reg['file']), encoding='utf-8'))
        for v in data['villages']:
            try:
                la, lo = round(float(v['la']), 3), round(float(v['lo']), 3)
            except (KeyError, TypeError, ValueError):
                continue
            bits = sum(1 << i for i, t in enumerate(TAGS) if t in (v.get('tags') or []))
            cells.setdefault('%d,%d' % (int(la // 1), int(lo // 1)), []).append([v['id'], v['n'][:40], (v.get('d') or '')[:30], key, la, lo, bits])
            total += 1
    for rows in cells.values():
        rows.sort(key=lambda r: r[0])
    out = {'schema': 1, 'built': manifest.get('built', ''), 'tags': TAGS, 'total': total,
           'note': 'Row: [id, name, district, region, lat, lon, tag bits]. Cell key: floor(lat),floor(lon).',
           'cells': dict(sorted(cells.items()))}
    path = os.path.join(ROOT, 'near-index.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('near-index.json: %d villages in %d cells, %d bytes' % (total, len(cells), os.path.getsize(path)))


if __name__ == '__main__':
    sys.exit(main())
