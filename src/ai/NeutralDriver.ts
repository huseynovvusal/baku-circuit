import type { Driver } from '@/drivers/Driver';
import type { PitControl } from '@/race/PitControl';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { PitLane } from '@/world/PitLane';
import type { Track } from '@/world/track';
import type { PitDriver, PitRun } from './PitDriver';
import { reachable } from './PittingDriver';
import { steerAlong } from './steering';

/** Under a red flag the pit driver takes over this far before the lane starts, metres along it. */
const TAKE_OVER = -220;
/** Before the lane starts the car keeps this far in from the left edge, moving over at this rate (m/s). */
const ENTRY_EDGE = 2;
const ENTRY_SHIFT = 3;
/**
 * A car first in reach of the lane under a red flag takes it only from at least this many seconds of travel
 * before its start; one closer (the flag came out as it was there) goes round once more instead of braking and
 * swerving in at racing speed.
 */
const COMMIT_TIME = 3;
/** After a stop the car pulls out of its box until this far past it. */
const DRIVE_OUT = 20;

/**
 * A driver with race control's red flag on top: while the field must go to the pit lane (or wait in it) the
 * car drives into the lane, does not stop at its box (a stop already begun is finished) and queues in the
 * fast lane behind the pit exit; at the restart it leaves in queue order, and after the lap behind the safety
 * car it drives to its box on the grid for the standing start. Any other time the driver inside drives. Reads the car, the lane and race control's state after the last step: lockstep.
 */
export class NeutralDriver implements Driver {
  private hint: number | undefined;
  private entryLine: number | null = null;
  /** this approach to the lane under a red flag: into it, or round once more; null: not decided yet */
  private route: 'lane' | 'round' | null = null;

  constructor(
    private readonly base: Driver,
    private readonly pitDriver: PitDriver,
    private readonly pits: PitControl,
    private readonly lane: PitLane,
    private readonly track: Track,
    /** the red-flag queue's head, metres along the lane; null when the lane is open */
    private readonly holdAt: () => number | null,
    /** seconds per call of control() */
    private readonly dt: number,
    /** the set wanted in the queue (CarInput.tyre code), sent with the input in the lane; null: none */
    private readonly tyre: ((car: Car) => number | null) | null = null,
    /** a red flag's standing restart: the drive to the car's grid box while the field lines up, else null */
    private readonly lineUp: ((car: Car) => CarInput | null) | null = null,
  ) {}

  control(car: Car): CarInput {
    const lined = this.lineUp?.(car) ?? null;
    if (lined) return lined;
    const hold = this.holdAt();
    if (hold === null) {
      this.entryLine = null;
      this.route = null;
      return this.base.control(car);
    }
    const inLane = this.pits.positionOf(car.id) !== null;
    const at = this.lane.locate(car.x, car.y, this.hint);
    this.hint = at.index;
    const near = at.s >= TAKE_OVER && (inLane || reachable(this.lane, at.s, at.lateral));
    if (!near) this.route = null;
    else if (!inLane && this.route === null)
      this.route = -at.s >= car.speed * COMMIT_TIME ? 'lane' : 'round';
    if (!inLane && (!near || this.route === 'round')) {
      this.entryLine = null;
      // on the way round at the red-flag delta; no box request: the tyres are changed in the queue
      const input = this.base.control(car);
      return input.pit === true ? { ...input, pit: false } : input;
    }
    const code = this.tyre?.(car) ?? null;
    const driven = this.pitDriver.control(car, this.run(car, hold));
    const input = code === null ? driven : { ...driven, tyre: code };
    if (inLane || at.s >= 0) return input;
    // before the lane starts: over to the left of the road at a steady rate
    const edge = -(this.track.widthAt(car.lapDistance) / 2 - ENTRY_EDGE);
    const from = this.entryLine ?? car.trackOffset;
    this.entryLine = Math.max(edge, from - ENTRY_SHIFT * this.dt);
    return { ...input, steer: steerAlong(this.track, car, this.entryLine) };
  }

  /** A stop under way is finished; then on to the queue. */
  private run(car: Car, hold: number): PitRun {
    const pits = this.pits;
    const id = car.id;
    const box = this.lane.boxOf(id).s;
    if (pits.phaseOf(id) === 'box') return { stopAt: box, leftFrom: null, holdAt: hold };
    if (pits.stoppedThisVisit(id)) {
      const pos = pits.positionOf(id);
      return { stopAt: null, leftFrom: pos && pos.s < box + DRIVE_OUT ? box : null, holdAt: hold };
    }
    const target = pits.positionOf(id) ? pits.stopTarget(id) : null;
    return { stopAt: target, leftFrom: null, holdAt: hold };
  }
}
