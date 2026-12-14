import { sectorColour, type SectorColour } from './format';

/** Timing lines per lap: the gaps are measured at each (about every 50 m in Baku). Divisible by SECTORS. */
const GATES_PER_LAP = 120;
/** Lap timing uses three equal sectors until the official sector lines are placed. */
export const SECTORS = 3;
const GATES_PER_SECTOR = GATES_PER_LAP / SECTORS;
/** Timing lines each car remembers its crossing times for: two laps, enough for any car on the lead lap. */
const MEMORY = 2 * GATES_PER_LAP;
/**
 * Lines behind a standing start (a quarter of a lap, more than any grid) that count as crossed when the car
 * pulls away, so the cars behind get a gap at the first line they cross after the start.
 */
const START_LINES = GATES_PER_LAP / 4;

/** The part of a car the board reads. */
export interface TimedCar {
  readonly id: number;
  readonly lapDistance: number;
}

interface Timing {
  /** distance covered, unwrapped through the start line, metres */
  progress: number;
  lastDistance: number;
  /** highest timing line crossed so far, and when */
  gate: number | null;
  gateTime: number;
  /** the latest MEMORY crossings: line number and time, at index line mod MEMORY */
  readonly lines: Float64Array;
  readonly times: Float64Array;
  /** start of the sector and lap being driven; null until the first line or sector line */
  sectorStart: number | null;
  lapStart: number | null;
  /** start-line crossings, the first one included */
  crossings: number;
  lastLap: number | null;
  bestLap: number | null;
  readonly bestSectors: (number | null)[];
  /** colour of the latest time in each sector; null before the first */
  readonly colours: (SectorColour | null)[];
  /** the lap being driven was deleted (track limits): its time never counts as a best */
  deleted: boolean;
  /** seen standing still before it first moved (a standing start) */
  stood: boolean;
  moved: boolean;
  /** the first line really crossed: the lines behind it are only ever the other car's in a gap */
  firstGate: number | null;
}

const NO_COLOURS: readonly (SectorColour | null)[] = Array.from({ length: SECTORS }, () => null);

/** One line of the timing tower. */
export interface Standing {
  readonly id: number;
  /** 1 = leader */
  readonly position: number;
  /** seconds behind the leader at the last timing line, null before the first */
  readonly gap: number | null;
  /** seconds behind the car one place ahead */
  readonly interval: number | null;
  /** whole laps behind the leader */
  readonly lapsDown: number;
  /** whole laps behind the car ahead */
  readonly lapsDownAhead: number;
}

/**
 * Live timing for the whole field, for the broadcast graphics only (it never feeds back into the race).
 * Every car crosses timing lines every 1/120 of a lap; gaps are the time between the leader and a car at
 * the same line, as on a real timing screen. Crossing times are interpolated between observations.
 */
export class RaceBoard {
  private readonly cars = new Map<number, Timing>();
  private lastTime: number | null = null;
  private readonly gateLength: number;
  /** best lap of the session and who set it; `fastestSerial` counts new session bests */
  fastestLap: number | null = null;
  fastestId: number | null = null;
  fastestSerial = 0;

  constructor(
    private readonly trackLength: number,
    /** lap metre of the start/finish line the laps are timed from (the race's line) */
    private readonly lineAt = 0,
  ) {
    this.gateLength = trackLength / GATES_PER_LAP;
  }

  /** The lap a car is driving no longer counts (track limits). */
  deleteLap(id: number): void {
    const t = this.cars.get(id);
    if (t) t.deleted = true;
  }

  /** Colour of each car's latest time in every sector: purple, green, yellow; null before the first. */
  sectorColours(id: number): readonly (SectorColour | null)[] {
    return this.cars.get(id)?.colours ?? NO_COLOURS;
  }

  /** Feed every car's lap distance, at least several times per second. */
  observe(cars: readonly TimedCar[], time: number): void {
    const prevTime = this.lastTime ?? time;
    this.lastTime = time;
    const half = this.trackLength / 2;
    let reference: number | null = null;
    for (const car of cars) {
      const t = this.cars.get(car.id);
      if (!t) {
        // a new car is placed within half a lap of the first car, so a grid across the line stays in order
        reference ??= this.cars.values().next().value?.progress ?? car.lapDistance;
        let p = car.lapDistance - this.lineAt;
        while (p - reference > half) p -= this.trackLength;
        while (p - reference < -half) p += this.trackLength;
        this.cars.set(car.id, {
          progress: p,
          lastDistance: car.lapDistance,
          gate: null,
          gateTime: time,
          lines: new Float64Array(MEMORY).fill(NaN),
          times: new Float64Array(MEMORY),
          sectorStart: null,
          lapStart: null,
          crossings: 0,
          lastLap: null,
          bestLap: null,
          bestSectors: Array.from({ length: SECTORS }, () => null),
          colours: Array.from({ length: SECTORS }, () => null),
          deleted: false,
          stood: false,
          moved: false,
          firstGate: null,
        });
        continue;
      }
      let step = car.lapDistance - t.lastDistance;
      if (step > half) step -= this.trackLength;
      else if (step < -half) step += this.trackLength;
      t.lastDistance = car.lapDistance;
      const from = t.progress;
      t.progress += step;
      if (step === 0 && !t.moved) t.stood = true;
      if (step <= 0) continue;
      if (!t.moved) {
        t.moved = true;
        if (t.stood) this.leaveGrid(t, from, prevTime);
      }
      const first = Math.floor(from / this.gateLength) + 1;
      const last = Math.floor(t.progress / this.gateLength);
      for (let g = Math.max(first, (t.gate ?? first - 1) + 1); g <= last; g++) {
        const at = prevTime + ((time - prevTime) * (g * this.gateLength - from)) / step;
        this.cross(car.id, t, g, at);
      }
    }
  }

  /**
   * A car pulls away from a standing start at `at`: the lines just behind where it stood count as crossed
   * then, so a car further back that crosses one of them is timed against the moment this car moved off.
   * Only line times are written: laps and sectors start at the first real line.
   */
  private leaveGrid(t: Timing, from: number, at: number): void {
    const last = Math.floor(from / this.gateLength);
    for (let g = last; g > last - START_LINES; g--) {
      const slot = ((g % MEMORY) + MEMORY) % MEMORY;
      t.lines[slot] = g;
      t.times[slot] = at;
    }
  }

  private cross(id: number, t: Timing, gate: number, at: number): void {
    t.gate = gate;
    t.gateTime = at;
    t.firstGate ??= gate;
    const slot = ((gate % MEMORY) + MEMORY) % MEMORY;
    t.lines[slot] = gate;
    t.times[slot] = at;
    if (gate % GATES_PER_SECTOR !== 0) return;
    const sector = (((gate / GATES_PER_SECTOR - 1) % SECTORS) + SECTORS) % SECTORS;
    if (t.sectorStart !== null) {
      const split = at - t.sectorStart;
      const best = t.bestSectors[sector];
      if (best === null || best === undefined || split < best) t.bestSectors[sector] = split;
      const own = t.bestSectors[sector] ?? split;
      const field = Math.min(own, this.fieldBestSector(sector, id) ?? own);
      t.colours[sector] = sectorColour(split, own, field);
    }
    t.sectorStart = at;
    if (gate % GATES_PER_LAP !== 0) return;
    t.crossings++;
    const deleted = t.deleted;
    t.deleted = false;
    if (t.lapStart !== null) {
      const lap = at - t.lapStart;
      t.lastLap = lap;
      if (deleted) {
        t.lapStart = at;
        return;
      }
      if (t.bestLap === null || lap < t.bestLap) t.bestLap = lap;
      if (this.fastestLap === null || lap < this.fastestLap) {
        this.fastestLap = lap;
        this.fastestId = id;
        this.fastestSerial++;
      }
    }
    t.lapStart = at;
  }

  /**
   * The running order with gaps, leader first. A gap (and an interval) is the time between two cars at the
   * latest timing line both have crossed, as on a real timing screen; null until there is one, so a grid
   * that has not moved yet, or a car that has stood still since, never reads as a made-up gap. After a
   * standing start a car's lines just behind its grid box count as crossed when it moved off (leaveGrid).
   */
  standings(): Standing[] {
    const order = [...this.cars.entries()].sort((a, b) => this.ahead(a[1], b[1]));
    const leader = order[0]?.[1];
    const out: Standing[] = [];
    let ahead: Timing | undefined;
    const lapsBehind = (front: Timing, t: Timing): number =>
      Math.max(0, Math.floor((front.progress - t.progress) / this.trackLength));
    order.forEach(([id, t], i) => {
      const lapsDown = leader ? lapsBehind(leader, t) : 0;
      const lapsDownAhead = ahead ? lapsBehind(ahead, t) : 0;
      const gap = i === 0 ? 0 : leader ? timeBehind(t, leader) : null;
      const interval = i === 0 || !ahead ? null : timeBehind(t, ahead);
      out.push({ id, position: i + 1, gap, interval, lapsDown, lapsDownAhead });
      ahead = t;
    });
    return out;
  }

  /**
   * Sort order of the tower: by the last timing line crossed, the earlier crossing first, as a real timing
   * screen orders the field. Two cars side by side between lines do not swap rows on every frame; a pass
   * shows at the next line. A car that has not crossed a line yet (on the grid) counts at the line behind it.
   */
  private ahead(a: Timing, b: Timing): number {
    const lineA = a.gate ?? Math.floor(a.progress / this.gateLength);
    const lineB = b.gate ?? Math.floor(b.progress / this.gateLength);
    if (lineA !== lineB) return lineB - lineA;
    if (a.gate === null || b.gate === null) return b.progress - a.progress;
    return a.gateTime - b.gateTime || b.progress - a.progress;
  }

  /** The leader's lap: 1 on the opening lap, counting each start-line crossing after the first. */
  leaderLap(): number {
    let best: Timing | null = null;
    for (const t of this.cars.values()) if (!best || t.progress > best.progress) best = t;
    return Math.max(1, best?.crossings ?? 1);
  }

  /** Best time of a sector (0-based) over the whole field except one car; null if nobody has one. */
  fieldBestSector(sector: number, exceptId: number): number | null {
    let best: number | null = null;
    for (const [id, t] of this.cars) {
      const s = t.bestSectors[sector];
      if (id !== exceptId && s !== null && s !== undefined && (best === null || s < best)) best = s;
    }
    return best;
  }

  /** Best lap over the whole field except one car. */
  fieldBestLap(exceptId: number): number | null {
    let best: number | null = null;
    for (const [id, t] of this.cars)
      if (id !== exceptId && t.bestLap !== null && (best === null || t.bestLap < best))
        best = t.bestLap;
    return best;
  }
}

/** Seconds `car` crossed the latest timing line both have crossed after `other` did; null without one. */
function timeBehind(car: Timing, other: Timing): number | null {
  if (car.gate === null || car.firstGate === null) return null;
  const oldest = Math.max(car.gate - MEMORY, car.firstGate - 1);
  for (let g = car.gate; g > oldest; g--) {
    const slot = ((g % MEMORY) + MEMORY) % MEMORY;
    if (car.lines[slot] !== g) return null;
    if (other.lines[slot] === g) return (car.times[slot] ?? 0) - (other.times[slot] ?? 0);
  }
  return null;
}
