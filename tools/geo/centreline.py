"""Trace the circuit centre line along OSM streets.

The bacinger line (MIT) is only a coarse guide (86 points). Here the OSM streets become a graph and the lap is
the cheapest route through it that stays close to the guide. That gives the true street centre line, the right
carriageway on dual roads (one-way tags) and the short `highway=raceway` connectors OSM has at the corners.

Usage: python3 tools/geo/centreline.py   (writes pts, streets, lat0, lon0 to assets/tracks/baku/track.json)
"""
import heapq
import json
import math
import sys

import numpy as np

from geo import (LAT0, LON0, OSM_GEOJSON, PIT_LANE_NAME, TRACK_JSON, closed_length, dist_to_polyline,
                 load_features, resample_closed, signed_area, smooth_closed, xy)

GUIDE = 'tools/geo/baku-bacinger-az-2016.geojson'
STEP = 2.0            # metres between output points
CORNER_SIGMA = 5.0    # metres, rounds the sharp street intersections (about 8 m minimum radius at 90 degrees)
ANCHOR_MIN_SEG = 60   # guide segments at least this long give an anchor at their middle
CLASS_COST = {'raceway': 0.6, 'trunk': 1, 'primary': 1, 'secondary': 1, 'tertiary': 1, 'residential': 1.1,
              'unclassified': 1.1, 'trunk_link': 1.1, 'primary_link': 1.1, 'secondary_link': 1.1,
              'living_street': 1.3, 'service': 1.4, 'pedestrian': 1.6}
WRONG_WAY_COST = 4.0  # racing follows the traffic direction on the dual carriageways
DEVIATION_SCALE = 15  # metres from the guide at which an edge costs twice its length


def load_guide():
    g = json.load(open(GUIDE))['features'][0]['geometry']['coordinates']
    G = np.array([xy(c) for c in g])
    if np.hypot(*(G[0] - G[-1])) < 1:
        G = G[:-1]
    return G if signed_area(G) < 0 else G[::-1]  # anticlockwise on screen


def build_graph(features, G):
    """nodes: key -> xy. adj: key -> [(key2, cost, name)]. Costs are directed."""
    A, B = G, np.roll(G, -1, 0)
    nodes, adj = {}, {}
    for f in features:
        p, g = f['properties'], f['geometry']
        kind = p.get('highway')
        if g['type'] != 'LineString' or kind not in CLASS_COST or p.get('name') == PIT_LANE_NAME:
            continue
        name = p.get('name') or kind
        oneway = p.get('oneway') == 'yes'
        keys = [(round(c[0], 7), round(c[1], 7)) for c in g['coordinates']]
        for k, c in zip(keys, g['coordinates']):
            nodes[k] = np.array(xy(c))
        for a, b in zip(keys, keys[1:]):
            if a == b:
                continue
            length = float(np.hypot(*(nodes[b] - nodes[a])))
            dev = dist_to_polyline((nodes[a] + nodes[b]) / 2, A, B)
            base = length * CLASS_COST[kind] * (1 + (dev / DEVIATION_SCALE) ** 2)
            adj.setdefault(a, []).append((b, base, name))
            adj.setdefault(b, []).append((a, base * (WRONG_WAY_COST if oneway else 1), name))
    return nodes, adj


def anchors(G, nodes, adj):
    """One graph node per long guide segment: the head of the best aligned edge near the segment middle."""
    out = []
    for a, b in zip(G, np.roll(G, -1, 0)):
        seg = b - a
        ln = float(np.hypot(*seg))
        if ln < ANCHOR_MIN_SEG:
            continue
        mid, u = (a + b) / 2, seg / ln
        best = None
        for k, edges in adj.items():
            if abs(nodes[k][0] - mid[0]) > 60 or abs(nodes[k][1] - mid[1]) > 60:
                continue
            for k2, cost, _ in edges:
                e = nodes[k2] - nodes[k]
                el = float(np.hypot(*e))
                if el < 1 or float(e @ u) / el < 0.9:
                    continue
                d = dist_to_polyline(mid, nodes[k][None], nodes[k2][None])
                score = d * cost / el  # distance, weighted by wrong-way and class cost
                if d < 45 and (best is None or score < best[0]):
                    best = (score, k2)
        if best:
            out.append(best[1])
    return [k for i, k in enumerate(out) if k != out[i - 1]]


def route(adj, src, dst):
    dist, prev, heap = {src: 0.0}, {}, [(0.0, src)]
    while heap:
        d, k = heapq.heappop(heap)
        if k == dst:
            break
        if d > dist.get(k, math.inf):
            continue
        for k2, cost, name in adj.get(k, []):
            nd = d + cost
            if nd < dist.get(k2, math.inf):
                dist[k2], prev[k2] = nd, (k, name)
                heapq.heappush(heap, (nd, k2))
    if dst not in prev and dst != src:
        sys.exit(f'no route between anchors {src} -> {dst}')
    path, k = [], dst
    while k != src:
        k, name = prev[k]
        path.append((k, name))
    return path[::-1]  # [(node, name of the edge leaving it)], ends before dst


def main():
    G = load_guide()
    nodes, adj = build_graph(load_features(OSM_GEOJSON), G)
    anc = anchors(G, nodes, adj)
    lap = []
    for a, b in zip(anc, anc[1:] + anc[:1]):
        lap += route(adj, a, b)
    # drop out-and-back spurs (A, B, A)
    changed = True
    while changed:
        changed = False
        for i in range(len(lap)):
            if lap[i - 1][0] == lap[(i + 1) % len(lap)][0]:
                del lap[i]
                del lap[i - 1 if i else -1]
                changed = True
                break
    sharp = np.array([nodes[k] for k, _ in lap])
    names = [n for _, n in lap]
    dense, idx = resample_closed(sharp, 0.5)
    smooth = smooth_closed(dense, CORNER_SIGMA / 0.5)
    P, idx2 = resample_closed(smooth, STEP)
    point_names = [names[idx[i]] for i in idx2]
    streets = [[i, n] for i, n in enumerate(point_names) if i == 0 or n != point_names[i - 1]]
    dev = [dist_to_polyline(p, G, np.roll(G, -1, 0)) for p in P]
    print(f'anchors {len(anc)}  nodes {len(lap)}  sharp {closed_length(sharp):.0f} m  smooth {closed_length(P):.0f} m'
          f'  (official 6003)  median dev from guide {np.median(dev):.1f} m  max {max(dev):.0f} m')
    json.dump({'pts': P.round(2).tolist(), 'streets': streets, 'lat0': LAT0, 'lon0': LON0},
              open(TRACK_JSON, 'w'), ensure_ascii=False)


if __name__ == '__main__':
    main()
