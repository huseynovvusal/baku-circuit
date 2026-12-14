"""Step 2: find the corners of the lap and name them T1 to T20.

A corner is a stretch where the centre line keeps turning one way faster than KINK_RATE and turns at least
MIN_ANGLE in total. With these two numbers the Baku lap gives exactly the 20 official corners, including the
flat-out kinks (T13, T14 on İstiqlaliyyət, T17 to T20 on the seafront). The only bend left out is an 8 degree
left on Zərifə Əliyeva küçəsi between T4 and T5, which has no official number.

Castle section, from the geometry: T8 L, T9 R, T10 L (at the Qoşa Qala gates), T11 R, T12 L.
"""
import math

import numpy as np

from geo import curvature, smooth_closed

KINK_RATE = 0.06      # degrees per metre: slower turning than this is a straight (radius above about 950 m)
MIN_ANGLE = 10.0      # degrees
RUN_SIGMA = 12.0      # metres, smoothing of the curvature used to split the lap into runs
APEX_SIGMA = 4.0      # metres, smoothing of the curvature used for the apex and the minimum radius
EXPECTED = 20


def detect(track):
    """Adds `corners` ([apex index, 'L'|'R', degrees]) and `cornerInfo` to the track dict."""
    P = np.array(track['pts'])
    n, step = len(P), track['step']
    k = curvature(P)
    k_run = smooth_closed(k, RUN_SIGMA / step)
    k_apex = smooth_closed(k, APEX_SIGMA / step)
    turning = np.abs(k_run) > math.radians(KINK_RATE)
    first = int(np.argmin(turning))  # a sample on a straight, so that no run wraps around the scan
    found, j = [], 0
    while j < n:
        i = (first + j) % n
        if not turning[i]:
            j += 1
            continue
        sign, run = np.sign(k_run[i]), []
        while j < n and turning[(first + j) % n] and np.sign(k_run[(first + j) % n]) == sign:
            run.append((first + j) % n)
            j += 1
        angle = math.degrees(float(k[run].sum()) * step)
        if abs(angle) >= MIN_ANGLE:
            apex = max(run, key=lambda q: abs(k_apex[q]))
            found.append((apex, run[0], run[-1], angle, 1 / abs(k_apex[apex])))
    found.sort()
    info = []
    for number, (apex, a, b, angle, radius) in enumerate(found, 1):
        info.append({'name': f'T{number}', 'dir': 'R' if angle > 0 else 'L', 'angle': round(abs(angle)),
                     'index': int(apex), 'at': round(apex * step, 1), 'apex': [float(v) for v in P[apex].round(2)],
                     'from': round(a * step, 1), 'to': round(b * step, 1), 'radius': round(radius, 1),
                     'street': track['names'][apex]})
    track['corners'] = [[c['index'], c['dir'], c['angle']] for c in info]
    track['cornerInfo'] = info
    return info


def report(info):
    print(f'corners: {len(info)} (official {EXPECTED})')
    for c in info:
        print(f"  {c['name']:>3} {c['dir']} {c['angle']:3d} deg  apex {c['at']:6.0f} m (index {c['index']:4d})  "
              f"[{c['from']:6.0f} to {c['to']:6.0f}]  R {c['radius']:5.0f} m  "
              f"({c['apex'][0]:7.1f}, {c['apex'][1]:7.1f})  {c['street']}")
