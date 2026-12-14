import { AutoDriver } from '@/ai/AutoDriver';
import { RaceDriver, type DriverStyle } from '@/ai/RaceDriver';
import { rollingSpeed, SpeedProfile } from '@/ai/SpeedProfile';
import { slotCentre, startGrid } from '@/race/StartGrid';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import type { AidSettings } from '@/sim/DriverAids';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import { fitTyres, type Compound, type TyreSettings } from '@/sim/Tyres';
import type { CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import type { Track } from '@/world/track';
import { TrackWalls } from '@/world/TrackWalls';
import { ProbeWallCollider } from './probeWalls';

/** One contact worth looking at. */
export interface Hit {
  readonly kind: 'car' | 'wall';
  readonly t: number;
  /** lap metres of the first car involved */
  readonly d: number;
  readonly impact: number;
  readonly ids: readonly number[];
}

/** A position change between two cars by more than a car length. */
export interface Pass {
  readonly t: number;
  readonly d: number;
  readonly by: number;
  readonly of: number;
  /** the track was nearly straight there */
  readonly straight: boolean;
}

export interface RaceSetup {
  readonly cars: number;
  readonly laps: number;
  /** lap metres the painted grid is moved by, as the game's startAt (0 = the real grid) */
  readonly startAt: number;
  /** hits below this are not recorded, m/s */
  readonly minImpact?: number;
  /** stop here even if not every car has finished, seconds */
  readonly maxTime?: number;
  /** race with the probe copy of the wall collider that does not push cars through back-to-back walls */
  readonly fixedWalls?: boolean;
  /** start on the move at this share of the speed profile, as the game does without a grid start */
  readonly rolling?: number;
  /** race with tyre wear and temperature; `compounds[i]` is car i's starting set (medium when missing) */
  readonly tyres?: { readonly settings: TyreSettings; readonly compounds?: readonly Compound[] };
  /** 2026 driver aids (Straight Mode, battery, Overtake Mode); off when missing */
  readonly aids?: AidSettings;
  /** called after every step, for debugging */
  readonly onStep?: (
    sim: Simulation,
    inputs: readonly CarInput[],
    drivers: readonly RaceDriver[],
  ) => void;
}

export interface RaceResult {
  readonly hits: Hit[];
  readonly passes: Pass[];
  /** lap times per car, seconds; lap 1 includes the standing start */
  readonly lapTimes: number[][];
  /** car ids, leader first */
  readonly order: number[];
  /** seconds a car spent below 3 m/s after the first 8 s, worst car */
  readonly stuckTime: number;
  /** the most a car went backwards along the lap over one second, metres */
  readonly backwards: number;
  /** x, y, heading of every car at the end: equal for equal runs */
  readonly state: number[];
  readonly time: number;
}

/** Lap metres by which one car must get ahead of another to count as a pass. */
const PASS_MARGIN = 6;
/** The car the game gives the player sits fifth on the grid. */
const PLAYER_GRID_PLACE = 4;

/** The same spread of drivers the game uses (src/game/Game.ts styleOf). */
export function gameStyle(i: number): DriverStyle {
  return { pace: 0.9 + ((i * 7) % 10) * 0.009, line: ((i * 5) % 7) * 0.5 - 1.5 };
}

/**
 * Line the field up the way the game does and race it: every car is an AI driver, the one in the player's
 * place drives at full pace on the centre line like the demo autopilot.
 */
export function runRace(track: Track, setup: RaceSetup): RaceResult {
  const segments = new TrackWalls(track).segments;
  const walls = setup.fixedWalls
    ? (new ProbeWallCollider(segments) as unknown as WallCollider)
    : new WallCollider(segments);
  const sim = new Simulation(track, walls, setup.tyres?.settings, setup.aids);
  const profile = new SpeedProfile(track, FORMULA_SPEC);
  const grid = startGrid(setup.cars);
  const place = Math.min(PLAYER_GRID_PLACE, setup.cars - 1);
  const drivers: RaceDriver[] = [];
  // the same order as the game: the player's place first (car 0), then the rest of the grid
  const lineUp = [place, ...grid.map((_, i) => i).filter((i) => i !== place)];
  for (const i of lineUp) {
    const slot = grid[i];
    if (!slot) continue;
    sim.addCar(FORMULA_SPEC, setup.startAt + slotCentre(slot, FORMULA_SPEC.length), slot.offset);
    const style = i === place ? { pace: 1, line: 0 } : gameStyle(i);
    drivers.push(new RaceDriver(track, profile, sim.cars, style, SIM_DT));
  }

  if (setup.tyres)
    sim.cars.forEach((car, i) => {
      fitTyres(car.tyres, setup.tyres?.compounds?.[i] ?? 'medium');
    });
  if (setup.rolling !== undefined)
    for (const car of sim.cars) {
      const v = setup.rolling * rollingSpeed(profile, car.lapDistance);
      car.vx = Math.cos(car.heading) * v;
      car.vy = Math.sin(car.heading) * v;
      car.forwardSpeed = v;
    }
  const n = sim.cars.length;
  const minImpact = setup.minImpact ?? 3;
  const maxTime = setup.maxTime ?? setup.laps * 160;
  // distance along the lap from the front of the grid, counted on through the laps
  const progress = sim.cars.map((c) => {
    const d = track.wrap(c.lapDistance - setup.startAt);
    return d > track.length / 2 ? d - track.length : d;
  });
  const startProgress = [...progress];
  const last = sim.cars.map((c) => c.lapDistance);
  const lapStart = sim.cars.map(() => 0);
  const lapTimes: number[][] = sim.cars.map(() => []);
  const slow = sim.cars.map(() => 0);
  const history: number[][] = sim.cars.map(() => []);
  const hits: Hit[] = [];
  const passes: Pass[] = [];
  // pair order: +1 = i ahead of j, with the time it last flipped
  const ahead = new Map<number, number>();
  const inputs: CarInput[] = [];
  let backwards = 0;
  const perSecond = Math.round(1 / SIM_DT);
  const done = (): boolean => lapTimes.every((l) => l.length >= setup.laps);

  while (!done() && sim.time < maxTime) {
    sim.cars.forEach((car, i) => {
      const input = drivers[i]?.control(car);
      if (input) inputs[i] = input;
    });
    const events = sim.step(inputs);
    setup.onStep?.(sim, inputs, drivers);
    for (const e of events) {
      if (e.impact < minImpact) continue;
      const car = sim.cars[e.carId];
      hits.push({
        kind: e.type === 'carHit' ? 'car' : 'wall',
        t: sim.time,
        d: car ? car.lapDistance : 0,
        impact: e.impact,
        ids: e.type === 'carHit' ? [e.carId, e.otherId] : [e.carId],
      });
    }
    sim.cars.forEach((car, i) => {
      let step = car.lapDistance - (last[i] ?? 0);
      if (step < -track.length / 2) step += track.length;
      else if (step > track.length / 2) step -= track.length;
      last[i] = car.lapDistance;
      const p = (progress[i] ?? 0) + step;
      progress[i] = p;
      const laps = lapTimes[i];
      if (laps && p - (startProgress[i] ?? 0) >= (laps.length + 1) * track.length) {
        laps.push(sim.time - (lapStart[i] ?? 0));
        lapStart[i] = sim.time;
      }
      if (sim.time > 8 && car.speed < 3) slow[i] = (slow[i] ?? 0) + SIM_DT;
      if (sim.tick % perSecond === 0) {
        const h = history[i];
        if (h) {
          const before = h[h.length - 1];
          if (before !== undefined) backwards = Math.max(backwards, before - p);
          h.push(p);
        }
      }
    });
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        // a pass: the order of two cars changes by more than a car length either way
        const diff = (progress[i] ?? 0) - (progress[j] ?? 0);
        const key = i * 64 + j;
        const rec = ahead.get(key);
        if (rec === undefined) {
          ahead.set(key, diff >= 0 ? 1 : -1);
          continue;
        }
        if (Math.abs(diff) < PASS_MARGIN || diff > 0 === rec > 0) continue;
        ahead.set(key, -rec);
        const by = diff > 0 ? i : j;
        const car = sim.cars[by];
        const d = car ? track.wrap(car.lapDistance - 2 * car.speed) : 0;
        passes.push({ t: sim.time, d, by, of: by === i ? j : i, straight: profile.at(d) > 75 });
      }
  }
  const order = sim.cars.map((_, i) => i).sort((a, b) => (progress[b] ?? 0) - (progress[a] ?? 0));
  return {
    hits,
    passes,
    lapTimes,
    order,
    stuckTime: Math.max(...slow),
    backwards,
    state: sim.cars.flatMap((c) => [c.x, c.y, c.heading]),
    time: sim.time,
  };
}

/** Lap times of the plain autopilot alone on the track, from a standing start at `startAt`. */
export function soloLaps(track: Track, startAt: number, laps: number): number[] {
  const sim = new Simulation(track, new WallCollider(new TrackWalls(track).segments));
  const car = sim.addCar(FORMULA_SPEC, startAt);
  const driver = new AutoDriver(track, new SpeedProfile(track, FORMULA_SPEC));
  const times: number[] = [];
  let progress = 0;
  let last = car.lapDistance;
  let start = 0;
  while (times.length < laps && sim.time < laps * 200) {
    sim.step([driver.control(car)]);
    let step = car.lapDistance - last;
    if (step < -track.length / 2) step += track.length;
    last = car.lapDistance;
    progress += step;
    if (progress >= (times.length + 1) * track.length) {
      times.push(sim.time - start);
      start = sim.time;
    }
  }
  return times;
}

/** A short text summary for the probe and for test failures. */
export function describeRace(r: RaceResult, solo: readonly number[]): string {
  const lines: string[] = [];
  const f = (v: number, p = 1): string => v.toFixed(p);
  for (const h of r.hits)
    lines.push(
      `${h.kind} hit t=${f(h.t)} d=${f(h.d, 0)} impact=${f(h.impact)} ids=${h.ids.join(',')}`,
    );
  r.lapTimes.forEach((laps, i) => {
    lines.push(`car ${i}: ${laps.map((t) => f(t, 2)).join(' ')}`);
  });
  const flying = r.lapTimes.flatMap((l) => l.slice(1));
  const soloFlying = solo[1] ?? solo[0] ?? 0;
  const worstCar = Math.max(0, ...r.hits.filter((h) => h.kind === 'car').map((h) => h.impact));
  const worstWall = Math.max(0, ...r.hits.filter((h) => h.kind === 'wall').map((h) => h.impact));
  const straight = r.passes.filter((p) => p.straight).length;
  lines.push(`order: ${r.order.join(' ')}`);
  if (process.env.PASSES)
    for (const p of r.passes) lines.push(`pass t=${f(p.t)} d=${f(p.d, 0)} ${p.by} > ${p.of}`);
  lines.push(
    `passes ${r.passes.length} (straights ${straight}) at d ${r.passes.map((p) => f(p.d, 0)).join(' ')}`,
  );
  lines.push(
    `flying laps fastest ${f(Math.min(...flying), 2)} slowest ${f(Math.max(...flying), 2)}; solo ${solo.map((t) => f(t, 2)).join(' ')} (+${f((Math.max(...flying) / soloFlying - 1) * 100)} %)`,
  );
  lines.push(
    `worst car hit ${f(worstCar)} worst wall hit ${f(worstWall)} stuck ${f(r.stuckTime)} s backwards ${f(r.backwards)} m time ${f(r.time)}`,
  );
  return lines.join('\n');
}
