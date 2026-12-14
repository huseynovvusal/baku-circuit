import { clamp } from '@/core/math';
import type { PitLane } from '@/world/PitLane';
import type { Track } from '@/world/track';

/**
 * garage: waiting out of sight at the end of the pit lane; out: driving the last metres of the lane onto the
 * track; track: leading the field; in: in the pit lane on its way back to the garage.
 */
export type SafetyCarPlace = 'garage' | 'out' | 'track' | 'in';

/** Where the safety car waits, metres along the pit lane: past the last speed line, before the exit strip. */
export const SC_WAIT_S = 645;
/**
 * Where it stands lit before it joins the track: metres along the lane (past the boxes, before the exit
 * strip) and metres right of the lane centre (the garage side, clear of the cars leaving the pits).
 */
export const SC_READY_S = 600;
const READY_SIDE = -3.6;
/** From there it moves back to the lane's line at this many metres per second. */
const SIDE_RATE = 1.5;
/** Speed the safety car pulls away from its spot with, m/s. */
const LAUNCH_SPEED = 12;
/** Acceleration and the braking it plans with, m/s^2 (a road car, well below the formula car's). */
const SC_ACCEL = 6;
const SC_DECEL = 7;
/** Braking is planned this far up the road, in steps of this many metres. */
const PLAN_REACH = 220;
const PLAN_STEP = 5;
/** Speed in the pit lane between the speed lines, m/s (just under 80 km/h). */
const LANE_SPEED = 21;
/** Fastest the car goes on the lane's ends, m/s. */
const LANE_END_SPEED = 30;
/** On the track the car drifts to the centre line at this many metres per second. */
const CENTRE_RATE = 0.5;
/** The car runs this far in from the track's left edge on the exit strip, metres. */
const EXIT_EDGE = 1.7;

/**
 * The safety car as lockstep state: a car that follows a path (pit lane, then the lap's centre line, then the
 * pit lane again) at a speed race control asks for. It is not a simulation car: nothing collides with it, the
 * computer drivers see it as a car ahead (see game/RaceNeutral.ts) and race control polices the gap to it.
 * Pure: the same calls give the same path on every machine.
 */
export class SafetyCar {
  place: SafetyCarPlace = 'garage';
  /** metres along the pit lane (garage, out, in) */
  s = SC_WAIT_S;
  /** lap distance and metres right of the centre line (on the track) */
  d = 0;
  offset = 0;
  speed = 0;
  /** world pose */
  x = 0;
  y = 0;
  heading = 0;
  /** the orange lights on the roof: on while it leads the field, off once it is called in */
  lights = false;
  /** out of the garage with its lights on, standing at its spot until it is sent onto the track */
  waiting = false;
  /** metres right of the lane's line it runs on (off to the side at its spot) */
  private side = 0;
  /** it takes the pit lane at the next pass of the pit entry */
  private callIn = false;
  private readonly entryLap: number;

  constructor(
    private readonly track: Track,
    private readonly lane: PitLane,
    /** racing speed at a lap distance, m/s (the AI speed profile) */
    private readonly pace: (lapDistance: number) => number,
  ) {
    this.entryLap = lane.lapAt[0] ?? 0;
    this.pose();
  }

  /** Seen on the track or in the lane (not while it waits in the garage). */
  get visible(): boolean {
    return this.place !== 'garage';
  }

  /** On its way in: it leaves the track at the next pit entry, or has already. */
  get goingIn(): boolean {
    return this.callIn || this.place === 'in';
  }

  /** Out of the garage, lights on, standing at its spot by the pit exit (seen, but not yet on its way). */
  ready(): void {
    if (this.place !== 'garage') return;
    this.place = 'out';
    this.waiting = true;
    this.s = SC_READY_S;
    this.side = READY_SIDE;
    this.speed = 0;
    this.lights = true;
    this.callIn = false;
    this.pose();
  }

  /** Onto the track (from the garage or from its spot). */
  deploy(): void {
    if (this.place !== 'garage' && !this.waiting) return;
    if (!this.waiting) this.s = SC_WAIT_S;
    this.place = 'out';
    this.waiting = false;
    this.speed = LAUNCH_SPEED;
    this.lights = true;
    this.callIn = false;
    this.pose();
  }

  /** "Safety car in this lap": lights off, into the pit lane at the next pit entry. */
  callInThisLap(): void {
    if (this.place === 'garage' || this.place === 'in') return;
    if (this.waiting) {
      this.park();
      return;
    }
    this.callIn = true;
    this.lights = false;
  }

  /** Back to the garage at once (a red flag: the field goes into the pit lane on its own). */
  park(): void {
    this.place = 'garage';
    this.waiting = false;
    this.side = 0;
    this.s = SC_WAIT_S;
    this.speed = 0;
    this.lights = false;
    this.callIn = false;
    this.pose();
  }

  /** One step: `share` of the racing speed on the track (the lane has its own limits). */
  step(dt: number, share: number): void {
    if (this.place === 'garage' || this.waiting) return;
    const want = this.place === 'track' ? this.trackTarget(share) : this.laneTarget();
    const dv = clamp(want - this.speed, -SC_DECEL * 1.6 * dt, SC_ACCEL * dt);
    this.speed = Math.max(0, this.speed + dv);
    const ds = this.speed * dt;
    if (this.place === 'track') {
      const before = this.track.wrap(this.entryLap - this.d);
      this.d = this.track.wrap(this.d + ds);
      this.offset -= clamp(this.offset, -CENTRE_RATE * dt, CENTRE_RATE * dt);
      // the pit entry passed this step: into the lane when called in
      if (this.callIn && before <= ds) {
        this.place = 'in';
        this.s = ds - before;
        this.callIn = false;
      }
    } else {
      this.s += ds;
      this.side -= clamp(this.side, -SIDE_RATE * dt, SIDE_RATE * dt);
      if (this.place === 'out' && this.s >= this.lane.length) {
        const [x, y] = this.lane.pointAt(this.s, this.laneLateral());
        const at = this.track.locate(x, y);
        this.place = 'track';
        this.d = at.d;
        this.offset = at.offset;
      } else if (this.place === 'in' && this.s >= SC_WAIT_S) {
        this.park();
        return;
      }
    }
    this.pose();
  }

  /** Planned speed on the track: the share of the racing speed, braking in time for what lies ahead. */
  private trackTarget(share: number): number {
    let v = Infinity;
    for (let s = 0; s <= PLAN_REACH; s += PLAN_STEP) {
      const ahead = share * this.pace(this.d + s);
      v = Math.min(v, Math.sqrt(ahead * ahead + 2 * SC_DECEL * s));
    }
    return v;
  }

  /** Planned speed in the lane: the pit limit between the speed lines, a stop at the waiting spot. */
  private laneTarget(): number {
    const lane = this.lane;
    const s = this.s;
    let v = LANE_END_SPEED;
    if (s < lane.limitFrom) v = Math.sqrt(LANE_SPEED ** 2 + 2 * SC_DECEL * (lane.limitFrom - s));
    else if (s <= lane.limitTo) v = LANE_SPEED;
    if (this.place === 'in') v = Math.min(v, Math.sqrt(2 * 3 * Math.max(0, SC_WAIT_S - s)) + 0.5);
    return Math.min(v, LANE_END_SPEED);
  }

  /** Metres right of the lane centre: on the exit strip near the track's left edge. */
  private laneLateral(): number {
    const lane = this.lane;
    const line = this.s > lane.limitTo ? Math.min(0, lane.edgeLateralAt(this.s, EXIT_EDGE)) : 0;
    return line + this.side;
  }

  private pose(): void {
    if (this.place === 'track') {
      const [x, y] = this.track.pointBeside(this.d, this.offset);
      this.x = x;
      this.y = y;
      this.heading = this.track.headingAt(this.d);
      return;
    }
    const [x, y] = this.lane.pointAt(this.s, this.laneLateral());
    this.x = x;
    this.y = y;
    this.heading = this.lane.headingAt(this.s);
  }
}
