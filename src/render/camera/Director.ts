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

/** How far the camera wants to be from the car, widest first. Each maps to one crisp zoom level. */
export const enum Framing {
  /** a fast, open straight with no bend coming soon: pulled back one crisp step */
  Far = 0,
  /** the base view */
  Wide = 1,
  /** a slow corner ahead, or a slow car */
  Near = 2,
  /** narrow and walled in (the castle section): as close as the screen allows */
  Close = 3,
}

/** What lies ahead of the car, as far as it matters now. */
export interface RoadAhead {
  /** narrowest track width over the next NARROW_SECONDS of travel, metres */
  readonly minWidth: number;
  /**
   * sharpest curvature (12 m mean of |k|, 1/m) among the bends the car is in or must already brake for:
   * a bend counts from the point where braking for it starts, plus TURN_IN_SECONDS
   */
  readonly peakCurvature: number;
}

/** Seconds of travel looked ahead for a narrowing: the zoom starts before the narrow part, not inside it. */
const NARROW_SECONDS = 1.3;
/**
 * A bend comes into view this many seconds of travel before the car would start braking for it, so the zoom
 * has settled by turn-in. Together with the braking this is about 1.5 to 3 s before the apex.
 */
const TURN_IN_SECONDS = 0.4;
/** Lateral grip (m/s^2) and braking (m/s^2) used to guess a bend's speed and its braking point. */
const CORNER_GRIP = 25;
const BRAKING = 24;
/** Metres looked at, at least and at most. */
const WINDOW_MIN = 25;
const WINDOW_MAX = 280;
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
/**
 * The far view: above the first speed (m/s), on an open road with no bend to brake for within FAR_ENTER more
 * seconds (beyond the usual look), so it is worth the move. Back to the base view below the second speed, or
 * once a real braking corner is within FAR_STAY seconds, so the move is done before the braking starts; a
 * fast kink alone does not end it.
 */
const FAR_IN = 60;
const FAR_OUT = 45;
const FAR_ENTER = 3;
const FAR_STAY = 1.4;
/** Entering the far view needs the road ahead straighter than this (radius 83 m), 1/m. */
const FAR_STRAIGHT = 0.012;
/** Extra seconds looked ahead before the view pulls back (see readAhead). */
const PULL_BACK_SLACK = 2.5;
/** Seconds a framing holds before the next change may start: no pumping between close corners. */
const MIN_HOLD = 1.2;
/** Seconds to move one crisp level (e.g. 1 to 3/2); bigger steps take longer (1 to 1/2: 1.2 s). */
const STEP_SECONDS = 0.7;
const ONE_STEP = Math.log(1.5);
/** Decelerating harder than this (m/s^2) is a braking zone: the view may close in, but not pull back. */
const HARD_BRAKING = 12;
/**
 * The closest view, as a share of the base view: the camera closes in modestly or not at all. About 5/4;
 * 4/3 passes so that a screen with k = 3 gets its one crisp step.
 */
const MAX_ZOOM = 1.34;
/**
 * Seconds of track the player must see ahead of the car at its speed before the view may close in, and the
 * smaller margin that keeps it there.
 */
const SIGHT_IN = 2;
const SIGHT_STAY = 1.7;

/**
 * Crisp zoom levels for a screen where a game pixel is `k` device pixels, widest first. Every level makes a
 * game pixel a whole number of device pixels, so the picture never shimmers at rest. There is at most one
 * step in, (k + 1) / k, and only where it is no closer than MAX_ZOOM: k = 3 gives 4/3, k = 4 5/4, while k = 1
 * and k = 2 have none (their step, 2 and 3/2, would be too close). `far` is the step out the screen can draw,
 * (k - 1) / k, or 1 for none (GameView.farZoom); at k = 2 it may be 3/4, a game pixel 1.5 device pixels.
 */
export function crispLevels(k: number, far = 1): number[] {
  const n = Math.max(1, Math.round(k));
  const near = (n + 1) / n;
  const halves = far * n * 2;
  const levels =
    far < 1 && far * n >= 1 && Math.abs(halves - Math.round(halves)) < 1e-9 ? [far, 1] : [1];
  if (near <= MAX_ZOOM) levels.push(near);
  return levels;
}

/** Extra seconds of road the far view looks at: more to enter it than to stay in it. */
export function farSlack(current: Framing): number {
  return current === Framing.Far ? FAR_STAY : FAR_ENTER;
}

/**
 * Look along the lap from `d` for a car going at `speed`. `slack` adds seconds of travel to both looks: used
 * before pulling back, so the view does not widen for a moment between two tight parts.
 */
export function readAhead(track: TrackReading, d: number, speed: number, slack = 0): RoadAhead {
  const v = Math.max(0, speed);
  const narrowWindow = clamp(v * (NARROW_SECONDS + slack), WINDOW_MIN, WINDOW_MAX);
  const turnIn = Math.max(WINDOW_MIN, v * (TURN_IN_SECONDS + slack));
  let minWidth = Infinity;
  let peak = 0;
  let k1 = 0;
  let k2 = 0;
  for (let s = 0; s <= WINDOW_MAX; s += SAMPLE) {
    if (s <= narrowWindow) minWidth = Math.min(minWidth, track.widthAt(d + s));
    const k = Math.abs(track.curvatureAt(d + s));
    const mean = (k + k1 + k2) / 3;
    k2 = k1;
    k1 = k;
    // speed the bend allows, and the distance needed to slow down to it
    const bendSpeed = Math.sqrt(CORNER_GRIP / Math.max(mean, 1e-6));
    const braking = bendSpeed < v ? (v * v - bendSpeed * bendSpeed) / (2 * BRAKING) : 0;
    if (s <= braking + turnIn) peak = Math.max(peak, mean);
  }
  return { minWidth, peakCurvature: peak };
}

/**
 * The framing the road asks for, with hysteresis: `current` makes it easier to stay than to change.
 * Pure, so the rules can be tested on their own.
 */
export function framingFor(
  road: RoadAhead,
  speed: number,
  current: Framing,
  /**
   * the same road looked further ahead: FAR_ENTER seconds more while not far, FAR_STAY while far (see
   * farSlack); none: no far view
   */
  farRoad?: RoadAhead,
): Framing {
  const narrow = road.minWidth < (current === Framing.Close ? NARROW_OUT : NARROW_IN);
  if (narrow) return Framing.Close;
  const open = current <= Framing.Wide;
  const cornerLimit = open ? CORNER_IN : CORNER_OUT;
  const speedLimit = open ? SLOW_BELOW : FAST_ABOVE;
  if (road.peakCurvature > cornerLimit || speed < speedLimit) return Framing.Near;
  const isFar = current === Framing.Far;
  const far =
    farRoad !== undefined &&
    speed > (isFar ? FAR_OUT : FAR_IN) &&
    farRoad.peakCurvature <= (isFar ? CORNER_IN : FAR_STRAIGHT) &&
    farRoad.minWidth >= NARROW_OUT;
  return far ? Framing.Far : Framing.Wide;
}

/**
 * Picks how close the chase camera sits: one crisp step out on fast open straights, one modest step in where it
 * is slow and tight but never hiding the next two seconds. Reads the track ahead of the car (width over the
 * next 1.3 s of travel, the bends it must brake for) and its speed, and eases between crisp zoom levels. It rests only on a level from
 * `crispLevels`; a change holds for at least MIN_HOLD seconds, and a braking car never sees the view pull back.
 * Deterministic: everything comes in through `update`.
 */
export class Director {
  /** the zoom to show this frame: 1 = the base view */
  zoom = 1;
  /** where the framing is heading */
  framing = Framing.Near;
  /** the crisp levels: pulled back (or 1), and close (or 1) */
  private far = 1;
  private near = 1;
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
    if (levels.length === this.levels.length && levels.every((z, i) => z === this.levels[i]))
      return;
    this.levels = levels.length > 0 ? [...levels] : [1];
    this.far = Math.min(1, ...this.levels);
    this.near = Math.max(1, ...this.levels);
    this.zoom = this.from = this.to = this.levelOf(this.framing);
    this.progress = 1;
  }

  /** The level a framing rests at on this screen. */
  levelOf(framing: Framing): number {
    return framing === Framing.Far ? this.far : framing === Framing.Wide ? 1 : this.near;
  }

  /** The pulled-back level this screen offers, 1 when none: what loaders prepare the ground for. */
  get farLevel(): number {
    return this.far;
  }

  /** The largest zoom this director may show. */
  get maxZoom(): number {
    return this.near;
  }

  /** The smallest zoom the picture needs now or during the current move: what the canvas must cover. */
  get reach(): number {
    return Math.min(1, this.zoom, this.from, this.to);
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
   * road asks for (the first frame). `sight` is how many metres of track the player sees ahead of the car at
   * the base view: a closer view is used only while it still shows SIGHT_IN seconds of travel.
   */
  update(
    track: TrackReading,
    car: ShotSubject,
    dt: number,
    snap = false,
    sight = Infinity,
  ): number {
    if (dt > 0 && this.lastSpeed >= 0) {
      const a = (car.speed - this.lastSpeed) / dt;
      this.accel += (a - this.accel) * Math.min(1, dt * 8);
    }
    this.lastSpeed = car.speed;
    this.held += dt;
    const farRoad =
      this.far < 1 && car.speed > FAR_OUT
        ? readAhead(track, car.lapDistance, car.speed, farSlack(this.framing))
        : undefined;
    let want = framingFor(
      readAhead(track, car.lapDistance, car.speed),
      car.speed,
      this.framing,
      farRoad,
    );
    if (want < this.framing && !snap) {
      const later = readAhead(track, car.lapDistance, car.speed, PULL_BACK_SLACK);
      // something as tight as now is coming soon: stay as we are rather than widen for a moment
      want = Math.min(
        this.framing,
        Math.max(want, framingFor(later, car.speed, this.framing, farRoad)),
      );
    }
    if (want >= Framing.Near) {
      const seconds = this.framing <= Framing.Wide ? SIGHT_IN : SIGHT_STAY;
      if (sight / this.levelOf(want) < seconds * car.speed) want = Framing.Wide;
    }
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
    this.moveSeconds = STEP_SECONDS * clamp(steps, 1, 1.7);
  }
}
