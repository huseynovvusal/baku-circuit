"""Shared helpers for the geo pipeline. Plane: metres, x east, y south (screen-down)."""
import json
import math
import sys

import numpy as np

LAT0, LON0 = 40.369, 49.843
# Metres per degree on the WGS84 ellipsoid at LAT0 (meridian and parallel radii of curvature).
# The first version of the pipeline used the equatorial value for latitude, which made the map 0.42 % too short
# north-south and 0.14 % too short east-west.
_E2 = 0.00669437999014
_S2 = math.sin(math.radians(LAT0)) ** 2
KY = math.radians(1) * 6378137.0 * (1 - _E2) / (1 - _E2 * _S2) ** 1.5
KX = math.radians(1) * 6378137.0 / math.sqrt(1 - _E2 * _S2) * math.cos(math.radians(LAT0))

TRACK_JSON = 'assets/tracks/baku/track.json'
OSM_GEOJSON = 'tools/geo/baku-osm.geojson'
GUIDE_GEOJSON = 'tools/geo/baku-bacinger-az-2016.geojson'
DEM_JSON = 'tools/geo/baku-srtm1.json'
PIT_LANE_NAME = 'Pit Lane'  # OSM way 1513267145
STEP = 4.0  # metres between track samples


def xy(c):
    """[lon, lat] -> (x, y) metres."""
    return ((c[0] - LON0) * KX, -(c[1] - LAT0) * KY)


def lonlat(p):
    return (LON0 + p[0] / KX, LAT0 - p[1] / KY)


def load_features(path=OSM_GEOJSON):
    return json.load(open(path))['features']


def track_path(argv=None):
    """The track file a step works on: first command line argument, else the game asset."""
    argv = sys.argv if argv is None else argv
    return argv[1] if len(argv) > 1 else TRACK_JSON


def load_track(path):
    return json.load(open(path))


def save_track(track, path):
    json.dump(track, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))


def closed_length(P):
    return float(np.hypot(*(np.roll(P, -1, 0) - P).T).sum())


def signed_area(P):
    """y-down plane: negative = anticlockwise as seen on screen."""
    return float(0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]))


def cumulative(P, closed=True):
    """Distance of every vertex from the first one. For a closed line the last entry is the full length."""
    Q = np.vstack([P, P[:1]]) if closed else P
    return np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(Q, axis=0).T))])


def resample_closed(P, step=None, n=None):
    """Resample a closed polyline to n equal steps (n from `step` if not given).
    Returns (points, index of the source vertex at or before each point)."""
    Q = np.vstack([P, P[:1]])
    cum = cumulative(P)
    if n is None:
        n = int(round(cum[-1] / step))
    u = np.arange(n) * cum[-1] / n
    R = np.c_[np.interp(u, cum, Q[:, 0]), np.interp(u, cum, Q[:, 1])]
    idx = np.minimum(np.searchsorted(cum, u, side='right') - 1, len(P) - 1)
    return R, idx


def resample_open(P, step):
    cum = cumulative(P, closed=False)
    n = max(2, int(round(cum[-1] / step)) + 1)
    u = np.linspace(0, cum[-1], n)
    return np.c_[np.interp(u, cum, P[:, 0]), np.interp(u, cum, P[:, 1])]


def gauss_kernel(sigma_samples):
    r = max(1, int(math.ceil(sigma_samples * 4)))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma_samples) ** 2)
    return k / k.sum(), r


def smooth_closed(values, sigma_samples):
    """Circular Gaussian smoothing along axis 0."""
    k, r = gauss_kernel(sigma_samples)
    v = np.asarray(values, float)
    reps = int(math.ceil(r / len(v)))
    pad = np.concatenate([np.concatenate([v] * reps)[-r:], v, np.concatenate([v] * reps)[:r]])
    if v.ndim == 1:
        return np.convolve(pad, k, 'valid')
    return np.stack([np.convolve(pad[:, c], k, 'valid') for c in range(v.shape[1])], axis=1)


def smooth_open(values, sigma_samples):
    """Gaussian smoothing of an open polyline, end points stay where they are."""
    k, r = gauss_kernel(sigma_samples)
    v = np.asarray(values, float)
    pad = np.concatenate([np.repeat(v[:1], r, 0), v, np.repeat(v[-1:], r, 0)])
    return np.stack([np.convolve(pad[:, c], k, 'valid') for c in range(v.shape[1])], axis=1)


def headings(P):
    """Unwrapped direction of travel at every sample of a closed line, radians (central difference)."""
    d = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    return np.unwrap(np.arctan2(d[:, 1], d[:, 0]))


def curvature(P):
    """Signed curvature at every sample of a closed line, 1/m. Positive = turning right on screen (y down)."""
    a, b, c = np.roll(P, 1, 0), P, np.roll(P, -1, 0)
    ab, bc, ac = b - a, c - b, c - a
    cross = ab[:, 0] * bc[:, 1] - ab[:, 1] * bc[:, 0]
    den = np.hypot(*ab.T) * np.hypot(*bc.T) * np.hypot(*ac.T)
    return 2 * cross / np.maximum(den, 1e-9)


def project(p, P, closed=True):
    """Nearest point of polyline P to p. Returns (distance along P, signed offset, segment index).
    Offset is positive to the right of the direction of travel (y down)."""
    A = P
    B = np.roll(P, -1, 0) if closed else np.vstack([P[1:], P[-1:]])
    AB = B - A
    ln2 = np.maximum((AB * AB).sum(1), 1e-9)
    t = np.clip(((p - A) * AB).sum(1) / ln2, 0, 1)
    C = A + AB * t[:, None]
    d = np.hypot(*(C - p).T)
    i = int(d.argmin())
    cum = cumulative(P, closed)
    side = AB[i, 0] * (p[1] - A[i, 1]) - AB[i, 1] * (p[0] - A[i, 0])
    return float(cum[i] + t[i] * math.sqrt(ln2[i])), float(math.copysign(d[i], side)), i
