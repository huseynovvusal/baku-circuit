"""Step 1: the circuit centre line, routed along OSM street centre lines.

OSM has short `highway=raceway` ways where the circuit leaves the normal street geometry (T1, T2, T3, T4, T7,
the castle exit at T12, T16 and the crossover on the seafront). They are listed below in lap order. The lap is the
shortest path through the street graph that visits them in that order. Two rules make the path unique:

- one-way tags count only on `trunk` roads. Neftçilər prospekti and Zərifə Əliyeva küçəsi are dual carriageways and
  the race runs with the traffic on both. Xaqani, Puşkin and İstiqlaliyyət are one-way for traffic against the
  racing direction, so their tags must not count.
- `raceway` ways are cheaper than streets, `service` and `pedestrian` ways dearer.

The OSM corner geometry is already drawn as arcs with nodes every 2 to 10 m, so the line is only smoothed lightly
(Gaussian, sigma 2.5 m). That keeps the corner radii (8 to 20 m) and costs about 6 m of lap length.
The bacinger line (MIT) is no longer an input, only a cross-check.
"""
import heapq
import json
import math
import sys

import numpy as np

from geo import (GUIDE_GEOJSON, LAT0, LON0, PIT_LANE_NAME, STEP, closed_length, curvature, load_features, project,
                 resample_closed, signed_area, smooth_closed, xy)

# (OSM way id, what it is). Each way is drawn in the racing direction.
RACEWAY_ROUTE = [
    ('1168829203', 'T1, Neftçilər -> Puşkin'),
    ('1558829713', 'T2, Puşkin -> Xaqani'),
    ('1558832741', 'T3, Xaqani -> Bülbül'),
    ('1558832742', 'T4, Bülbül -> Zərifə Əliyeva'),
    ('1558837058', 'T7, Neftçilər -> Əziz Əliyev'),
    ('1558839567', 'T12 exit, castle -> İstiqlaliyyət'),
    ('822375070', 'T16, Niyazi -> Neftçilər (Azneft)'),
    ('1558855504', 'seafront crossover below the Maiden Tower'),
]
CLASS_COST = {'raceway': 0.5, 'trunk': 1, 'primary': 1, 'secondary': 1, 'tertiary': 1, 'residential': 1.1,
              'unclassified': 1.1, 'trunk_link': 1.1, 'primary_link': 1.1, 'secondary_link': 1.1,
              'living_street': 1.5, 'service': 2, 'pedestrian': 2}
ONEWAY_CLASSES = {'trunk'}
WRONG_WAY_COST = 8.0
DENSE = 0.5           # metres, working resolution before the final resample
CORNER_SIGMA = 2.5    # metres
# OSM has no start line. Pole position is 111 m before the T1 braking point (official), the braking zone is
# about 120 m long, so the line is put this far before the T1 apex.
START_TO_T1_APEX = 230.0


def node_key(c):
    return (round(c[0], 7), round(c[1], 7))


def build_graph(features):
    """nodes: key -> xy. adj: key -> [(key2, cost, way id)]. ways: id -> properties. ends: id -> (first, last)."""
    nodes, adj, ways, ends = {}, {}, {}, {}
    for f in features:
        p, g = f['properties'], f['geometry']
        kind = p.get('highway')
        if g['type'] != 'LineString' or kind not in CLASS_COST or p.get('name') == PIT_LANE_NAME:
            continue
        wid = p['@id'].split('/')[1]
        keys = [node_key(c) for c in g['coordinates']]
        ways[wid], ends[wid] = p, (keys[0], keys[-1])
        for k, c in zip(keys, g['coordinates']):
            nodes[k] = np.array(xy(c))
        oneway = kind in ONEWAY_CLASSES and p.get('oneway') == 'yes'
        for a, b in zip(keys, keys[1:]):
            if a == b:
                continue
            cost = float(np.hypot(*(nodes[b] - nodes[a]))) * CLASS_COST[kind]
            adj.setdefault(a, []).append((b, cost, wid))
            adj.setdefault(b, []).append((a, cost * (WRONG_WAY_COST if oneway else 1), wid))
    return nodes, adj, ways, ends


def shortest(adj, src, dst):
    """Dijkstra. Returns [(node, id of the way leaving it)], ending before dst."""
    dist, prev, heap = {src: 0.0}, {}, [(0.0, src)]
    while heap:
        d, k = heapq.heappop(heap)
        if k == dst:
            break
        if d > dist.get(k, math.inf):
            continue
        for k2, cost, wid in adj.get(k, []):
            nd = d + cost
            if nd < dist.get(k2, math.inf):
                dist[k2], prev[k2] = nd, (k, wid)
                heapq.heappush(heap, (nd, k2))
    if dst not in prev:
        sys.exit(f'no route {src} -> {dst}')
    path, k = [], dst
    while k != src:
        k, wid = prev[k]
        path.append((k, wid))
    return path[::-1]


def route_lap(features):
    """The lap as street graph nodes: (sharp polyline, way id per vertex, ways)."""
    nodes, adj, ways, ends = build_graph(features)
    via = []
    for wid, _ in RACEWAY_ROUTE:
        if wid not in ends:
            sys.exit(f'raceway way {wid} is missing from the OSM extract')
        via += list(ends[wid])
    lap = []
    for a, b in zip(via, via[1:] + via[:1]):
        lap += shortest(adj, a, b)
    seen = [k for k, _ in lap]
    if len(set(seen)) != len(seen):
        sys.exit('the route visits a node twice: a raceway way is drawn against the racing direction')
    sharp = np.array([nodes[k] for k, _ in lap])
    if signed_area(sharp) >= 0:
        sys.exit('the route is not anticlockwise')
    return sharp, [wid for _, wid in lap], ways


def guide_check(P):
    """Deviation of the bacinger line from the lap, metres (median, max)."""
    g = json.load(open(GUIDE_GEOJSON))['features'][0]['geometry']['coordinates']
    dev = [abs(project(np.array(xy(c)), P)[1]) for c in g]
    return float(np.median(dev)), float(max(dev))


def trace():
    """The smoothed lap at about STEP spacing, starting anywhere: (points, OSM way id per sample, ways)."""
    sharp, way_ids, ways = route_lap(load_features())
    dense, src = resample_closed(sharp, DENSE)
    smooth = smooth_closed(dense, CORNER_SIGMA / DENSE)
    P, idx = resample_closed(smooth, STEP)
    print(f'centre line: {closed_length(sharp):.1f} m along the OSM nodes, {closed_length(smooth):.1f} m smoothed')
    return P, [way_ids[src[i]] for i in idx], ways


def finish(P, sample_way, ways):
    """Put sample 0 on the start line and resample. Returns the track dict and the OSM tags under every sample."""
    n = int(round(closed_length(P) / STEP))
    P, idx = resample_closed(P, n=n)
    sample_way = [sample_way[i] for i in idx]
    # start line: a fixed distance before the T1 apex (strongest curvature on the T1 raceway way)
    k = np.abs(smooth_closed(curvature(P), 1.0))
    t1 = [i for i, w in enumerate(sample_way) if w == RACEWAY_ROUTE[0][0]]
    apex = max(range(t1[0] - 5, t1[-1] + 6), key=lambda i: k[i % n])
    start = (apex - int(round(START_TO_T1_APEX / (closed_length(P) / n)))) % n
    P = np.roll(P, -start, 0)
    sample_way = sample_way[start:] + sample_way[:start]
    props = [ways[w] for w in sample_way]
    length = closed_length(P)
    track = {'pts': P.round(2).tolist(), 'names': [p.get('name') or p['highway'] for p in props],
             'lat0': LAT0, 'lon0': LON0, 'step': round(length / n, 4), 'length': round(length, 1)}
    return track, props, sample_way


def street_runs(names, step):
    """[(from m, to m, name)] for printing."""
    runs, s = [], 0
    for i in range(1, len(names) + 1):
        if i == len(names) or names[i] != names[s]:
            runs.append((s * step, i * step, names[s]))
            s = i
    return runs


if __name__ == '__main__':
    t, _, _ = finish(*trace())
    print(f"{t['length']} m, {len(t['pts'])} samples, bacinger cross-check (median, max): {guide_check(np.array(t['pts']))}")
    for a, b, name in street_runs(t['names'], t['step']):
        print(f'{a:7.0f} {b:7.0f}  {name}')
