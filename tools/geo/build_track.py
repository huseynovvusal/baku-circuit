"""Build assets/tracks/baku/track.json from the OSM extract and the SRTM window.

Usage (repo root): python3 tools/geo/build_track.py [out.json]

Steps: centreline.py (route along OSM streets, start line), clearance.py (room for the track), corners.py
(T1 to T20), elevation.py, width.py, pitlane.py. Each module explains its own rules. Output fields:

  pts       [[x, y]]  centre line, one sample every `step` metres, sample 0 = start line, anticlockwise
  names     street name under every sample
  corners   [[apex sample, 'L'|'R', degrees]]
  cornerInfo  per corner: name, dir, angle, index, at (m), apex [x, y], from/to (m), radius (m), street
  elev      metres above sea level per sample
  width     metres per sample
  pit       pit lane polyline; pitLane: lap distances of entry, exit and the pit wall ends
"""
import sys

import numpy as np

import centreline
import clearance
import corners
import elevation
import pitlane
import width
from geo import TRACK_JSON, save_track

OFFICIAL_LENGTH = 6003.0


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else TRACK_JSON
    P, sample_way, ways = centreline.trace()
    # first pass: corners and widths on the raw line, only to know how much room the track needs
    track, props, sample_way = centreline.finish(P, sample_way, ways)
    corners.detect(track)
    width.profile(track, props, quiet=True)
    # second pass on the line that clears buildings and the other carriageway
    track, props, _ = centreline.finish(clearance.fit(track), sample_way, ways)
    n, length = len(track['pts']), track['length']
    med, worst = centreline.guide_check(np.array(track['pts']))
    print(f"lap: {length:.1f} m, {n} samples, step {track['step']:.4f} m; bacinger cross-check: median {med:.1f} m, "
          f'max {worst:.1f} m from the lap')
    for a, b, name in centreline.street_runs(track['names'], track['step']):
        print(f'  {a:6.0f} to {b:6.0f} m  {name}')
    info = corners.detect(track)
    corners.report(info)
    if len(info) != corners.EXPECTED:
        sys.exit(f'expected {corners.EXPECTED} corners')
    elevation.profile(track)
    width.profile(track, props)
    pitlane.build(track)

    at = {c['name']: c['at'] for c in info}
    length = track['length']
    print(f"checks: length {length:.1f} m ({length - OFFICIAL_LENGTH:+.1f} m, "
          f"{(length / OFFICIAL_LENGTH - 1) * 100:+.2f} % against the official {OFFICIAL_LENGTH:.0f} m); "
          f"start line to T1 apex {at['T1']:.0f} m; T16 apex to the line {length - at['T16']:.0f} m, to T1 "
          f"{length - at['T16'] + at['T1']:.0f} m; tightest radius "
          f"{min(c['radius'] for c in info):.1f} m; left minus right turning "
          f"{sum(c['angle'] * (1 if c['dir'] == 'L' else -1) for c in info)} degrees over the corners")
    track['sources'] = ['© OpenStreetMap contributors (ODbL)', 'NASA SRTM 1 arc-second (public domain)']
    order = ['lat0', 'lon0', 'step', 'length', 'sources', 'corners', 'cornerInfo', 'pitLane', 'pit', 'pts', 'names',
             'elev', 'width']
    save_track({k: track[k] for k in order}, out)
    print(f'wrote {out}: {len(track["pts"])} samples')


if __name__ == '__main__':
    main()
