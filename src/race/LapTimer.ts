/** Lap and sector times of one car. Times in seconds; null where nothing has been set yet. */
export interface LapTimes {
  /** laps completed since timing started */
  readonly laps: number;
  /** time into the lap being driven, or null before the first crossing of the line */
  readonly current: number | null;
  readonly last: number | null;
  readonly best: number | null;
  /** sector times of the lap being driven, as far as they are done */
  readonly sectors: readonly number[];
  /** sector times of the last completed lap (all of them), empty before the first */
  readonly lastSectors: readonly number[];
  readonly bestSectors: readonly (number | null)[];
  /** the last completed lap was deleted (track limits): it is not a best */
  readonly lastDeleted: boolean;
}

/**
 * Times laps from a car's distance along the lap. A lap counts only if the timing lines are crossed in
 * order and in the racing direction, so cutting back across the start line does not make a lap.
 * Crossing times are interpolated inside the tick, so a lap time does not depend on the tick rate.
 */
export class LapTimer {
  private readonly gates: readonly number[];
  private nextGate: number;
  private prev: number | null = null;
  private prevTime = 0;
  private lapStart: number | null = null;
  private splitStart = 0;
  private laps = 0;
  private last: number | null = null;
  private best: number | null = null;
  private sectors: number[] = [];
  private lastSectors: number[] = [];
  private readonly bestSectors: (number | null)[];
  private now = 0;
  /** the lap being driven is deleted, and the last completed one was */
  private deleting = false;
  private lastDeleted = false;
  /** the lap being driven saw a neutralisation (VSC, safety car, red flag): shown, never a best */
  private uncounted = false;

  /**
   * @param trackLength lap length in metres
   * @param sectorEnds lap distances where sectors one, two... end; the last sector ends at the start line
   */
  constructor(
    private readonly trackLength: number,
    sectorEnds: readonly number[],
  ) {
    this.gates = [...sectorEnds, trackLength];
    this.nextGate = this.gates.length - 1;
    this.bestSectors = this.gates.map(() => null);
  }

  /** Feed the car's lap distance once per simulation tick. */
  update(lapDistance: number, time: number): void {
    this.now = time;
    const prev = this.prev;
    this.prev = lapDistance;
    const prevTime = this.prevTime;
    this.prevTime = time;
    if (prev === null) return;
    let moved = lapDistance - prev;
    if (moved > this.trackLength / 2) moved -= this.trackLength;
    if (moved < -this.trackLength / 2) moved += this.trackLength;
    if (moved <= 0) return;
    // the car went from prev to prev + moved (which may run past the end of the lap)
    for (let guard = 0; guard < this.gates.length; guard++) {
      const gate = this.gates[this.nextGate];
      if (gate === undefined) return;
      let ahead = gate - prev;
      if (ahead < 0) ahead += this.trackLength;
      // the start line is at distance 0 as well as at the lap length
      if (ahead > moved || ahead > this.trackLength / 2) return;
      this.cross(prevTime + ((time - prevTime) * ahead) / moved);
    }
  }

  /** The lap being driven does not count (track limits): its time is shown but never a best. */
  deleteLap(): void {
    this.deleting = true;
  }

  /** The lap being driven is under neutralisation (VSC, safety car, red flag): not deleted, never a best. */
  neutralise(): void {
    this.uncounted = true;
  }

  get times(): LapTimes {
    return {
      laps: this.laps,
      current: this.lapStart === null ? null : this.now - this.lapStart,
      last: this.last,
      best: this.best,
      sectors: this.sectors,
      lastSectors: this.lastSectors,
      bestSectors: this.bestSectors,
      lastDeleted: this.lastDeleted,
    };
  }

  private cross(at: number): void {
    const isLine = this.nextGate === this.gates.length - 1;
    if (this.lapStart !== null) {
      const split = at - this.splitStart;
      this.sectors = [...this.sectors, split];
      const best = this.bestSectors[this.nextGate];
      if (best === null || best === undefined || split < best)
        this.bestSectors[this.nextGate] = split;
      if (isLine) {
        this.last = at - this.lapStart;
        this.lastDeleted = this.deleting;
        const counts = !this.deleting && !this.uncounted;
        if (counts && (this.best === null || this.last < this.best)) this.best = this.last;
        this.laps++;
      }
    }
    if (isLine) {
      if (this.lapStart !== null) this.lastSectors = this.sectors;
      this.lapStart = at;
      this.sectors = [];
      this.deleting = false;
      this.uncounted = false;
    }
    this.splitStart = at;
    this.nextGate = (this.nextGate + 1) % this.gates.length;
  }
}

/** 83.4567 -> "1:23.457" */
export function formatLapTime(seconds: number | null): string {
  if (seconds === null) return '-:--.---';
  const ms = Math.round(seconds * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${String(m)}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}
