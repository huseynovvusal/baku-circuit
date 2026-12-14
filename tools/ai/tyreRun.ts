import { RaceDriver } from '@/ai/RaceDriver';
import { rollingSpeed, SpeedProfile } from '@/ai/SpeedProfile';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import {
  fitTyres,
  TYRES_ON,
  worstWear,
  type Compound,
  type TyreSettings,
} from '@/sim/Tyres';
import { WallCollider } from '@/sim/WallCollider';
import type { Track } from '@/world/track';
import { TrackWalls } from '@/world/TrackWalls';

/** One lap of a stint. */
export interface StintLap {
  readonly time: number;
  /** most worn corner at the line, 0..1 */
  readonly wear: number;
  /** mean, lowest and highest corner temperature over the lap, degrees C */
  readonly temp: number;
  readonly tempMin: number;
  readonly tempMax: number;
  /** mean car grip over the lap */
  readonly grip: number;
  /** wall hits over 3 m/s on the lap */
  readonly hits: number;
  /** per corner at the line (FL, FR, RL, RR) */
  readonly wears: readonly number[];
  readonly temps: readonly number[];
}

/**
 * One car alone on a stint: the race AI at full pace on a fresh set (from the blankets), rolling start at
 * `startAt`, `laps` laps. Lap 1 is the out lap of a pit stop in all but the pit lane.
 */
export function runStint(
  track: Track,
  compound: Compound,
  laps: number,
  startAt: number,
  settings: TyreSettings = TYRES_ON,
): StintLap[] {
  const sim = new Simulation(track, new WallCollider(new TrackWalls(track).segments), settings);
  const profile = new SpeedProfile(track, FORMULA_SPEC);
  const car = sim.addCar(FORMULA_SPEC, startAt);
  fitTyres(car.tyres, compound);
  const v = 0.9 * rollingSpeed(profile, car.lapDistance);
  car.vx = Math.cos(car.heading) * v;
  car.vy = Math.sin(car.heading) * v;
  car.forwardSpeed = car.tyres.lastForward = v;
  const driver = new RaceDriver(track, profile, sim.cars, { pace: 1, line: 0 }, SIM_DT);
  const out: StintLap[] = [];
  let progress = 0;
  let last = car.lapDistance;
  let start = 0;
  let temp = 0;
  let tMin = Infinity;
  let tMax = -Infinity;
  let grip = 0;
  let n = 0;
  let hits = 0;
  while (out.length < laps && sim.time < laps * 300) {
    for (const e of sim.step([driver.control(car)])) if (e.impact > 3) hits++;
    let step = car.lapDistance - last;
    if (step < -track.length / 2) step += track.length;
    last = car.lapDistance;
    progress += step;
    const mean = car.tyres.temp.reduce((a, b) => a + b, 0) / 4;
    temp += mean;
    tMin = Math.min(tMin, ...car.tyres.temp);
    tMax = Math.max(tMax, ...car.tyres.temp);
    grip += car.tyres.grip;
    n++;
    if (progress >= (out.length + 1) * track.length) {
      out.push({
        time: sim.time - start,
        wear: worstWear(car.tyres),
        temp: temp / n,
        tempMin: tMin,
        tempMax: tMax,
        grip: grip / n,
        hits,
        wears: [...car.tyres.wear],
        temps: [...car.tyres.temp],
      });
      start = sim.time;
      temp = grip = n = hits = 0;
      tMin = Infinity;
      tMax = -Infinity;
    }
  }
  return out;
}
