import { clamp, smoothstep } from '@/core/math';

/** What the director reads from the track: a width and a curvature for every lap distance. */
export interface TrackReading {
  widthAt(d: number): number;
  curvatureAt(d: number): number;
}

/** The subject of the shot, sampled once per frame. */
export interface ShotSubject {
  /** distance along the lap, metres */
  readonly lapDistance: number;
  /** m/s */
  readonly speed: number;
}

/** How far the camera wants to be from the car. Each maps to one crisp zoom level. */
export const enum Framing {
  /** open, fast road: the widest view */
  Wide = 0,
  /** a slow corner ahead, or a slow car */
  Near = 1,
  /** narrow and walled in (the castle section): the closest view */
  Close = 2,
}

/** What lies ahead of the car within the time horizon. */
export interface RoadAhead {
  /** metres of lap looked at */
  readonly window: number;
  /** narrowest track width in the window, metres */
  readonly minWidth: number;
  /** sharpest curvature in the window (12 m mean of |k|), 1/m */
  readonly peakCurvature: number;
}

/** Seconds of travel looked ahead, so the zoom starts before the narrow part, not inside it. */
const HORIZON = 2;
/** The window never gets shorter or longer than this, metres. */
const WINDOW_MIN = 40;
const WINDOW_MAX = 190;
const SAMPLE = 4;
/** Narrower than this ahead and the camera closes in; it only lets go once everything ahead is wider. */
const NARROW_IN = 9;
const NARROW_OUT = 10.5;
/**
 * A corner this sharp ahead brings the near view (radius 36 m and less: a car takes it below about 30 m/s),
 * and the wide view comes back once nothing sharper than radius 55 m is ahead.
 */
const CORNER_IN = 0.028;
const CORNER_OUT = 0.018;
/** Speed bands, m/s: below the first the car is slow whatever the road; above the second it is fast. */
const SLOW_BELOW = 26;
const FAST_ABOVE = 34;
/** Seconds a framing holds before the next change may start: no pumping between close corners. */
const MIN_HOLD = 1.2;
/** Seconds to move one crisp level (e.g. 1 to 3/2); bigger steps take a little longer. */
const STEP_SECONDS = 0.7;
const ONE_STEP = Math.log(1.5);
/** Decelerating harder than this (m/s^2) is a braking zone: the view may close in, but not pull back. */
const HARD_BRAKING = 12;
/** The closest view a crisp level may give: more and the car fills the screen. */
const MAX_ZOOM = 2;
const NEAR_MAX = 1.5;

/**
 * Crisp zoom levels for a screen where a game pixel is `k` device pixels: [wide, near, close]. Every level
 * makes a game pixel a whole number of device pixels ((k + n) / k), so the picture never shimmers at rest.
 * The near view is never closer than 3/2 and the close view never closer than 2; a level that would be is
 * left out (a low-density screen with k = 1 keeps the widest view only).
 */
export function crispLevels(k: number): number[] {
  const n = Math.max(1, Math.round(k));
  const levels = [1];
  const near = (n + 1) / n;
  if (near > NEAR_MAX) return levels;
  levels.push(near);
  const close = (n + 2) / n;
  if (close <= MAX_ZOOM) levels.push(close);
  return levels;
}

/** Look along the lap from `d` for `window` metres. */
export function readAhead(track: TrackReading, d: number, speed: number): RoadAhead {
  const window = clamp(speed * HORIZON, WINDOW_MIN, WINDOW_MAX);
  let minWidth = Infinity;
  let peak = 0;
  let k1 = 0;
  let k2 = 0;
  for (let s = 0; s <= window; s += SAMPLE) {
    minWidth = Math.min(minWidth, track.widthAt(d + s));
    const k = Math.abs(track.curvatureAt(d + s));
    peak = Math.max(peak, (k + k1 + k2) / 3);
    k2 = k1;
    k1 = k;
  }
  return { window, minWidth, peakCurvature: peak };
}

/**
 * The framing the road asks for, with hysteresis: `current` makes it easier to stay than to change.
 * Pure, so the rules can be tested on their own.
 */
export function framingFor(road: RoadAhead, speed: number, current: Framing): Framing {
  const narrow = road.minWidth < (current === Framing.Close ? NARROW_OUT : NARROW_IN);
  if (narrow) return Framing.Close;
  const cornerLimit = current === Framing.Wide ? CORNER_IN : CORNER_OUT;
  const speedLimit = current === Framing.Wide ? SLOW_BELOW : FAST_ABOVE;
  return road.peakCurvature > cornerLimit || speed < speedLimit ? Framing.Near : Framing.Wide;
}

/**
 * Picks how close the chase camera sits: reads the track ahead of the car (width and curvature over about two
 * seconds of travel) and its speed, and eases between crisp zoom levels. It rests only on a level from
 * `crispLevels`; a change holds for at least MIN_HOLD seconds, and a braking car never sees the view pull back.
 * Deterministic: everything comes in through `update`.
 */
export class Director {
  /** the zoom to show this frame: 1 = widest */
  zoom = 1;
  /** where the framing is heading */
  framing = Framing.Near;
  private levels: readonly number[] = [1];
  private from = 1;
  private to = 1;
  /** 0..1 along the current move */
  private progress = 1;
  private moveSeconds = STEP_SECONDS;
  /** seconds since the last change of framing */
  private held = Infinity;
  private lastSpeed = -1;
  /** m/s^2, smoothed; negative when slowing down */
  private accel = 0;

  /** The crisp levels the screen offers, widest first. The zoom snaps to the current framing's level. */
  setLevels(levels: readonly number[]): void {
    if (levels.length === this.levels.length && levels.every((z, i) => z === this.levels[i])) return;
    this.levels = levels.length > 0 ? [...levels] : [1];
    this.zoom = this.from = this.to = this.levelOf(this.framing);
    this.progress = 1;
  }

  /** The level a framing rests at on this screen. */
  levelOf(framing: Framing): number {
    const i = Math.min(framing, this.levels.length - 1);
    return this.levels[i] ?? 1;
  }

  /** The largest zoom this director may show. */
  get maxZoom(): number {
    return this.levels[this.levels.length - 1] ?? 1;
  }

  /** True while the zoom is between two levels. */
  get moving(): boolean {
    return this.progress < 1;
  }

  /** Back to the widest view at once, for fixed photo views. */
  reset(): void {
    this.framing = Framing.Wide;
    this.zoom = this.from = this.to = 1;
    this.progress = 1;
    this.held = Infinity;
    this.lastSpeed = -1;
    this.accel = 0;
  }

  /**
   * Advance by `dt` seconds and return the zoom for this frame. `snap` jumps straight to the framing the
   * road asks for (the first frame).
   */
  update(track: TrackReading, car: ShotSubject, dt: number, snap = false): number {
    if (dt > 0 && this.lastSpeed >= 0) {
      const a = (car.speed - this.lastSpeed) / dt;
      this.accel += (a - this.accel) * Math.min(1, dt * 8);
    }
    this.lastSpeed = car.speed;
    this.held += dt;
    const want = framingFor(readAhead(track, car.lapDistance, car.speed), car.speed, this.framing);
    if (snap) {
      this.framing = want;
      this.zoom = this.from = this.to = this.levelOf(want);
      this.progress = 1;
      this.held = Infinity;
      return this.zoom;
    }
    if (want !== this.framing && this.held >= MIN_HOLD) {
      const target = this.levelOf(want);
      const pullsBack = target < this.zoom;
      if (!(pullsBack && this.accel < -HARD_BRAKING)) this.startMove(want, target);
    }
    if (this.progress < 1) {
      this.progress = Math.min(1, this.progress + dt / this.moveSeconds);
      this.zoom = this.from + (this.to - this.from) * smoothstep(this.progress);
    }
    return this.zoom;
  }

  private startMove(framing: Framing, target: number): void {
    this.framing = framing;
    this.held = 0;
    if (target === this.to && this.progress < 1) return;
    this.from = this.zoom;
    this.to = target;
    if (this.from === this.to) {
      this.progress = 1;
      return;
    }
    this.progress = 0;
    const steps = Math.abs(Math.log(this.to / this.from)) / ONE_STEP;
    this.moveSeconds = STEP_SECONDS * clamp(Math.sqrt(steps), 0.6, 1.5);
  }
}
