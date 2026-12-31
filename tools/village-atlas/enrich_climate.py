#!/usr/bin/env python3
"""Add real monthly climate normals to every atlas village (run in CI; the data server is not reachable everywhere).

Source: TerraClimate 1991–2020 monthly climatology, ~4 km grid (Abatzoglou et al. 2018), public domain (CC0).
Downloads only the hill-region subsets (tmax, tmin, ppt) through the THREDDS NetCDF subset service, then writes
for each village:  cl = {"tx": [12 °C], "tn": [12 °C], "p": [12 mm], "src": "TerraClimate 1991-2020"}.
A 4 km cell averages its terrain, so a ridge-top or valley-floor village can be a few degrees off; the app says so.

Usage: python3 tools/village-atlas/enrich_climate.py [--cache /tmp/terraclimate]
"""
import argparse, json, time, urllib.request, urllib.error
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


def read_nc(path, var, cut=None):
    head = Path(path).read_bytes()[:400]
    if head[:4] == b'\x89HDF':  # the climatology/ files arrive as NetCDF-4 (HDF5) even when netcdf3 is asked for
        return read_nc4(path, var, cut)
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


def read_nc4(path, var, box=None):
    """NetCDF-4 reader. A whole-globe file (fileServer fallback) is cut to the box before reading."""
    import netCDF4  # pip netCDF4; applies scale_factor/add_offset and masks fill values itself
    ds = netCDF4.Dataset(str(path)); v = ds.variables[var]; v.set_auto_maskandscale(True)
    la = [float(x) for x in ds.variables['lat'][:]]; lo = [float(x) for x in ds.variables['lon'][:]]
    i0, i1, j0, j1 = 0, len(la), 0, len(lo)
    if box:
        s, n, w, e = box
        rows = [i for i, x in enumerate(la) if s <= x <= n]; cols = [j for j, x in enumerate(lo) if w <= x <= e]
        if rows and cols: i0, i1, j0, j1 = rows[0], rows[-1] + 1, cols[0], cols[-1] + 1
    arr = v[:, i0:i1, j0:j1]; lats = la[i0:i1]; lons = lo[j0:j1]
    mask = arr.mask if hasattr(arr, 'mask') else None; data = arr.data if hasattr(arr, 'data') else arr
    vals = [[[None if (mask is not None and mask.shape and mask[m, i, j]) else float(data[m, i, j]) for j in range(data.shape[2])]
             for i in range(data.shape[1])] for m in range(data.shape[0])]
    ds.close()
    return Grid(lats, lons, vals)


FILESERVER = 'http://thredds.northwestknowledge.net:8080/thredds/fileServer/TERRACLIMATE_ALL/climatology/TerraClimate_19912020_{v}.nc'


def is_netcdf(p):
    try:
        head = Path(p).read_bytes()[:4] if Path(p).stat().st_size > 1024 else b''
    except OSError:
        return False
    return head[:3] == b'CDF' or head == b'\x89HDF'


def download(url, dest, tries=3, wait=60):
    """The climate server is a busy university THREDDS: empty replies and refused connections happen. Retry gently."""
    last = None
    for k in range(tries):
        try:
            tmp = Path(str(dest) + '.part')
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'RoamWiseVillageAtlas/1.0'}), timeout=900) as r, open(tmp, 'wb') as out:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk: break
                    out.write(chunk)
            if is_netcdf(tmp): tmp.replace(dest); return True
            last = ValueError('empty or non-NetCDF reply from ' + url.split('?')[0])
        except urllib.error.HTTPError as err:
            if err.code == 404: return False
            last = err
        except (urllib.error.URLError, OSError, TimeoutError) as err:
            last = err
        print('climate download retry', k + 1, 'of', tries, '-', last)
        if k + 1 < tries: time.sleep(wait)
    raise last


def fetch(var, box, cache, wait=60):
    """Returns (path, cut): cut is the box when the file is the whole globe and must be cut while reading."""
    root = Path(cache); root.mkdir(parents=True, exist_ok=True)
    p = root / f'{var}_{box}.nc'
    if is_netcdf(p): return p, None
    s, n, w, e = BOXES[box]
    for base in NCSS_CANDIDATES:  # 1) small server-side subset
        try:
            if download(base.format(v=var) + f'?var={var}&north={n}&south={s}&west={w}&east={e}&accept=netcdf3', p, tries=2, wait=wait):
                print('climate source:', base.format(v=var)); return p, None
        except Exception as err:
            print('subset failed:', err)
    full = root / f'{var}_globe.nc'  # 2) whole file (~95 MB), cut locally
    if is_netcdf(full) or download(FILESERVER.format(v=var), full, tries=3, wait=wait):
        print('climate source:', FILESERVER.format(v=var)); return full, BOXES[box]
    raise RuntimeError('TerraClimate unavailable for ' + var)


def check_complete(grid, label):
    """On 29 Dec 2026 the server published new files with only January filled in. Such a file must stop the run (so the
    nightly job tries again) instead of looking like 'no data here' for every village."""
    blank = [m + 1 for m in range(12) if not any(x is not None for row in grid.v[m] for x in row)]
    if blank:
        raise RuntimeError(f'TerraClimate file for {label} is incomplete at the source: no values for months {blank}')
    return grid


def missing():
    """Villages still waiting for climate normals. Those the grid has no data for (counted by the last full run) do not
    count, so a nightly check does not keep downloading for villages that can never be filled."""
    man = json.loads((DIR / 'manifest.json').read_text())
    n = sum(1 for r in man['regions'] for v in json.loads((DIR / (r + '.json')).read_text())['villages'] if not v.get('cl'))
    return max(0, n - (man.get('climate') or {}).get('noDataCells', 0))


def enrich(cache, opener=None):
    def open_grid_default(var, box):
        path, cut = fetch(var, box, cache)
        return read_nc(path, var, cut)
    open_grid = opener or open_grid_default
    grids = {(var, box): check_complete(open_grid(var, box), f'{var} {box}') for var in ('tmax', 'tmin', 'ppt') for box in BOXES}
    man = json.loads((DIR / 'manifest.json').read_text()); n = 0; bare = 0
    for region in man['regions']:
        f = DIR / (region + '.json'); d = json.loads(f.read_text()); box = 'northeast' if region == 'northeast' else 'west'
        for v in d['villages']:
            tx, tn, p = (grids[(k, box)].at(v['la'], v['lo']) for k in ('tmax', 'tmin', 'ppt'))
            if None in tx or None in tn or None in p:
                bare += 0 if v.get('cl') else 1
                continue
            v['cl'] = {'tx': [round(x) for x in tx], 'tn': [round(x) for x in tn], 'p': [round(x) for x in p], 'src': 'TerraClimate 1991-2020 (CC0)'}; n += 1
        f.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    man['climate'] = {'source': 'TerraClimate 1991-2020 monthly normals, ~4 km grid', 'licence': 'CC0', 'villages': n, 'noDataCells': bare}
    (DIR / 'manifest.json').write_text(json.dumps(man, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print('climate added to', n, 'villages'); return n


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--cache', default='/tmp/terraclimate')
    ap.add_argument('--missing', action='store_true', help='only print how many villages still need climate normals')
    a = ap.parse_args()
    print(missing()) if a.missing else enrich(a.cache)
