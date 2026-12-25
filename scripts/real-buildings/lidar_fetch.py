"""Dev-time tool (docs/REAL_BUILDINGS.md "The laser scan"): downloads the
tiles of the USGS lidar survey FL_MiamiDade_D23 (published 2025, public
domain) that cover the game map, into build/real-buildings/lidar (cached).
Never imported by src/, never run at runtime.

    python scripts/real-buildings/lidar_fetch.py [--grid] [--beach] [tile ...]

A tile comes in ranges, a few at a time, and is checked for its length.
--grid turns each into its grids (lidar_grid.py) and deletes it: 4.5 GB of
tiles become about 0.6 GB. --beach takes only the 19 with a Miami Beach house.
"""
import subprocess, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'build' / 'real-buildings' / 'lidar'
BASE = ('https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/FL_MiamiDade_D23/FL_MiamiDade_1_D23/LAZ/'
        'USGS_LPC_FL_MiamiDade_D23_LID2024_{}_0901.laz')
AGENT = {'User-Agent': 'map-build-tool/0.1 (dev tool)'}
# Every tile the map's data box touches (TNM product list, 2026-12-25).
TILES = [t for r in ((317550, (0, 1, 2, 4, 5, 6)), (317850, (0, 1, 2, 4, 5, 6)), (318150, (0, 1, 2, 3, 4, 5)), (318450, (0, 1, 2, 3, 4, 5)),
                     (318750, (0, 1, 2, 3, 4, 5)), (319050, (0, 1, 2, 3, 4, 5)), (319350, (0, 1, 2, 3, 4))) for t in (r[0] + k for k in r[1])]
# Those with a house in the records (x from 1400).
BEACH = [317554, 317555, 317556, 317854, 317855, 317856, 318153, 318154, 318155, 318453, 318454, 318455, 318753, 318754, 318755, 319053, 319054, 319055, 319354]
PART = 6_000_000


def get(url, head=None, method='GET', timeout=240):
    return urllib.request.urlopen(urllib.request.Request(url, headers={**AGENT, **(head or {})}, method=method), timeout=timeout)


def part(url, a, b):
    for k in range(6):
        try:
            with get(url, {'Range': f'bytes={a}-{b}'}) as r:
                d = r.read()
            if len(d) == b - a + 1:
                return d
        except OSError:
            pass
        time.sleep(2 * (k + 1))
    raise SystemExit(f'lidar: {url} bytes {a} to {b} failed')


def fetch(t, ex):
    f = OUT / f'{t}.laz'
    if f.exists():
        return 0
    url = BASE.format(t)
    with get(url, method='HEAD') as r:
        n = int(r.headers['Content-Length'])
    tmp = f.with_suffix('.part')
    with open(tmp, 'wb') as o:
        for d in ex.map(lambda a: part(url, a, min(n, a + PART) - 1), range(0, n, PART)):
            o.write(d)
    if tmp.stat().st_size != n:
        raise SystemExit(f'lidar: {t} is short')
    tmp.rename(f)
    return n


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    args = sys.argv[1:]
    want = [int(a) for a in args if a.isdigit()] or (BEACH if '--beach' in args else TILES)
    with ThreadPoolExecutor(8) as ex:
        for t in want:
            t0 = time.time()
            if '--grid' in args and (OUT.parent / 'grid' / f'{t}.done').exists():
                print(f'{t}: gridded', flush=True)
                continue
            n = fetch(t, ex)
            print(f'{t}: {n / 1e6:.0f} MB in {time.time() - t0:.0f} s' if n else f'{t}: cached', flush=True)
            if '--grid' in args:
                subprocess.run([sys.executable, str(Path(__file__).with_name('lidar_grid.py')), str(t)], check=True)
                (OUT / f'{t}.laz').unlink()
