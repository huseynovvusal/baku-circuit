"""Step 3: elevation of every track sample, metres above sea level (Baku is below it).

Source: SRTM 1 arc-second (tools/geo/baku-srtm1.json, cut out by dem_crop.py). SRTM is a surface model with 30 m
cells: in a city it sees roofs and trees, so along the lap it is too high by a few metres in places and its range is
about 33 m where the official figure is 26.8 m. The shape is right, the numbers are not, so the profile is built
like this:

1. ground estimate: the 25th percentile of the DEM within 30 m of each sample (streets are the low cells);
2. the hill (T7 to T16) keeps its detail (Gaussian, sigma 50 m) but is made to rise all the way to T13 and to fall
   all the way after it: the official highest point is T13, and the dips SRTM shows on the climb are street canyons;
3. everywhere else only the broad trend is kept (sigma 200 m): the seafront is flat in reality, the ripples are
   buildings and trees;
4. the result is scaled so that the lowest point is LOW (seafront) and the highest is LOW + RANGE.
"""
import json

import numpy as np

from geo import DEM_JSON, lonlat, smooth_closed

LOW = -24.0     # metres, official lowest point (seafront)
RANGE = 26.8    # metres, official total elevation change
GROUND_PERCENTILE = 25
GROUND_REACH = (-30, -15, 0, 15, 30)  # metres, offsets of the DEM probes around a sample
HILL_SIGMA = 80.0
FLAT_SIGMA = 200.0
HILL_MIN_RISE = 4.0   # metres above the lap median: the hill starts here
HILL_MARGIN = 60.0    # metres added to both ends of the hill
BLEND_SIGMA = 30.0
CREST_FALL = 0.004   # metres per metre, the least the lap falls after T13


class Dem:
    def __init__(self, path=DEM_JSON):
        d = json.load(open(path))
        self.z = np.array(d['rows'], float)
        self.north, self.west, self.step = d['north'], d['west'], d['step']

    def at(self, p):
        """Bilinear sample at a plane position (metres)."""
        lon, lat = lonlat(p)
        r, c = (self.north - lat) / self.step, (lon - self.west) / self.step
        i, j = int(r), int(c)
        fr, fc = r - i, c - j
        z = self.z
        return float(z[i, j] * (1 - fr) * (1 - fc) + z[i, j + 1] * (1 - fr) * fc
                     + z[i + 1, j] * fr * (1 - fc) + z[i + 1, j + 1] * fr * fc)


def monotone(v, rising):
    """Least-squares fit that never falls (or never rises): pool adjacent violators."""
    v = np.asarray(v, float) if rising else -np.asarray(v, float)
    blocks = []  # [mean, count]
    for x in v:
        blocks.append([x, 1])
        while len(blocks) > 1 and blocks[-2][0] > blocks[-1][0]:
            m, c = blocks.pop()
            blocks[-1] = [(blocks[-1][0] * blocks[-1][1] + m * c) / (blocks[-1][1] + c), blocks[-1][1] + c]
    out = np.concatenate([np.full(c, m) for m, c in blocks])
    return out if rising else -out


def profile(track):
    """Adds `elev` (one value per sample) to the track dict. Needs cornerInfo (T13)."""
    P = np.array(track['pts'])
    n, step = len(P), track['step']
    dem = Dem()
    raw = np.array([dem.at(p) for p in P])
    probes = [np.array([dx, dy]) for dx in GROUND_REACH for dy in GROUND_REACH]
    ground = np.array([np.percentile([dem.at(p + o) for o in probes], GROUND_PERCENTILE) for p in P])
    light = smooth_closed(ground, HILL_SIGMA / step)

    peak = next(c['index'] for c in track['cornerInfo'] if c['name'] == 'T13')
    high = light > np.median(light) + HILL_MIN_RISE
    if not high[peak]:
        raise SystemExit('T13 is not on the hill: check the DEM and the corner numbering')
    a = b = peak
    while high[(a - 1) % n] and a > peak - n // 2:
        a -= 1
    while high[(b + 1) % n] and b < peak + n // 2:
        b += 1
    margin = int(round(HILL_MARGIN / step))
    a, b = a - margin, b + margin
    hill_idx = np.arange(a, b + 1) % n

    # flats: bridge the hill, keep the broad trend only
    bridged = ground.copy()
    bridged[hill_idx] = np.linspace(light[a % n], light[b % n], len(hill_idx))
    flat = smooth_closed(bridged, FLAT_SIGMA / step)

    # hill: up to T13, down after it. SRTM has T14 about 1 m above T13, which is inside its noise, so the crest is
    # capped by a line that falls gently from T13.
    up = monotone(light[np.arange(a, peak + 1) % n], rising=True)
    after = np.arange(peak, b + 1)
    cap = up[-1] - CREST_FALL * (after - peak) * step
    down = monotone(np.minimum(light[after % n], cap), rising=False)
    hill = np.concatenate([up[:-1], down])

    z = flat.copy()
    z[hill_idx] = np.maximum(hill, flat[hill_idx])
    z = smooth_closed(z, BLEND_SIGMA / step)
    z = LOW + (z - z.min()) * RANGE / (z.max() - z.min())

    track['elev'] = [float(v) for v in z.round(2)]
    slope = np.abs(np.roll(z, -1) - np.roll(z, 1)) / (2 * step) * 100
    lo, hi = int(z.argmin()), int(z.argmax())
    print(f'elevation: SRTM raw {raw.min():.1f} to {raw.max():.1f} m (range {np.ptp(raw):.1f}), ground estimate '
          f'range {np.ptp(light):.1f}; calibrated {z.min():.1f} m at {lo * step:.0f} m to {z.max():.1f} m at '
          f'{hi * step:.0f} m (T13 apex at {peak * step:.0f} m is {z[peak]:.2f} m), hill from {(a % n) * step:.0f} m '
          f'to {(b % n) * step:.0f} m, steepest {slope.max():.1f} % at {int(slope.argmax()) * step:.0f} m')
    return z
