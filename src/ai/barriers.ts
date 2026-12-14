import type { Track } from '@/world/track';
import { BARRIER_SETBACK } from '@/world/TrackWalls';

/**
 * Where a barrier backs onto another stretch of the lap: the two walls stand close together, and a car
 * pressed against one is also within reach of the other. The AI keeps further off such a barrier.
 * Built once per track and shared by every driver.
 */
export interface BackToBack {
  /** per track sample: 1 where the left barrier backs onto another carriageway, else 0 */
  readonly left: Uint8Array;
  readonly right: Uint8Array;
}

/** Barriers closer than this to a wall of another stretch count as back to back, metres. */
const CLOSE = 3.5;
/** Stretches of the lap closer than this along it are the same road, metres. */
const SAME_ROAD = 80;
const CELL = 25;

/** Flags are spread this far along the lap both ways: a car sliding wide gets there from before, metres. */
const WIDEN = 40;

/** Spread every set flag `reach` samples both ways round the lap. */
function widen(flags: Uint8Array, reach: number): Uint8Array {
  const n = flags.length;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!flags[i]) continue;
    for (let k = -reach; k <= reach; k++) out[(i + k + n) % n] = 1;
  }
  return out;
}

const cache = new WeakMap<Track, BackToBack>();

export function backToBack(track: Track): BackToBack {
  const known = cache.get(track);
  if (known) return known;
  const n = track.points.length;
  const grid = new Map<number, number[]>();
  const key = (x: number, y: number): number =>
    (Math.floor(x / CELL) + 4096) * 8192 + (Math.floor(y / CELL) + 4096);
  track.points.forEach(([x, y], i) => {
    const k = key(x, y);
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  });
  const side = (dir: 1 | -1): Uint8Array => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const d = i * track.step;
      const [px, py] = track.pointBeside(d, dir * (track.widthAt(d) / 2 + BARRIER_SETBACK));
      search: for (let gx = -1; gx <= 1; gx++)
        for (let gy = -1; gy <= 1; gy++) {
          const list = grid.get(key(px + gx * CELL, py + gy * CELL));
          if (!list) continue;
          for (const j of list) {
            const along = Math.abs(i - j) * track.step;
            if (Math.min(along, track.length - along) < SAME_ROAD) continue;
            const q = track.points[j];
            if (!q) continue;
            const reach = track.widthAt(j * track.step) / 2 + BARRIER_SETBACK + CLOSE;
            if ((q[0] - px) ** 2 + (q[1] - py) ** 2 < reach * reach) {
              out[i] = 1;
              break search;
            }
          }
        }
    }
    return out;
  };
  const result = {
    left: widen(side(-1), Math.round(WIDEN / track.step)),
    right: widen(side(1), Math.round(WIDEN / track.step)),
  };
  cache.set(track, result);
  return result;
}
