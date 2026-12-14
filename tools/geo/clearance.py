"""Step 3: move the centre line sideways where the track would not fit around the OSM street centre line.

Two cases on the Baku lap:
- buildings. In the castle section and on Əziz Əliyev küçəsi the OSM way does not run in the middle of the free
  corridor between the fortress wall and the houses, so a track centred on it would stand in a wall.
- the lap passing itself. Between T6 and T7 the lap runs on one carriageway of Neftçilər prospekti and comes back
  on the other one between T19 and T20. OSM has the two carriageway centre lines 9.6 to 11.6 m apart, less than two
  12 m tracks with their barriers need.

Each sample moves along the track normal by the smallest amount that clears the obstacle. The shifts stay below
MAX_SHIFT and are smoothed along the lap, so corner shapes do not change.

Last, corners whose inside barrier would turn tighter than INSIDE_RADIUS are rounded just enough (T7, T8 and a few
samples elsewhere): a street centre line can turn on the spot, a 12 m wide track cannot.
"""
import numpy as np

from geo import closed_length, curvature, load_features, smooth_closed, xy

BARRIER = 0.6      # metres from the asphalt edge to the barrier (TrackWalls.BARRIER_SETBACK in the game)
MARGIN = 0.5       # free space behind a barrier
MEDIAN = 1.5       # free strip between the two barriers where the lap passes itself
SLAB = 3.0         # a building point is beside a sample if it is within this distance along the track
REACH = 30.0       # buildings further away than this never matter
LEG_MIN_LAP = 150.0  # samples closer than this along the lap are neighbours, not another leg
HOLD = 10.0        # metres, a shift away from a building is held this far before and after it
SIGMA = 6.0        # metres, smoothing of the shifts away from buildings
LEG_SIGMA = 20.0   # metres, smoothing of the shifts away from the other leg (long and gentle, the kinks keep their shape)
MAX_SHIFT = 3.0
INSIDE_RADIUS = 6.0  # metres, the tightest the inside barrier of a corner may turn


def frame(P):
    t = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    t /= np.hypot(*t.T)[:, None]
    return t, np.c_[-t[:, 1], t[:, 0]]  # tangent, normal to the right of travel


def building_points(P, spacing=1.5):
    lo, hi = P.min(0) - REACH, P.max(0) + REACH
    out = []
    for f in load_features():
        p, g = f['properties'], f['geometry']
        if 'building' not in p or g['type'] != 'Polygon':
            continue
        ring = np.array([xy(c) for c in g['coordinates'][0]])
        if (ring.max(0) < lo).any() or (ring.min(0) > hi).any():
            continue
        for a, b in zip(ring, ring[1:]):
            m = max(1, int(np.hypot(*(b - a)) / spacing))
            out += [a + (b - a) * k / m for k in range(m)]
    return np.array(out)


def side_room(P, obstacles):
    """Free distance to the nearest building left and right of every sample, measured square to the track."""
    t, nrm = frame(P)
    left = np.full(len(P), REACH)
    right = np.full(len(P), REACH)
    for q in obstacles:
        d = q - P
        near = np.where((np.abs(d) < REACH).all(1))[0]
        if not len(near):
            continue
        along = (d[near] * t[near]).sum(1)
        lat = (d[near] * nrm[near]).sum(1)
        ok = np.abs(along) <= SLAB
        i, lat = near[ok], lat[ok]
        r = lat > 0
        np.minimum.at(right, i[r], lat[r])
        np.minimum.at(left, i[~r], -lat[~r])
    return left, right


def other_leg(P, width, step):
    """Shift (positive = right) that opens the gap to another part of the lap running alongside."""
    n = len(P)
    _, nrm = frame(P)
    lap = np.arange(n) * step
    out = np.zeros(n)
    worst = None
    for i in range(n):
        apart = np.abs(lap - lap[i])
        far = np.minimum(apart, n * step - apart) > LEG_MIN_LAP
        d = np.hypot(*(P - P[i]).T)
        d[~far] = np.inf
        j = int(d.argmin())
        need = width[i] / 2 + width[j] / 2 + 2 * BARRIER + MEDIAN
        if d[j] < need:
            side = np.sign((P[j] - P[i]) @ nrm[i])
            out[i] = -side * (need - d[j]) / 2
            if worst is None or d[j] < worst[0]:
                worst = (float(d[j]), i * step, j * step, need)
    return out, worst


def clear(P, width, step):
    """One pass: every sample moves sideways by the least that clears buildings and the other leg.
    Returns (new points, samples that were too close to a building, room before, closest legs before)."""
    n = len(P)
    need = width / 2 + BARRIER + MARGIN
    left, right = side_room(P, building_points(P))
    lack_l, lack_r = np.maximum(0, need - left), np.maximum(0, need - right)
    centre = (right - left) / 2  # shift that puts the sample in the middle of the corridor
    shift = np.where(lack_l > 0, np.minimum(lack_l, np.maximum(centre, 0)), 0.0)
    shift = np.where(lack_r > 0, -np.minimum(lack_r, np.maximum(-centre, 0)), shift)
    shift = np.where((lack_l > 0) & (lack_r > 0), centre, shift)
    shift = np.clip(shift, -MAX_SHIFT, MAX_SHIFT)
    leg, worst = other_leg(P, width, step)

    # hold every shift a little before and after its obstacle, then smooth
    r = int(round(HOLD / step))
    stack = np.stack([np.roll(shift, k) for k in range(-r, r + 1)])
    held = stack[np.abs(stack).argmax(0), np.arange(n)]
    smooth = smooth_closed(held, SIGMA / step) + smooth_closed(leg, LEG_SIGMA / step)
    smooth = np.clip(smooth, -MAX_SHIFT, MAX_SHIFT)
    _, nrm = frame(P)
    return P + nrm * smooth[:, None], int(((lack_l > 0) | (lack_r > 0)).sum()), np.minimum(left, right), worst


def open_corners(P, width):
    """Round the centre line where the inside barrier would turn tighter than INSIDE_RADIUS (the OSM corner arcs
    are street centre lines, a track as wide as the street cannot follow the tightest of them).
    Returns (points, number of samples that were too tight)."""
    P = P.copy()
    limit = 1 / (width / 2 + BARRIER + INSIDE_RADIUS)
    first = None
    for _ in range(400):
        tight = np.abs(curvature(P)) > limit
        if first is None:
            first = int(tight.sum())
        if not tight.any():
            break
        near = np.convolve(np.r_[tight[-2:], tight, tight[:2]], np.ones(5), 'valid') > 0
        band = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4
        P[near] = band[near]
    return P, first


def fit(track):
    """Returns the shifted centre line (same samples as track['pts'])."""
    P = np.array(track['pts'])
    step = track['step']
    width = np.array(track['width'])
    Q, tight, room, worst = clear(P, width, step)
    Q, rounded = open_corners(Q, width)

    left2, right2 = side_room(Q, building_points(Q))
    still = np.minimum(left2, right2) - width / 2
    _, worst2 = other_leg(Q, width, step)
    moved = np.hypot(*(Q - P).T)
    print(f'clearance: {rounded} samples turned tighter than a {INSIDE_RADIUS:g} m inside barrier allows and were rounded')
    big = int(moved.argmax())
    print(f'clearance: {tight} samples too close to a building (least room {room.min():.1f} m at '
          f'{int(room.argmin()) * step:.0f} m), '
          + (f'legs {worst[0]:.1f} m apart at {worst[1]:.0f}/{worst[2]:.0f} m (need {worst[3]:.1f}); ' if worst else '')
          + f'largest move {moved[big]:.1f} m at {big * step:.0f} m, {int((moved > 0.2).sum() * step)} m of the lap '
          f'moved, length {closed_length(P):.1f} -> {closed_length(Q):.1f} m')
    print(f'  after: asphalt edge to nearest building at least {still.min():.1f} m (at {int(still.argmin()) * step:.0f} m)'
          + (f', legs at least {worst2[0]:.1f} m apart (need {worst2[3]:.1f})' if worst2 else ', legs clear'))
    return Q
