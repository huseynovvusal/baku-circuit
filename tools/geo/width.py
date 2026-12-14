"""Step 4: track width at every sample, metres.

Known: 7.6 m in the castle section (official for T8/T9, reported for T8 to T12). Nothing else is published.
OSM has no `width` tags on the streets of the lap, only `lanes`. A street with 4 or more lanes is taken as WIDE
(4 lanes of 3.5 m: the start straight, the last kilometre of the seafront, the T5/T6 link, parts of Puşkin and
İstiqlaliyyət), everything else is DEFAULT, including the raceway connectors.
"""
import numpy as np

from geo import smooth_closed

DEFAULT = 12.0
WIDE = 14.0
WIDE_LANES = 4
CASTLE = 7.6
CASTLE_BEFORE_T8 = 16.0   # metres before the T8 apex where the full narrowing is reached (turn-in)
CASTLE_AFTER_T12 = 12.0   # metres after the T12 apex where the track starts to open up
CASTLE_RAMP = 40.0
CHANGE_SIGMA = 10.0       # metres, softens the steps between streets


def lanes_width(props):
    try:
        lanes = int(props.get('lanes', 0))
    except ValueError:
        lanes = 0
    return WIDE if lanes >= WIDE_LANES else DEFAULT


def smoothstep(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def profile(track, sample_props, quiet=False):
    """Adds `width` to the track dict. Needs cornerInfo (T8, T12). sample_props: OSM tags of the way under each sample."""
    n, step = len(track['pts']), track['step']
    base = smooth_closed(np.array([lanes_width(p) for p in sample_props]), CHANGE_SIGMA / step)
    at = {c['name']: c['at'] for c in track['cornerInfo']}
    a, b = at['T8'] - CASTLE_BEFORE_T8, at['T12'] + CASTLE_AFTER_T12
    d = np.arange(n) * step
    inside = np.minimum((d - a) / CASTLE_RAMP + 1, (b - d) / CASTLE_RAMP + 1)
    w = base + (CASTLE - base) * smoothstep(inside)
    track['width'] = [float(v) for v in w.round(2)]
    if quiet:
        return w
    zones, s = [], 0
    r = w.round(1)
    for i in range(1, n + 1):
        if i == n or r[i] != r[s]:
            if (i - s) * step >= 30:
                zones.append(f'{s * step:.0f}-{i * step:.0f} m: {r[s]:g}')
            s = i
    print(f'width: {w.min():.1f} to {w.max():.1f} m, castle {CASTLE} m from {a:.0f} to {b:.0f} m '
          f'(ramps {CASTLE_RAMP:.0f} m). Constant stretches: ' + '; '.join(zones))
    return w
