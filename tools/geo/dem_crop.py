"""Cut the part of an SRTM 1 arc-second tile that covers the circuit and keep it in the repo as a small JSON file.

Only needed when the area changes. The tile (public domain, NASA SRTM) comes from
https://elevation-tiles-prod.s3.amazonaws.com/skadi/N40/N40E049.hgt.gz

Usage: python3 tools/geo/dem_crop.py path/to/N40E049.hgt.gz   (writes tools/geo/baku-srtm1.json)
"""
import gzip
import json
import sys

import numpy as np

from geo import DEM_JSON

TILE_LAT, TILE_LON = 40, 49  # south-west corner of the tile
NORTH, SOUTH, WEST, EAST = 40.386, 40.354, 49.824, 49.866
N = 3600  # steps per degree, the tile has N + 1 samples per side and starts at its north edge


def main():
    raw = gzip.open(sys.argv[1]).read()
    tile = np.frombuffer(raw, dtype='>i2').reshape(N + 1, N + 1)
    r0, r1 = int((TILE_LAT + 1 - NORTH) * N), int((TILE_LAT + 1 - SOUTH) * N) + 1
    c0, c1 = int((WEST - TILE_LON) * N), int((EAST - TILE_LON) * N) + 1
    window = tile[r0:r1 + 1, c0:c1 + 1]
    if (window == -32768).any():
        sys.exit('the window has voids')
    out = {'source': 'NASA SRTM 1 arc-second, tile N40E049 (public domain)',
           'north': TILE_LAT + 1 - r0 / N, 'west': TILE_LON + c0 / N, 'step': 1 / N,
           'rows': window.astype(int).tolist()}
    json.dump(out, open(DEM_JSON, 'w'), separators=(',', ':'))
    print(f'{window.shape[0]} x {window.shape[1]} samples, {window.min()} to {window.max()} m -> {DEM_JSON}')


if __name__ == '__main__':
    main()
