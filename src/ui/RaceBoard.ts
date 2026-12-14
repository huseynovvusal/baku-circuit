import { sectorColour, type SectorColour } from './format';

/** Timing lines per lap: the gaps are measured at each (about every 50 m in Baku). Divisible by SECTORS. */
const GATES_PER_LAP = 120;
/** Lap timing uses three equal sectors until the official sector lines are placed. */
export const SECTORS = 3;
const GATES_PER_SECTOR = GATES_PER_LAP / SECTORS;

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
  /** the time the first car crossed each timing line */
  private readonly firstAt = new Map<number, number>();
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
          sectorStart: null,
          lapStart: null,
          crossings: 0,
          lastLap: null,
          bestLap: null,
          bestSectors: Array.from({ length: SECTORS }, () => null),
          colours: Array.from({ length: SECTORS }, () => null),
          deleted: false,
        });
        // the car already stands past the timing lines behind it: a car further back that crosses one of
        // them later is that much behind, not the first there (which made mid-field gaps read +0.000)
        const at = Math.floor(p / this.gateLength);
        for (let g = at; g > at - GATES_PER_SECTOR; g--)
          if (!this.firstAt.has(g)) this.firstAt.set(g, time);
        continue;
      }
      let step = car.lapDistance - t.lastDistance;
      if (step > half) step -= this.trackLength;
      else if (step < -half) step += this.trackLength;
      t.lastDistance = car.lapDistance;
      const from = t.progress;
      t.progress += step;
      if (step <= 0) continue;
      const first = Math.floor(from / this.gateLength) + 1;
      const last = Math.floor(t.progress / this.gateLength);
      for (let g = Math.max(first, (t.gate ?? first - 1) + 1); g <= last; g++) {
        const at = prevTime + ((time - prevTime) * (g * this.gateLength - from)) / step;
        this.cross(car.id, t, g, at);
      }
    }
  }

  private cross(id: number, t: Timing, gate: number, at: number): void {
    t.gate = gate;
    t.gateTime = at;
    if (!this.firstAt.has(gate)) this.firstAt.set(gate, at);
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

  /** The running order with gaps, leader first. */
  standings(): Standing[] {
    const order = [...this.cars.entries()].sort((a, b) => b[1].progress - a[1].progress);
    const leader = order[0]?.[1];
    const out: Standing[] = [];
    let aheadGap: number | null = null;
    let aheadProgress = leader?.progress ?? 0;
    order.forEach(([id, t], i) => {
      const lapsDown = leader ? Math.floor((leader.progress - t.progress) / this.trackLength) : 0;
      const lapsDownAhead = Math.floor((aheadProgress - t.progress) / this.trackLength);
      const first = t.gate === null ? undefined : this.firstAt.get(t.gate);
      const gap = i === 0 ? 0 : first === undefined ? null : t.gateTime - first;
      const interval = i === 0 || gap === null || aheadGap === null ? null : gap - aheadGap;
      out.push({ id, position: i + 1, gap, interval, lapsDown, lapsDownAhead });
      aheadGap = gap;
      aheadProgress = t.progress;
    });
    return out;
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
