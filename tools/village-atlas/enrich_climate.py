#!/usr/bin/env python3
"""Add real monthly climate normals to every atlas village (run in CI; the data server is not reachable everywhere).

Source: TerraClimate 1991–2020 monthly climatology, ~4 km grid (Abatzoglou et al. 2018), public domain (CC0).
Downloads only the hill-region subsets (tmax, tmin, ppt) through the THREDDS NetCDF subset service, then writes
for each village:  cl = {"tx": [12 °C], "tn": [12 °C], "p": [12 mm], "src": "TerraClimate 1991-2020"}.
A 4 km cell averages its terrain, so a ridge-top or valley-floor village can be a few degrees off; the app says so.

Usage: python3 tools/village-atlas/enrich_climate.py [--cache /tmp/terraclimate]
"""
import argparse, json, urllib.request, urllib.error
from pathlib import Path

DIR = Path(__file__).resolve().parents[2] / 'itinerary-library' / 'villages'
# TerraClimate moved its 1991-2020 normals from summaries/TerraClimate19912020_* to climatology/TerraClimate_19912020_*
# (early 2026); the old path now answers 404. Try the current one first, then the older layouts.
NCSS_CANDIDATES = [
    'http://thredds.northwestknowledge.net:8080/thredds/ncss/grid/TERRACLIMATE_ALL/climatology/TerraClimate_19912020_{v}.nc',
    'http://thredds.northwestknowledge.net:8080/thredds/ncss/TERRACLIMATE_ALL/climatology/TerraClimate_19912020_{v}.nc',
    'http://thredds.northwestknowledge.net:8080/thredds/ncss/grid/TERRACLIMATE_ALL/summaries/TerraClimate19912020_{v}.nc',
    'http://thredds.northwestknowledge.net:8080/thredds/ncss/TERRACLIMATE_ALL/summaries/TerraClimate19912020_{v}.nc',
]
NCSS = NCSS_CANDIDATES[0]
BOXES = {'west': (28.4, 36.3, 74.9, 81.3), 'northeast': (21.4, 29.7, 87.8, 97.6)}  # Uttarakhand+Himachal+Ladakh, North East


class Grid:
    """One variable over one box: values[month][row][col] in real units, plus its lat/lon axes."""
    def __init__(self, lats, lons, values):
        self.lats, self.lons, self.v = list(lats), list(lons), values

    def at(self, la, lo):
        i = min(range(len(self.lats)), key=lambda k: abs(self.lats[k] - la))
        j = min(range(len(self.lons)), key=lambda k: abs(self.lons[k] - lo))
        out = []
        for m in range(12):
            x = self.v[m][i][j]
            if x is None:  # sea/no-data cell: look at the 8 neighbours
                ring = [self.v[m][a][b] for a in range(max(0, i - 1), min(len(self.lats), i + 2)) for b in range(max(0, j - 1), min(len(self.lons), j + 2))]
                ring = [r for r in ring if r is not None]
                x = sum(ring) / len(ring) if ring else None
            out.append(x)
        return out


def read_nc(path, var):
    head = Path(path).read_bytes()[:400]
    if head[:4] == b'\x89HDF':  # the climatology/ files arrive as NetCDF-4 (HDF5) even when netcdf3 is asked for
        return read_nc4(path, var)
    if head[:3] != b'CDF':
        raise ValueError('Not a NetCDF file from the climate server: ' + head[:200].decode('utf-8', 'replace'))
    from scipy.io import netcdf_file
    f = netcdf_file(str(path), 'r', mmap=False)
    v = f.variables[var]; data = v.data.astype('float64')
    scale = float(getattr(v, 'scale_factor', 1.0)); off = float(getattr(v, 'add_offset', 0.0))
    fill = getattr(v, '_FillValue', None); miss = getattr(v, 'missing_value', None)
    lats = f.variables['lat'].data.tolist(); lons = f.variables['lon'].data.tolist()
    vals = []
    for m in range(data.shape[0]):
        rows = []
        for i in range(data.shape[1]):
            row = []
            for j in range(data.shape[2]):
                raw = v.data[m, i, j]
                row.append(None if (fill is not None and raw == fill) or (miss is not None and raw == miss) else float(raw) * scale + off)
            rows.append(row)
        vals.append(rows)
    f.close()
    return Grid(lats, lons, vals)


def read_nc4(path, var):
    import netCDF4  # pip netCDF4; applies scale_factor/add_offset and masks fill values itself
    ds = netCDF4.Dataset(str(path)); v = ds.variables[var]; v.set_auto_maskandscale(True)
    arr = v[:]; lats = [float(x) for x in ds.variables['lat'][:]]; lons = [float(x) for x in ds.variables['lon'][:]]
    mask = arr.mask if hasattr(arr, 'mask') else None; data = arr.data if hasattr(arr, 'data') else arr
    vals = [[[None if (mask is not None and mask.shape and mask[m, i, j]) else float(data[m, i, j]) for j in range(data.shape[2])]
             for i in range(data.shape[1])] for m in range(data.shape[0])]
    ds.close()
    return Grid(lats, lons, vals)


def fetch(var, box, cache):
    p = Path(cache) / f'{var}_{box}.nc'
    if not p.exists():
        s, n, w, e = BOXES[box]
        p.parent.mkdir(parents=True, exist_ok=True)
        last = None
        for base in NCSS_CANDIDATES:
            url = base.format(v=var) + f'?var={var}&north={n}&south={s}&west={w}&east={e}&accept=netcdf3'
            try:
                p.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'RoamWiseVillageAtlas/1.0'}), timeout=600).read())
                print('climate source:', url.split('?')[0]); break
            except urllib.error.HTTPError as err:
                last = err
                if err.code != 404: raise
        else:
            raise last
    return p


def enrich(cache, opener=None):
    open_grid = opener or (lambda var, box: read_nc(fetch(var, box, cache), var))
    grids = {(var, box): open_grid(var, box) for var in ('tmax', 'tmin', 'ppt') for box in BOXES}
    man = json.loads((DIR / 'manifest.json').read_text()); n = 0
    for region in man['regions']:
        f = DIR / (region + '.json'); d = json.loads(f.read_text()); box = 'northeast' if region == 'northeast' else 'west'
        for v in d['villages']:
            tx, tn, p = (grids[(k, box)].at(v['la'], v['lo']) for k in ('tmax', 'tmin', 'ppt'))
            if None in tx or None in tn or None in p: continue
            v['cl'] = {'tx': [round(x) for x in tx], 'tn': [round(x) for x in tn], 'p': [round(x) for x in p], 'src': 'TerraClimate 1991-2020 (CC0)'}; n += 1
        f.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    man['climate'] = {'source': 'TerraClimate 1991-2020 monthly normals, ~4 km grid', 'licence': 'CC0', 'villages': n}
    (DIR / 'manifest.json').write_text(json.dumps(man, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print('climate added to', n, 'villages'); return n


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--cache', default='/tmp/terraclimate'); a = ap.parse_args(); enrich(a.cache)
