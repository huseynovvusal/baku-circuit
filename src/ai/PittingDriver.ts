import type { Driver } from '@/drivers/Driver';
import type { PitControl } from '@/race/PitControl';
import { tyreCode, type PitStrategy } from '@/race/PitTypes';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { PitLane } from '@/world/PitLane';
import type { Track } from '@/world/track';
import type { PitDriver, PitRun } from './PitDriver';
import { steerAlong } from './steering';

/** The strategy is asked this far before the pit lane leaves the lap, metres. */
export const DECIDE_BEFORE = 700;
/**
 * The pit driver takes over this far along the lane (negative: before its start), metres: early enough to move
 * over to the left of the road before braking for the lane.
 */
const TAKE_OVER = -220;
/** Past the lane's start a car this close to its centre line is in the entry, metres. */
const ENTRY_REACH = 6;
/** Moved further than this between two calls: the driver was not asked meanwhile, metres. */
const STALE_MOVE = 30;
/** After its stop the car is driven out by the pit driver until this far past its box, then to the lane end. */
const DRIVE_OUT = 20;
/**
 * Out of the lane the car keeps to the left edge of the track for this many metres (the exit blend line;
 * at Baku up to the next left-hander, the bend after is a right-hander where the edge is no line),
 * this far in from the edge: it is slower than the cars coming past and must not cross their line.
 */
const EXIT_HOLD = 50;
const EXIT_EDGE = 1.7;
/** On the way in, before the lane starts, the car keeps this far in from the left edge (as PitDriver does). */
const ENTRY_EDGE = 2;
/** ... and moves over to that line at this many metres a second (no swerve at 300 km/h). */
const ENTRY_SHIFT = 3;

/** What the strategy needs from the race: laps a car has done, the race distance. */
export interface LapSource {
  lapsDone(carId: number): number;
  readonly raceLaps: number;
}

/**
 * A computer car's driver with a pit wall: the strategy is asked once a lap, before the pit entry, whether to
 * box; when it says so (or a drive-through or stop-go waits) the car takes the pit lane, stops in its box and
 * goes back to racing at the lane's end. On the track it is the race driver; in the lane, the pit driver.
 */
export class PittingDriver implements Driver {
  private request = false;
  /** the car's tyre sets when it asked to box: a new set fitted meanwhile (the red flag) answers it */
  private requestSets = 0;
  /** lap distance of the decision point, and the last lap distance seen (to spot passing it) */
  private readonly decideAt: number;
  private last: number | null = null;
  private hint: number | undefined;
  /** the car was in the lane at the last call */
  private wasInLane = false;
  /** lap distance where the exit hold ends (null: not holding) */
  private holdUntil: number | null = null;
  /** on the way in, before the lane: the line (metres right of the centre) the car is moving over on */
  private entryLine: number | null = null;

  constructor(
    private readonly base: Driver,
    private readonly pitDriver: PitDriver,
    private readonly pits: PitControl,
    private readonly lane: PitLane,
    private readonly track: Track,
    private readonly strategy: PitStrategy | null,
    private readonly laps: LapSource,
    /** seconds per call of control() */
    private readonly dt: number,
  ) {
    this.decideAt = track.wrap((lane.lapAt[0] ?? 0) - DECIDE_BEFORE);
  }

  /** The car wants to box at the next pass (for tests and graphics). */
  get boxing(): boolean {
    return this.request;
  }

  /** The drive, with the set the pit wall wants at the next stop (recorded with the input, for replays). */
  control(car: Car): CarInput {
    const input = this.drive(car);
    const strategy = this.strategy;
    return strategy ? { ...input, tyre: tyreCode(strategy.nextCompound(car.id)) } : input;
  }

  private drive(car: Car): CarInput {
    this.decide(car);
    const pits = this.pits;
    const id = car.id;
    const inLane = pits.positionOf(id);
    if (inLane) {
      this.wasInLane = true;
      // the stop is done once the car has been released: no more request
      if (pits.stoppedThisVisit(id)) this.request = false;
      return { ...this.pitDriver.control(car, this.run(car)), pit: this.request };
    }
    if (this.wasInLane) {
      this.wasInLane = false;
      this.holdUntil = this.track.wrap(car.lapDistance + EXIT_HOLD);
    }
    if (this.request && car.tyres.sets !== this.requestSets) this.request = false;
    const throughLane = this.request || pits.pendingPenalties(id).length > 0;
    if (throughLane) {
      const at = this.lane.locate(car.x, car.y, this.hint);
      this.hint = at.index;
      if (at.s >= TAKE_OVER && reachable(this.lane, at.s, at.lateral)) {
        const input = { ...this.pitDriver.control(car, this.run(car)), pit: this.request };
        if (at.s >= 0) return input;
        // before the lane starts: the pit driver's pedals, steered over to the left of the road at a steady rate
        const edge = -(this.track.widthAt(car.lapDistance) / 2 - ENTRY_EDGE);
        const from = this.entryLine ?? car.trackOffset;
        this.entryLine = Math.max(edge, from - ENTRY_SHIFT * this.dt);
        return { ...input, steer: steerAlong(this.track, car, this.entryLine) };
      }
    }
    this.entryLine = null;
    const input = this.holdExit(car, this.base.control(car));
    return this.request ? { ...input, pit: true } : input;
  }

  /** Just out of the lane: the race driver's pedals, but the car stays on the left edge until the hold ends. */
  private holdExit(car: Car, input: CarInput): CarInput {
    const until = this.holdUntil;
    if (until === null) return input;
    const L = this.track.length;
    const left = (((until - car.lapDistance) % L) + L) % L;
    if (left > EXIT_HOLD + 1) {
      this.holdUntil = null;
      return input;
    }
    const edge = -(this.track.widthAt(car.lapDistance) / 2 - EXIT_EDGE);
    return { ...input, steer: steerAlong(this.track, car, edge) };
  }

  private run(car: Car): PitRun {
    const pits = this.pits;
    const id = car.id;
    const box = this.lane.boxOf(id).s;
    if (pits.phaseOf(id) === 'box') return { stopAt: box, leftFrom: null };
    if (pits.stoppedThisVisit(id)) {
      const pos = pits.positionOf(id);
      return { stopAt: null, leftFrom: pos && pos.s < box + DRIVE_OUT ? box : null };
    }
    const target = pits.stopTarget(id);
    return { stopAt: target, leftFrom: null };
  }

  /** Ask the strategy once a lap, when the car passes the decision point. */
  private decide(car: Car): void {
    const d = car.lapDistance;
    const last = this.last;
    this.last = d;
    if (last === null || !this.strategy || this.request) return;
    // not asked for a while (another driver had the car: the line-up for a restart): no decision now
    if (
      Math.abs(this.track.wrap(d - last + this.track.length / 2) - this.track.length / 2) >
      STALE_MOVE
    )
      return;
    if (!passedPoint(last, d, this.decideAt, this.track.length)) return;
    const done = this.laps.lapsDone(car.id);
    this.request = this.strategy.wantsPit(car.id, done, {
      lapsDone: done,
      raceLaps: this.laps.raceLaps,
      stops: this.pits.stopsOf(car.id),
    });
    this.requestSets = car.tyres.sets;
  }
}

/**
 * Can a car at lane metre `s`, `lateral` metres right of the lane centre, still drive into the lane? Before
 * the lane starts, from up to 12 m to the side; past its start only from its entry, before the speed limit
 * (a car beside the lane on the track, on the grid or at the exit say, has the wall between: it goes round).
 */
export function reachable(lane: PitLane, s: number, lateral: number): boolean {
  if (s >= lane.limitFrom) return false;
  return Math.abs(lateral) < (s < 0 ? 12 : ENTRY_REACH);
}

/** Did a car that moved from lap metre `last` to `now` (forwards, less than half a lap) pass `at`? */
export function passedPoint(last: number, now: number, at: number, lapLength: number): boolean {
  const L = lapLength;
  const moved = (((now - last) % L) + L) % L;
  if (moved > L / 2 || moved === 0) return false;
  const to = (((at - last) % L) + L) % L;
  return to <= moved;
}
