import type { Rgb } from '@/core/color';
import { clamp } from '@/core/math';
import { M_PER_PX } from '@/core/units';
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
/** A hit with at least this much speed along the wall (m/s) starts a scrape. */
const SCRAPE_FROM = 6;
/**
 * The simulation reports a hit at most every 0.12 s and only above a small impact, so a car leaning on a
 * barrier shows up as a string of hits. Each one keeps the grinding going for this long.
 */
const SCRAPE_HOLD = 0.24;
/** Half the body width and the reach of the nose, metres from the car centre. */
const FLANK = 1.0;
const NOSE = 2.7;
/** Where the wheels meet a barrier the car runs along. */
const FRONT_WHEEL = 1.56;
const REAR_WHEEL = -2.06;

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
    this.marks(e, k, cx, cy, tx, ty);
    if (e.slide > SCRAPE_FROM) this.startScrape(e, car, st);
  }

  /** Call once per update for every car: keeps the sparks coming while the car is on the wall. */
  scrape(car: Car, st: CarFxState, dt: number): void {
    const speed = car.speed;
    if (st.scrapeLeft <= 0 || speed < 5) {
      st.scrapeLeft = 0;
      st.scrapeSparksDue = st.scrapeChipsDue = 0;
      st.scrapePen.lift();
      return;
    }
    st.scrapeLeft -= dt;
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    const nose = st.scrapeSide === 0;
    const side = st.scrapeSide * FLANK;

    const rate = 150 * clamp(speed / 45, 0.25, 1);
    const n = owed(st.scrapeSparksDue, rate, dt);
    st.scrapeSparksDue = carry(st.scrapeSparksDue, rate, dt);
    for (let k = 0; k < n; k++) {
      // rims and wing endplates do the grinding: sparks start at either wheel
      const along = nose
        ? NOSE
        : (this.emit.chance(0.5) ? FRONT_WHEEL : REAR_WHEEL) + this.emit.range(-0.35, 0.35);
      const across = nose ? this.emit.range(-0.6, 0.6) : side;
      const f = this.emit.range(0, 1);
      const keep = this.emit.range(0.25, 0.85);
      const out = this.emit.range(0.3, 3.5);
      this.emit.spark(
        car.x + ca * along - sa * across - st.moveX * f,
        car.y + sa * along + ca * across - st.moveY * f,
        this.emit.range(0.1, 0.6),
        car.vx * keep + st.scrapeNx * out,
        car.vy * keep + st.scrapeNy * out,
        this.emit.range(0.5, 3.5),
      );
    }

    const chipRate = 5;
    const chips = owed(st.scrapeChipsDue, chipRate, dt);
    st.scrapeChipsDue = carry(st.scrapeChipsDue, chipRate, dt);
    for (let k = 0; k < chips; k++) {
      const keep = this.emit.range(0.2, 0.6);
      const out = this.emit.range(0.5, 3);
      this.emit.chip(
        car.x + ca * FRONT_WHEEL - sa * side,
        car.y + sa * FRONT_WHEEL + ca * side,
        this.emit.range(0.2, 0.5),
        car.vx * keep + st.scrapeNx * out,
        car.vy * keep + st.scrapeNy * out,
        this.emit.range(1.5, 4),
        this.paint(st),
        1,
      );
    }

    const penAlong = nose ? NOSE : REAR_WHEEL;
    st.scrapePen.moveTo(
      car.x + ca * penAlong - sa * side,
      car.y + sa * penAlong + ca * side,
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
      this.throwPiece(e, cx, cy, tx, ty, k, this.paint(st), this.emit.chance(0.2 + 0.3 * k) ? 2 : 1);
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
  private marks(e: WallHitEvent, k: number, cx: number, cy: number, tx: number, ty: number): void {
    const length = clamp(0.4 + e.slide * 0.04 + e.impact * 0.06, 0.5, 4);
    for (let d = 0; d <= length; d += M_PER_PX)
      this.stamp(cx - tx * d + e.nx * 0.15, cy - ty * d + e.ny * 0.15, 2, SCRAPE_MARK);
    if (e.impact <= SCORCH_FROM) return;
    const blots = Math.round(5 + 12 * k);
    const reach = 0.3 + 0.9 * k;
    for (let i = 0; i < blots; i++)
      this.stamp(
        cx + e.nx * 0.5 + this.emit.range(-reach, reach),
        cy + e.ny * 0.5 + this.emit.range(-reach, reach),
        this.emit.chance(0.4) ? 3 : 2,
        SCORCH_MARK,
      );
  }

  private startScrape(e: WallHitEvent, car: Car, st: CarFxState): void {
    // the barrier lies opposite its normal: is that ahead of the car or beside it?
    const ahead = -(e.nx * Math.cos(car.heading) + e.ny * Math.sin(car.heading));
    const right = -(-e.nx * Math.sin(car.heading) + e.ny * Math.cos(car.heading));
    st.scrapeLeft = SCRAPE_HOLD;
    st.scrapeNx = e.nx;
    st.scrapeNy = e.ny;
    st.scrapeSide = ahead > 0.8 ? 0 : right > 0 ? 1 : -1;
  }
}
