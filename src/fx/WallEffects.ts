import type { Rgb } from '@/core/color';
import { clamp } from '@/core/math';
import { M_PER_VOX } from '@/core/units';
import type { Car } from '@/sim/Car';
import type { WallHitEvent } from '@/sim/types';
import type { CarFxState } from './CarFxState';
import type { StampFn } from './MarkTrail';
import { CARBON, SCORCH_MARK, SCRAPE_MARK } from './palette';
import type { ParticleEmitter } from './ParticleEmitter';
import { carry, owed } from './rate';

/** Closing speed (m/s) at which a hit gives everything it has. About 85 km/h straight into the wall. */
const FULL_IMPACT = 24;
/** Closing speed for a full camera shake. */
const FULL_SHAKE = 20;
const CHIPS_FROM = 3.5;
const PUFF_FROM = 6;
const SCORCH_FROM = 8;
const BIG_PIECES_FROM = 13;
/** Marks are put this far onto the track from the barrier line, where they can be seen. Metres. */
const MARK_INSET = 0.45;
/**
 * The simulation reports a hit only above a small closing speed and at most every 0.12 s, so a car that leans
 * on a barrier goes quiet. The effects therefore remember the wall that was hit and watch the gap themselves:
 * the car body is three circles along its length (as in the WallCollider), and it grinds while one of them
 * is this close to the wall line, metres.
 */
const TOUCHING = 0.15;
/** Further from the remembered wall line than this, or further along it, and the wall is forgotten. */
const WALL_LOST = 0.7;
const WALL_REACH = 45;
/** Slower than this nothing grinds, m/s. */
const SCRAPE_MIN_SPEED = 4;
/** Where the circles of the body sit, as shares of the distance from the centre to the outer circle. */
const BODY_CIRCLES = [-1, 0, 1] as const;

/**
 * What a barrier does to a car: a burst of sparks and carbon on impact, a mark on the road, a jolt for the
 * camera, and a shower of sparks for as long as the car grinds along the wall.
 */
export class WallEffects {
  constructor(
    private readonly emit: ParticleEmitter,
    private readonly stamp: StampFn,
  ) {}

  hit(e: WallHitEvent, car: Car, st: CarFxState): void {
    const k = clamp(e.impact / FULL_IMPACT, 0, 1);
    st.shake = Math.min(1, st.shake + e.impact / FULL_SHAKE);
    // along the wall, in the direction the car is going
    let tx = -e.ny;
    let ty = e.nx;
    if (car.vx * tx + car.vy * ty < 0) {
      tx = -tx;
      ty = -ty;
    }
    // just on the track side of the barrier
    const cx = e.x + e.nx * 0.2;
    const cy = e.y + e.ny * 0.2;

    const sparks = Math.round(4 + 22 * k + 8 * clamp(e.slide / 60, 0, 1));
    for (let i = 0; i < sparks; i++) {
      const along = e.slide * this.emit.range(0.2, 0.85) + this.emit.range(-2, 3);
      const out = this.emit.range(0.4, 4) + e.impact * this.emit.range(0, 0.3);
      this.emit.spark(
        cx,
        cy,
        this.emit.range(0.15, 0.7),
        tx * along + e.nx * out,
        ty * along + e.ny * out,
        this.emit.range(1, 4 + 3 * k),
      );
    }
    if (e.impact > CHIPS_FROM) this.chips(e, st, k, cx, cy, tx, ty);
    if (e.impact > PUFF_FROM) {
      const puffs = Math.round(2 + 5 * k);
      for (let i = 0; i < puffs; i++)
        this.emit.crashSmoke(
          cx + e.nx * 0.3,
          cy + e.ny * 0.3,
          tx * e.slide * 0.12 + e.nx,
          ty * e.slide * 0.12 + e.ny,
          k,
        );
    }
    this.marks(e, k, tx, ty);
    st.wallKnown = true;
    st.wallX = e.x;
    st.wallY = e.y;
    st.wallNx = e.nx;
    st.wallNy = e.ny;
  }

  /** Call once per update for every car: sparks, chips and a mark for as long as the car grinds along a wall. */
  scrape(car: Car, st: CarFxState, dt: number): void {
    if (!st.wallKnown) return;
    const speed = car.speed;
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    const r = car.spec.width / 2 - 0.05;
    const reach = car.spec.length / 2 - r;
    // gap between each body circle and the wall line; the closest one is where the grinding happens
    let gap = Infinity;
    let touchX = 0;
    let touchY = 0;
    let touching = 0;
    for (const share of BODY_CIRCLES) {
      const px = car.x + ca * reach * share;
      const py = car.y + sa * reach * share;
      const d = (px - st.wallX) * st.wallNx + (py - st.wallY) * st.wallNy - r;
      if (d < TOUCHING) touching++;
      if (d < gap) {
        gap = d;
        touchX = px - st.wallNx * (r + d);
        touchY = py - st.wallNy * (r + d);
      }
    }
    const along = Math.hypot(touchX - st.wallX, touchY - st.wallY);
    if (gap > WALL_LOST || along > WALL_REACH) st.wallKnown = false;
    if (gap >= TOUCHING || speed < SCRAPE_MIN_SPEED) {
      st.scrapeSparksDue = st.scrapeChipsDue = 0;
      st.scrapePen.lift();
      return;
    }
    // a car lying flat against the wall grinds along its whole flank
    const flat = touching > 1;
    const rate = (flat ? 210 : 150) * clamp(speed / 40, 0.12, 1);
    const n = owed(st.scrapeSparksDue, rate, dt);
    st.scrapeSparksDue = carry(st.scrapeSparksDue, rate, dt);
    for (let k = 0; k < n; k++) {
      const shift = flat ? this.emit.range(-reach - 0.6, reach + 0.6) : this.emit.range(-0.5, 0.5);
      const f = this.emit.range(0, 1);
      const keep = this.emit.range(0.2, 0.85);
      const out = this.emit.range(0.3, 4);
      this.emit.spark(
        touchX + ca * shift - st.moveX * f + st.wallNx * 0.1,
        touchY + sa * shift - st.moveY * f + st.wallNy * 0.1,
        this.emit.range(0.1, 0.6),
        car.vx * keep + st.wallNx * out,
        car.vy * keep + st.wallNy * out,
        this.emit.range(0.5, 3.5),
      );
    }

    const chipRate = 7 * clamp(speed / 40, 0.2, 1);
    const chips = owed(st.scrapeChipsDue, chipRate, dt);
    st.scrapeChipsDue = carry(st.scrapeChipsDue, chipRate, dt);
    for (let k = 0; k < chips; k++) {
      const keep = this.emit.range(0.2, 0.6);
      const out = this.emit.range(0.5, 3);
      this.emit.chip(
        touchX + st.wallNx * 0.2,
        touchY + st.wallNy * 0.2,
        this.emit.range(0.2, 0.5),
        car.vx * keep + st.wallNx * out,
        car.vy * keep + st.wallNy * out,
        this.emit.range(1.5, 4),
        this.paint(st),
        1,
      );
    }
    st.scrapePen.moveTo(
      touchX + st.wallNx * MARK_INSET,
      touchY + st.wallNy * MARK_INSET,
      2,
      SCRAPE_MARK,
      this.stamp,
    );
  }

  private chips(
    e: WallHitEvent,
    st: CarFxState,
    k: number,
    cx: number,
    cy: number,
    tx: number,
    ty: number,
  ): void {
    const small = Math.round(2 + 18 * k);
    for (let i = 0; i < small; i++)
      this.throwPiece(
        e,
        cx,
        cy,
        tx,
        ty,
        k,
        this.paint(st),
        this.emit.chance(0.2 + 0.3 * k) ? 2 : 1,
      );
    if (e.impact <= BIG_PIECES_FROM) return;
    // wing endplates, a bit of floor, a wheel rim
    const big = 2 + Math.round(3 * clamp((e.impact - BIG_PIECES_FROM) / 15, 0, 1));
    for (let i = 0; i < big; i++) {
      const colour = i === 0 ? st.accent : i === 1 ? st.body : this.paint(st);
      this.throwPiece(e, cx, cy, tx, ty, k * 0.6, colour, this.emit.chance(0.4) ? 4 : 3);
    }
  }

  private throwPiece(
    e: WallHitEvent,
    cx: number,
    cy: number,
    tx: number,
    ty: number,
    k: number,
    colour: Rgb,
    sizePx: number,
  ): void {
    const along = e.slide * this.emit.range(0.15, 0.6) + this.emit.range(-2.5, 2.5);
    const out = 1 + e.impact * this.emit.range(0.08, 0.42);
    this.emit.chip(
      cx,
      cy,
      this.emit.range(0.2, 0.8),
      tx * along + e.nx * out,
      ty * along + e.ny * out,
      this.emit.range(2, 5 + 3 * k),
      colour,
      sizePx,
    );
  }

  /** Body colour mostly, some accent, the rest bare carbon. */
  private paint(st: CarFxState): Rgb {
    const r = this.emit.range(0, 1);
    return r < 0.45 ? st.body : r < 0.65 ? st.accent : this.emit.pick(CARBON, 0x26262e);
  }

  /** A streak back along the wall where the car came from, and a scorched patch after a hard hit. */
  private marks(e: WallHitEvent, k: number, tx: number, ty: number): void {
    const length = clamp(0.4 + e.slide * 0.04 + e.impact * 0.06, 0.5, 4);
    for (let d = 0; d <= length; d += M_PER_VOX)
      this.stamp(
        e.x - tx * d + e.nx * MARK_INSET,
        e.y - ty * d + e.ny * MARK_INSET,
        2,
        SCRAPE_MARK,
      );
    if (e.impact <= SCORCH_FROM) return;
    const blots = Math.round(5 + 12 * k);
    const reach = 0.3 + 0.9 * k;
    for (let i = 0; i < blots; i++)
      this.stamp(
        e.x + e.nx * (MARK_INSET + reach) + this.emit.range(-reach, reach),
        e.y + e.ny * (MARK_INSET + reach) + this.emit.range(-reach, reach),
        this.emit.chance(0.4) ? 3 : 2,
        SCORCH_MARK,
      );
  }
}
