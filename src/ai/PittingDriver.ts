import type { Driver } from '@/drivers/Driver';
import type { PitControl } from '@/race/PitControl';
import type { PitStrategy } from '@/race/PitTypes';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { PitLane } from '@/world/PitLane';
import type { Track } from '@/world/track';
import type { PitDriver, PitRun } from './PitDriver';

/** The strategy is asked this far before the pit lane leaves the lap, metres. */
const DECIDE_BEFORE = 700;
/** The pit driver takes over this far along the lane (negative: before its start), metres. */
const TAKE_OVER = -20;
/** After its stop the car is driven out by the pit driver until this far past its box, then to the lane end. */
const DRIVE_OUT = 20;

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
  /** lap distance of the decision point, and the last lap distance seen (to spot passing it) */
  private readonly decideAt: number;
  private last: number | null = null;
  private hint: number | undefined;

  constructor(
    private readonly base: Driver,
    private readonly pitDriver: PitDriver,
    private readonly pits: PitControl,
    private readonly lane: PitLane,
    private readonly track: Track,
    private readonly strategy: PitStrategy | null,
    private readonly laps: LapSource,
  ) {
    this.decideAt = track.wrap((lane.lapAt[0] ?? 0) - DECIDE_BEFORE);
  }

  /** The car wants to box at the next pass (for tests and graphics). */
  get boxing(): boolean {
    return this.request;
  }

  control(car: Car): CarInput {
    this.decide(car);
    const pits = this.pits;
    const id = car.id;
    const inLane = pits.positionOf(id);
    if (inLane) {
      // the stop is done once the car has been released: no more request
      if (pits.stoppedThisVisit(id)) this.request = false;
      return { ...this.pitDriver.control(car, this.run(car)), pit: this.request };
    }
    const throughLane = this.request || pits.pendingPenalties(id).length > 0;
    if (throughLane) {
      const at = this.lane.locate(car.x, car.y, this.hint);
      this.hint = at.index;
      if (at.s >= TAKE_OVER && at.s < this.lane.length && Math.abs(at.lateral) < 12)
        return { ...this.pitDriver.control(car, this.run(car)), pit: this.request };
    }
    const input = this.base.control(car);
    return this.request ? { ...input, pit: true } : input;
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
    const L = this.track.length;
    const moved = (((d - last) % L) + L) % L;
    if (moved > L / 2) return;
    const passed = (((this.decideAt - last) % L) + L) % L;
    if (passed > moved || moved === 0) return;
    const done = this.laps.lapsDone(car.id);
    this.request = this.strategy.wantsPit(car.id, done, {
      lapsDone: done,
      raceLaps: this.laps.raceLaps,
      stops: this.pits.stopsOf(car.id),
    });
  }
}
