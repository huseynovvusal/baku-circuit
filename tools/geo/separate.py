"""Push apart parts of the lap that snapped onto the same street (e.g. both Neftchilar carriageways).
Only points that are too close to a far-away part of the lap move. Then the lap is resampled at 4 m."""
import json
import numpy as np

PATH = 'assets/tracks/baku/track.json'
MIN_GAP = 24.0  # metres between the two carriageway centre lines
t = json.load(open(PATH))
P = np.array(t['pts'])
n = len(P)
s = np.arange(n) * 4.0
L = s[-1] + 4
for it in range(200):
    moved = np.zeros(n, bool)
    for i in range(n):
        d = np.hypot(*(P - P[i]).T)
        lap = np.minimum(abs(s - s[i]), L - abs(s - s[i]))
        m = (d < MIN_GAP) & (lap > 150)
        if m.any():
            j = np.where(m)[0][d[m].argmin()]
            v = P[i] - P[j]
            ln = np.hypot(*v) or 1
            push = (MIN_GAP - ln) / 2 * 0.5
            P[i] += v / ln * push
            P[j] -= v / ln * push
            moved[i] = moved[j] = True
    if not moved.any():
        break
    # smooth only around moved points so the rest of the lap keeps its shape
    near = np.convolve(moved, np.ones(9), 'same') > 0
    sm = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4
    P[near] = sm[near]
seg = np.hypot(*np.diff(np.vstack([P, P[:1]]), axis=0).T)
cum = np.concatenate([[0], np.cumsum(seg)])
PP = np.vstack([P, P[:1]])
u = np.arange(0, cum[-1], 4.0)
R = np.c_[np.interp(u, cum, PP[:, 0]), np.interp(u, cum, PP[:, 1])]
idx = np.minimum(np.searchsorted(cum, u, side='right') - 1, n - 1)
t['names'] = [t['names'][i] for i in idx]
t['pts'] = R.round(2).tolist()
json.dump(t, open(PATH, 'w'))
print('iterations', it, 'length m', round(cum[-1]))
