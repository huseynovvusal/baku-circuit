import { it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { rollingSpeed, SpeedProfile } from '@/ai/SpeedProfile';
import { PitStops } from '@/game/PitStops';
import { RaceNeutral } from '@/game/RaceNeutral';
import type { Response } from '@/race/Neutralisation';
import { NO_STOPS } from '@/race/PitTypes';
import { RaceControl } from '@/race/RaceControl';
import { slotCentre, startGrid } from '@/race/StartGrid';
import { StartLights } from '@/race/StartLights';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { aidsFor } from '@/sim/DriverAids';
import { bakuTrack } from '@/world/baku';
import { overtakeLines } from '@/world/overtakeLines';
import { PitLane } from '@/world/PitLane';
import { TrackWalls } from '@/world/TrackWalls';
import { gameStyle } from './raceRun';

/**
 * Neutralisation probe, wired as the game does (src/game/Game.ts): standing start, pit lane, race control with
 * flags, a forced incident. Prints the track states, hits during the neutralisation, the running order when it
 * started and at the restart, penalties. Run with
 *   TYPE=sc AT=2600 TIME=150 CARS=10 LAPS=5 npx vitest run --config tools/ai/vitest.config.ts tools/ai/neutral.test.ts
 * SLOW=<grid place>:<pace> makes one car slow (for lapped cars at the restart).
 */
const env = (key: string, fallback: number): number => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && process.env[key] !== undefined ? v : fallback;
};
const PLAYER_PLACE = 4;

it('race with a forced incident', { timeout: 600000 }, () => {
  const n = env('CARS', 10);
  const laps = env('LAPS', 5);
  const type = (process.env.TYPE ?? 'sc') as Response;
  const track = bakuTrack;
  const lane = new PitLane(track);
  const profile = new SpeedProfile(track, FORMULA_SPEC);
  const sim = new Simulation(track, new WallCollider(new TrackWalls(track, lane).segments));
  // the game's aids: Straight Mode and Overtake Mode, switched off by race control while neutralised
  sim.aids = aidsFor(track, overtakeLines(track), true);
  const grid = startGrid(n);
  const place = Math.min(PLAYER_PLACE, n - 1);
  const places = [place, ...grid.map((_, i) => i).filter((i) => i !== place)];
  const aware: typeof sim.cars = [];
  const drivers = places.map((p) => {
    const slot = grid[p] ?? { back: 0, offset: 0 };
    sim.addCar(FORMULA_SPEC, slotCentre(slot, FORMULA_SPEC.length), slot.offset);
    // SLOW=<grid place>:<pace>: one slow car (lapped cars in the queue at a late red flag)
    const [slowPlace, slowPace] = (process.env.SLOW ?? '').split(':').map(Number);
    const base = p === place ? { pace: 1, line: 0 } : gameStyle(p);
    const style = p === slowPlace && slowPace !== undefined ? { ...base, pace: slowPace } : base;
    return new RaceDriver(track, profile, aware, style, SIM_DT);
  });
  aware.push(...sim.cars);
  // ROLL=1: the game's start without lights (`at=0&lights=0`): rolling at 0.9 of the profile
  if (process.env.ROLL)
    for (const car of sim.cars) {
      const v = 0.9 * rollingSpeed(profile, car.lapDistance);
      car.vx = Math.cos(car.heading) * v;
      car.vy = Math.sin(car.heading) * v;
      car.forwardSpeed = v;
    }
  let pits: PitStops | null = null;
  const race = new RaceControl(
    {
      laps,
      trackLength: track.length,
      lineAt: 0,
      dt: SIM_DT,
      lights: process.env.ROLL ? null : new StartLights(1, SIM_DT),
      neutral: {
        track,
        lane,
        pace: (d) => profile.at(d),
        pitPosition: (id) => pits?.control.positionOf(id) ?? null,
        forced: { at: env('AT', 2600), time: env('TIME', 150), type },
      },
    },
    sim.cars,
    0,
  );
  pits = new PitStops({
    lane,
    track,
    profile,
    cars: sim.cars,
    dt: SIM_DT,
    race: {
      standingOf: (id) => race.standingOf(id),
      addPenalty: (id, s, reason) => {
        race.addPenalty(id, s, reason);
      },
      servePenalty: (id, s) => race.servePenalty(id, s),
      retire: (id) => {
        race.retire(id);
      },
      lapsDone: (id) => race.standingOf(id)?.laps ?? 0,
      raceLaps: race.laps,
    },
    strategy: NO_STOPS,
    human: null,
  });
  const neutral = new RaceNeutral({
    race,
    track,
    cars: sim.cars,
    aware,
    pits,
    lane,
    dt: SIM_DT,
    aids: () => sim.aids,
  });
  for (const d of drivers) d.rules = neutral.rules;
  const stack = drivers.map((d) => neutral.wrap((pits as PitStops).wrap(d)));

  const held: CarInput = { steer: 0, throttle: 0, brake: 0 };
  const inputs: CarInput[] = [];
  const maxTicks = Math.round((laps * 200 + 600) / SIM_DT);
  const log: string[] = [];
  const hits: string[] = [];
  let neutralFrom: number | null = null;
  let neutralTo: number | null = null;
  let orderAtStart: number[] = [];
  let orderAtRestart: number[] = [];
  let scMax = 0;
  let queueMax = 0;
  let linedUp = false;
  const yielded = new Set<number>();
  const order = (): number[] => race.standings().map((s) => s.carId);
  while (race.phase !== 'classified' && sim.tick < maxTicks) {
    const hold = race.holding(sim.tick);
    sim.cars.forEach((car, i) => {
      const d = stack[i];
      if (!d) return;
      const input = race.limit(car, (pits as PitStops).input(car, d.control(car)));
      inputs[i] = hold ? held : input;
    });
    const simEvents = sim.step(inputs);
    const flags = race.flags;
    const neutralNow = flags !== null && flags.state !== 'green';
    for (const e of simEvents) {
      if (e.impact < 2) continue;
      const car = sim.cars[e.carId];
      const inN = neutralFrom !== null && neutralTo === null;
      hits.push(
        `  ${sim.time.toFixed(1)}s ${e.type} car ${String(e.carId)}${e.type === 'carHit' ? `/${String(e.otherId)}` : ''} ${e.impact.toFixed(1)} m/s lap ${car ? car.lapDistance.toFixed(0) : ''} ${inN ? 'NEUTRAL' : ''}`,
      );
    }
    const raceEvents = race.step(sim.cars, sim.tick, simEvents);
    pits.afterStep(sim.cars, inputs, sim.tick, raceEvents);
    pits.drain();
    neutral.afterStep(raceEvents);
    for (const e of raceEvents) {
      if (e.type === 'trackState') {
        log.push(
          `  ${sim.time.toFixed(1)}s ${e.state}${e.resumption ? ' (resumption)' : ''} leader lap ${String(race.leaderLap)} aids ot=${String(sim.aids.overtake)} sm=${String(sim.aids.straight)}`,
        );
        if (e.state !== 'green' && neutralFrom === null) {
          neutralFrom = sim.tick;
          orderAtStart = order();
        }
        if (e.state === 'green' && neutralFrom !== null && neutralTo === null) {
          neutralTo = sim.tick;
          orderAtRestart = order();
        }
      } else if (e.type === 'penalty' || e.type === 'incident' || e.type === 'unlap')
        log.push(`  ${sim.time.toFixed(1)}s ${JSON.stringify(e)}`);
    }
    // a standing restart: the grid order (race order) against the road order, and who makes way
    if (race.liningUp && !linedUp) {
      linedUp = true;
      const grid = [...sim.cars]
        .map((c) => ({ id: c.id, place: race.restartPlace(c.id) ?? 99 }))
        .sort((a, b) => a.place - b.place)
        .map(({ id }) => `${String(id)}(${String(race.standingOf(id)?.laps ?? 0)})`);
      const road = [...sim.cars].sort(
        (a, b) => (race.progressOf(b.id) % track.length) - (race.progressOf(a.id) % track.length),
      );
      log.push(`  ${sim.time.toFixed(1)}s restart grid ${grid.join(' ')}`);
      log.push(`  ${sim.time.toFixed(1)}s road order   ${road.map((c) => String(c.id)).join(' ')}`);
    }
    for (const c of sim.cars)
      if (race.mustYield(c.id) && !yielded.has(c.id)) {
        yielded.add(c.id);
        log.push(
          `  ${sim.time.toFixed(1)}s car ${String(c.id)} makes way at lap metre ${c.lapDistance.toFixed(0)}`,
        );
      }
    if (race.lastRestart && race.lastRestart.tick === sim.tick)
      log.push(`  ${sim.time.toFixed(1)}s restart (${race.lastRestart.kind})`);
    const sc = flags?.safetyCar;
    if (sc?.place === 'track') scMax = Math.max(scMax, sc.speed);
    if (neutralNow && flags)
      queueMax = Math.max(queueMax, sim.cars.filter((c) => flags.queued(c.id)).length);
    const every = Math.round(env('EVERY', 5) / SIM_DT);
    if (process.env.TRACE && sim.tick % every === 0 && neutralNow && flags) {
      const L = track.length;
      const parts = sim.cars.map((c) => {
        const pos = pits?.control.positionOf(c.id);
        return `${String(c.id)}:${c.lapDistance.toFixed(0)}${pos ? `p${pos.s.toFixed(0)}` : ''}/${c.speed.toFixed(0)}${flags.queued(c.id) ? 'q' : ''}`;
      });
      log.push(
        `   t${sim.time.toFixed(0)} ${flags.state} sc ${sc?.place ?? ''} ${sc ? (sc.place === 'track' ? sc.d : sc.s).toFixed(0) : ''}/${sc?.speed.toFixed(0) ?? ''} ${parts.join(' ')} L${String(L)}`,
      );
    }
  }
  const res = race.provisional();
  console.log(
    [
      `${type.toUpperCase()} at lap metre ${String(env('AT', 2600))}, ${String(env('TIME', 150))} s, ${String(n)} cars, ${String(laps)} laps, ended ${sim.time.toFixed(0)} s (${race.phase})`,
      'Track states and race control:',
      ...log,
      `Hits (>= 2 m/s): ${String(hits.length)}`,
      ...hits.slice(0, 40),
      `Order at neutralisation: ${orderAtStart.join(' ')}`,
      `Order at the restart:    ${orderAtRestart.join(' ')}`,
      `Safety car top speed ${(scMax * 3.6).toFixed(0)} km/h, most cars queued ${String(queueMax)}`,
      `Fastest lap: ${race.fastestLap ? `${String(race.fastestLap.carId)} ${race.fastestLap.time.toFixed(3)} s` : '-'}; neutral laps by car: ${sim.cars.map((c) => `${String(c.id)}:${race.neutralLaps(c.id).join(',')}`).join(' ')}`,
      `Result: ${res.map((r) => `${String(r.carId)}${r.penalty > 0 ? `(+${String(r.penalty)})` : ''}`).join(' ')}`,
    ].join('\n'),
  );
});
