import { clamp } from '@/core/math';
import type { Car } from '@/sim/Car';
import type { WallHitEvent } from '@/sim/types';
import { cornerSpans } from '@/world/ground/corners';
import { DEFAULT_RUNOFF_CORNERS, kerbIntervals } from '@/world/ground/trackPaint';
import type { Track } from '@/world/track';
import { BARRIER_SETBACK } from '@/world/TrackWalls';

/** A stretch of lap, metres. */
export interface LapSpan {
  readonly from: number;
  readonly to: number;
}

/** How far inside the road edge a kerb starts, metres (the painted kerb's KERB_IN). */
const KERB_IN = 0.6;
/** Half the car's track width out to the outside of a tyre, and a tyre's width, metres. */
const WHEEL_OUT = 1.0;
const TYRE = 0.4;

/**
 * Where the kerbs are, from the same corner data the ground painter uses. Pure: answers how much of the car
 * rides on a kerb for a lap distance and offset.
 */
export class KerbMap {
  constructor(
    /** [left, right] kerb spans */
    private readonly sides: readonly [readonly LapSpan[], readonly LapSpan[]],
    private readonly lapLength: number,
    private readonly widthAt: (d: number) => number,
  ) {}

  static forTrack(track: Track): KerbMap {
    const spans = cornerSpans(track);
    const runoffs = spans.filter((c) => c.angle >= 40 && DEFAULT_RUNOFF_CORNERS.includes(c.number));
    return new KerbMap(kerbIntervals(spans, runoffs), track.length, (d) => track.widthAt(d));
  }

  /**
   * 0..1: how far the outside tyres on either side reach onto a kerb.
   * @param offset metres right of the centre line (Car.trackOffset)
   */
  amount(lapDistance: number, offset: number): number {
    const half = this.widthAt(lapDistance) / 2;
    let best = 0;
    this.sides.forEach((spans, i) => {
      const k = i === 0 ? -1 : 1;
      if (!spans.some((s) => this.inside(lapDistance, s))) return;
      const reach = k * offset + WHEEL_OUT;
      const on = clamp((reach - (half - KERB_IN)) / TYRE, 0, 1);
      // past the kerb's outer edge the car is on the barrier, not the kerb
      const off = reach - TYRE > half + BARRIER_SETBACK ? 0 : 1;
      best = Math.max(best, on * off);
    });
    return best;
  }

  private inside(d: number, s: LapSpan): boolean {
    const L = this.lapLength;
    const to = s.to < s.from ? s.to + L : s.to;
    return [d, d - L, d + L].some((x) => x >= s.from && x <= to);
  }
}

/** Closer than this to the remembered barrier line, metres, and the bodywork grinds (as in WallEffects). */
const TOUCHING = 0.15;
const WALL_LOST = 0.7;
const WALL_REACH = 45;
const SCRAPE_MIN_SPEED = 4;
const BODY_CIRCLES = [-1, 0, 1] as const;

/**
 * The simulation reports a wall hit only above a small closing speed and at most every 0.12 s, so a car
 * leaning on a barrier is silent in the events. Like the spark effects, this remembers the barrier that was
 * hit and watches the gap itself. Pure.
 */
export class ScrapeWatch {
  private known = false;
  private wx = 0;
  private wy = 0;
  private nx = 0;
  private ny = 0;

  hit(e: WallHitEvent): void {
    this.known = true;
    this.wx = e.x;
    this.wy = e.y;
    this.nx = e.nx;
    this.ny = e.ny;
  }

  /** 0..1, how hard the car grinds along the barrier now. */
  update(car: Car): number {
    if (!this.known) return 0;
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    const r = car.spec.width / 2 - 0.05;
    const reach = car.spec.length / 2 - r;
    let gap = Infinity;
    let touching = 0;
    let tx = car.x;
    let ty = car.y;
    for (const share of BODY_CIRCLES) {
      const px = car.x + ca * reach * share;
      const py = car.y + sa * reach * share;
      const d = (px - this.wx) * this.nx + (py - this.wy) * this.ny - r;
      if (d < TOUCHING) touching++;
      if (d < gap) {
        gap = d;
        tx = px;
        ty = py;
      }
    }
    if (gap > WALL_LOST || Math.hypot(tx - this.wx, ty - this.wy) > WALL_REACH) this.known = false;
    const speed = car.speed;
    if (gap >= TOUCHING || speed < SCRAPE_MIN_SPEED) return 0;
    return clamp(speed / 40, 0.15, 1) * (touching > 1 ? 1 : 0.7);
  }
}
