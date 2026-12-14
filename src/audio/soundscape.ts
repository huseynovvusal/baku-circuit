import { clamp, lerp } from '@/core/math';
import type { CornerInfo, Pt, WorldFile } from '@/world/types';
import type { LapSpan } from './surfaces';

/** How much of each kind of place is around a point of the lap, each 0..1. */
export interface ZoneWeights {
  /** the Caspian shore: surf, sea wind, gulls */
  sea: number;
  /** gardens and tree-lined boulevards: leaves, songbirds */
  park: number;
  /** narrow streets between stone walls: echo, pigeons */
  stone: number;
  /** grandstands: crowd, cheers, horns, the announcer */
  crowd: number;
  /** the city all around: traffic hum, distant car horns */
  city: number;
}

export function newZones(): ZoneWeights {
  return { sea: 0, park: 0, stone: 0, crowd: 0, city: 0 };
}

/** The parts of the map the soundscape reads. */
export type SoundscapeWorld = Pick<
  WorldFile,
  'sea' | 'coastline' | 'parks' | 'trees' | 'buildings'
>;

/** What the map needs: something that knows where a lap distance is. */
export interface LapPath {
  readonly length: number;
  pointAt(d: number): Pt;
}

export interface SoundscapeOptions {
  /** where the spectators are (TrackDressing.zones) */
  readonly stands?: readonly LapSpan[];
  /** the walled Old City section; without it only building density makes echo */
  readonly stone?: readonly LapSpan[];
  /** metres between samples of the map */
  readonly step?: number;
}

/** The castle section of Baku: Old City walls from T8 to T12, with a little run-in either side. */
export function castleSpan(corners: readonly CornerInfo[]): LapSpan[] {
  const t8 = corners.find((c) => c.name === 'T8');
  const t12 = corners.find((c) => c.name === 'T12');
  return t8 && t12 ? [{ from: t8.from - 40, to: t12.to + 40 }] : [];
}

/** Distance from p to segment ab. */
function segDist(px: number, py: number, a: Pt, b: Pt): number {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const len2 = ex * ex + ey * ey;
  const t = len2 > 0 ? clamp(((px - a[0]) * ex + (py - a[1]) * ey) / len2, 0, 1) : 0;
  return Math.hypot(px - a[0] - ex * t, py - a[1] - ey * t);
}

function nearestEdge(px: number, py: number, lines: readonly (readonly Pt[])[]): number {
  let best = Infinity;
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      if (a && b) best = Math.min(best, segDist(px, py, a, b));
    }
  return best;
}

/** Metres from lap distance d to a span (0 inside it), on a closed lap of length L. */
function spanGap(d: number, s: LapSpan, L: number): number {
  // a span across the start line may be given as from > to
  const to = s.to < s.from ? s.to + L : s.to;
  let best = Infinity;
  for (const x of [d, d - L, d + L])
    best = Math.min(best, x < s.from ? s.from - x : x > to ? x - to : 0);
  return best;
}

/**
 * What a place along the lap sounds like, worked out once from the map and looked up per frame by lap
 * distance. Pure data: the same world gives the same map.
 */
export class SoundscapeMap {
  constructor(
    private readonly samples: readonly ZoneWeights[],
    private readonly step: number,
    private readonly length: number,
  ) {}

  static build(
    path: LapPath,
    world: SoundscapeWorld,
    options: SoundscapeOptions = {},
  ): SoundscapeMap {
    const steps = SoundscapeMap.building(path, world, options);
    for (;;) {
      const r = steps.next();
      if (r.done) return r.value;
    }
  }

  /**
   * The same build cut into small pieces: each `next()` works out one sample, so a caller can spread the
   * work over idle time (about 0.2 ms a sample on the Baku map) and never stall a frame.
   */
  static *building(
    path: LapPath,
    world: SoundscapeWorld,
    options: SoundscapeOptions = {},
  ): Generator<void, SoundscapeMap> {
    const step = options.step ?? 10;
    const L = path.length;
    const shore = [...world.coastline, ...world.sea];
    const houses = world.buildings.map((b) => {
      let x = 0;
      let y = 0;
      for (const p of b.poly) {
        x += p[0];
        y += p[1];
      }
      const n = Math.max(1, b.poly.length);
      return [x / n, y / n] as const;
    });
    const samples: ZoneWeights[] = [];
    for (let d = 0; d < L; d += step) {
      yield;
      const [x, y] = path.pointAt(d);
      const near = (r: number): number =>
        houses.reduce((n, h) => n + (Math.hypot(h[0] - x, h[1] - y) < r ? 1 : 0), 0);
      const trees = world.trees.reduce(
        (n, t) => n + (Math.hypot(t.p[0] - x, t.p[1] - y) < 50 ? 1 : 0),
        0,
      );
      const sea = clamp(1 - (nearestEdge(x, y, shore) - 120) / 380, 0, 1);
      const park = Math.max(
        clamp(1 - nearestEdge(x, y, world.parks) / 50, 0, 1),
        clamp((trees - 2) / 16, 0, 1),
      );
      const walls = (options.stone ?? []).reduce(
        (w, s) => Math.max(w, clamp(1 - spanGap(d, s, L) / 40, 0, 1)),
        0,
      );
      const stone = Math.max(walls, 0.6 * clamp((near(40) - 3) / 8, 0, 1));
      const crowd = (options.stands ?? []).reduce(
        (w, s) => Math.max(w, clamp(1 - spanGap(d, s, L) / 120, 0, 1)),
        0,
      );
      const city = clamp(0.35 + near(120) / 40, 0, 1) * (1 - 0.6 * sea);
      samples.push({ sea, park, stone, crowd, city });
    }
    return new SoundscapeMap(samples, step, L);
  }

  /** Zone weights at lap distance d, interpolated between samples. */
  at(d: number, out: ZoneWeights): ZoneWeights {
    const n = this.samples.length;
    if (n === 0) return out;
    const u = (((d % this.length) + this.length) % this.length) / this.step;
    const i = Math.floor(u);
    const t = u - i;
    const a = this.samples[i % n];
    const b = this.samples[(i + 1) % n];
    if (!a || !b) return out;
    out.sea = lerp(a.sea, b.sea, t);
    out.park = lerp(a.park, b.park, t);
    out.stone = lerp(a.stone, b.stone, t);
    out.crowd = lerp(a.crowd, b.crowd, t);
    out.city = lerp(a.city, b.city, t);
    return out;
  }

  get size(): number {
    return this.samples.length;
  }
}
