"""Step 5: the pit lane as its own polyline beside the main straight.

OSM way 1513267145 ("Pit Lane") gives where the lane leaves the lap, where the pit wall starts and ends (the two
places where the way swings away from the street) and where it rejoins after T1. Between the two swings the way is
drawn only 6 m from the centre line of Neftçilər prospekti, which is on the racing surface. The pit building
(OSM way 822375068) stands 19 m from that centre line, so the lane is moved out to OFFSET there: 7 m of track,
the pit wall, then a lane about 10 m wide in front of the garages.
"""
import numpy as np

from geo import PIT_LANE_NAME, STEP, cumulative, load_features, project, resample_open, smooth_open, xy

OFFSET = 13.0      # metres left of the centre line between the pit wall ends
WALL_MIN = 8.0     # the OSM way is behind the pit wall where it is further out than this
BLEND = 30.0       # metres over which the lane moves out to OFFSET and back
SIGMA = 6.0      # metres, rounds the swings of the OSM way so the lane is drivable


def build(track):
    """Adds `pit` (polyline, racing direction) and `pitLane` (lap distances) to the track dict."""
    P = np.array(track['pts'])
    n, step = len(P), track['step']
    L = n * step
    way = next(f for f in load_features() if f['properties'].get('name') == PIT_LANE_NAME)
    osm = resample_open(np.array([xy(c) for c in way['geometry']['coordinates']]), 2.0)
    proj = [project(q, P) for q in osm]
    entry, exit_ = proj[0][0], proj[-1][0]
    # lap distance measured from the entry, so that it grows along the lane across the start line
    along = np.array([(d - entry) % L for d, _, _ in proj])
    off = np.array([o for _, o, _ in proj])
    if np.median(off) > 0:
        raise SystemExit('the pit lane is expected on the left of the track')
    behind = np.where(np.abs(off) > WALL_MIN)[0]
    wall_from, wall_to = along[behind[0]], along[behind[-1]]
    # weight 1 between the wall ends, fading over BLEND outside them
    w = np.clip(np.minimum((along - wall_from) / BLEND + 1, (wall_to - along) / BLEND + 1), 0, 1)
    w = w * w * (3 - 2 * w)
    target = np.minimum(off, -OFFSET)
    new_off = off + (target - off) * w
    # move every OSM point sideways along the track normal at its own projection
    pts = []
    for q, (d, o, i), no in zip(osm, proj, new_off):
        a, b = P[i], P[(i + 1) % n]
        t = (b - a) / np.hypot(*(b - a))
        normal = np.array([-t[1], t[0]])  # right of travel
        pts.append(q + normal * (no - o))
    lane = smooth_open(np.array(pts), SIGMA / 2.0)
    lane = resample_open(lane, STEP)
    length = cumulative(lane, closed=False)[-1]
    check = [abs(project(q, P)[1]) for q in lane]
    track['pit'] = lane.round(2).tolist()
    track['pitLane'] = {'entry': round(entry, 1), 'exit': round(exit_, 1),
                        'wallFrom': round((entry + wall_from) % L, 1), 'wallTo': round((entry + wall_to) % L, 1),
                        'length': round(float(length), 1), 'offset': OFFSET}
    print(f"pit lane: leaves the lap at {entry:.0f} m ({L - entry:.0f} m before the line), behind the wall from "
          f"{track['pitLane']['wallFrom']:.0f} m to {track['pitLane']['wallTo']:.0f} m, rejoins at {exit_:.0f} m, "
          f'{length:.0f} m long, {len(lane)} points, furthest {max(check):.1f} m from the centre line')
    return lane
