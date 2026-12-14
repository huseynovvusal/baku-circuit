"""Debug pictures of the track over the OSM data (Pillow only).

Usage (repo root):
  python3 tools/geo/preview.py out.png [track.json] [x0 y0 x1 y1 [px_per_metre]]   map, default: whole lap
  python3 tools/geo/preview.py out.png [track.json] --profile                       elevation and width along the lap
Write the pictures outside the repo (or to docs/research/ when one is worth keeping).
"""
import sys

import numpy as np
from PIL import Image, ImageDraw

from geo import TRACK_JSON, load_features, load_track, xy

ROAD = {'raceway': (200, 40, 200), 'trunk': (230, 120, 40), 'primary': (230, 150, 60), 'secondary': (200, 180, 40),
        'tertiary': (120, 160, 60), 'pedestrian': (120, 200, 200), 'service': (170, 170, 205)}
SKIP = {'footway', 'steps', 'path', 'cycleway'}


def edges(P, width):
    d = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    d /= np.hypot(*d.T)[:, None]
    normal = np.c_[-d[:, 1], d[:, 0]]
    half = np.asarray(width)[:, None] / 2
    return P - normal * half, P + normal * half


def draw_map(track, out, box, scale):
    P = np.array(track['pts'])
    x0, y0, x1, y1 = box
    W, H = int((x1 - x0) * scale), int((y1 - y0) * scale)
    im = Image.new('RGB', (W, H), (236, 231, 216))
    d = ImageDraw.Draw(im)

    def T(p):
        return ((p[0] - x0) * scale, (p[1] - y0) * scale)

    feats = load_features()
    for f in feats:
        p, g = f['properties'], f['geometry']
        if g['type'] != 'Polygon':
            continue
        ring = [T(xy(c)) for c in g['coordinates'][0]]
        if p.get('leisure') in ('park', 'garden'):
            d.polygon(ring, fill=(203, 226, 192))
        elif p.get('natural') == 'water':
            d.polygon(ring, fill=(170, 205, 230))
    for f in feats:
        p, g = f['properties'], f['geometry']
        if 'building' in p and g['type'] == 'Polygon':
            d.polygon([T(xy(c)) for c in g['coordinates'][0]], fill=(206, 196, 172), outline=(165, 155, 135))
    for f in feats:
        p, g = f['properties'], f['geometry']
        kind = p.get('highway')
        if kind and g['type'] == 'LineString' and kind not in SKIP:
            col = ROAD.get(kind.replace('_link', ''), (125, 125, 125))
            d.line([T(xy(c)) for c in g['coordinates']], fill=col, width=3 if kind == 'raceway' else 1)
        if p.get('natural') == 'coastline' and g['type'] == 'LineString':
            d.line([T(xy(c)) for c in g['coordinates']], fill=(60, 110, 200), width=2)

    if 'width' in track and scale >= 1:
        for side in edges(P, track['width']):
            d.line([T(q) for q in side] + [T(side[0])], fill=(250, 130, 130), width=1)
    d.line([T(q) for q in P] + [T(P[0])], fill=(215, 25, 25), width=2)
    if track.get('pit'):
        d.line([T(q) for q in track['pit']], fill=(0, 140, 0), width=2)
    step = track.get('step', 4)
    every = 25 if scale >= 1.5 else 125
    for i in range(0, len(P), every):
        q = T(P[i])
        d.ellipse([q[0] - 2, q[1] - 2, q[0] + 2, q[1] + 2], fill=(110, 0, 0))
        d.text((q[0] + 4, q[1] + 3), f'{i * step:.0f}', fill=(110, 0, 0))
    q = T(P[0])
    d.rectangle([q[0] - 5, q[1] - 5, q[0] + 5, q[1] + 5], outline=(0, 0, 0), width=2)
    for k, c in enumerate(track.get('corners', []), 1):
        q = T(P[c[0]])
        d.ellipse([q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6], outline=(0, 0, 0), width=2)
        d.text((q[0] + 8, q[1] - 13), f'T{k} {c[1]}{c[2]}', fill=(0, 0, 0))
    im.save(out)
    print(out, W, H)


def draw_profile(track, out):
    n, step = len(track['pts']), track.get('step', 4)
    W, H = 1500, 520
    im = Image.new('RGB', (W, H), 'white')
    d = ImageDraw.Draw(im)

    def X(i):
        return 40 + i * (W - 50) / n

    def Y(z):
        return 300 - (z + 30) * 8

    for z in range(-30, 10, 5):
        d.line([(40, Y(z)), (W, Y(z))], fill=(225, 225, 225))
        d.text((4, Y(z) - 6), f'{z} m', fill=(0, 0, 0))
    for s in range(0, int(n * step), 250):
        d.line([(X(s / step), 20), (X(s / step), H - 20)], fill=(238, 238, 238))
        d.text((X(s / step) + 2, H - 16), str(s), fill=(0, 0, 0))
    if 'elev' in track:
        d.line([(X(i), Y(z)) for i, z in enumerate(track['elev'])], fill=(200, 30, 30), width=2)
    if 'width' in track:
        d.line([(X(i), H - 40 - w * 8) for i, w in enumerate(track['width'])], fill=(30, 90, 200), width=2)
        d.text((44, H - 40 - 16 * 8), 'width (blue, 8 px per m above the bottom line)', fill=(30, 90, 200))
    for k, c in enumerate(track.get('corners', []), 1):
        d.line([(X(c[0]), 20), (X(c[0]), H - 30)], fill=(190, 190, 190))
        d.text((X(c[0]) - 6, 6 + (k % 2) * 10), f'T{k}', fill=(0, 0, 0))
    im.save(out)
    print(out, W, H)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out = args[0]
    path = args[1] if len(args) > 1 and not args[1].lstrip('-').replace('.', '').isdigit() else TRACK_JSON
    nums = [float(a) for a in args[1:] if a.lstrip('-').replace('.', '').isdigit()]
    track = load_track(path)
    if '--profile' in sys.argv:
        return draw_profile(track, out)
    P = np.array(track['pts'])
    box = nums[:4] if len(nums) >= 4 else [*(P.min(0) - 150), *(P.max(0) + 150)]
    scale = nums[4] if len(nums) >= 5 else (0.55 if len(nums) < 4 else 3.0)
    draw_map(track, out, box, scale)


if __name__ == '__main__':
    main()
