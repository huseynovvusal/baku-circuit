import { it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { startingCompound, Strategy } from '@/ai/Strategy';
import { PitStops } from '@/game/PitStops';
import { RaceControl } from '@/race/RaceControl';
import { lapsForShare } from '@/race/raceDistance';
import { slotCentre, startGrid } from '@/race/StartGrid';
import { StartLights } from '@/race/StartLights';
import { TrackLimits } from '@/race/TrackLimits';
import { CompoundRule } from '@/race/TyreRule';
import { tyreSettings } from '@/race/TyreSetup';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import { fitTyres, tyreAge, worstWear, type Compound } from '@/sim/Tyres';
import type { CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { PitLane } from '@/world/PitLane';
import { TrackWalls } from '@/world/TrackWalls';
import { gameStyle } from './raceRun';

/**
 * Race probe with tyres and pit stops as the game wires them (src/game/Game.ts): a standing start, the tyre
 * strategy, the two-compound rule, the pit lane rules. Prints every stop (lap, compounds, lane time, time
 * lost against the car's own laps without a stop over the same stretch), wall and car hits, the result. Run with
 *   CARS=10 DIST=25 npx vitest run --config tools/ai/vitest.config.ts tools/ai/racePits.test.ts
 * (LAPS=<n> instead of DIST, WEAR=<x> wear multiplier, RULE=0 without the two-compound rule).
 */
const env = (key: string, fallback: number): number => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && process.env[key] !== undefined ? v : fallback;
};

/** The time lost to a stop is measured from this lap metre (before the lane) to this one (after it). */
const LOSS_FROM = 5350;
const LOSS_TO = 750;
const PLAYER_PLACE = 4;

it('race with tyres and pit stops', () => {
  const n = env('CARS', 10);
  const laps = process.env.LAPS ? env('LAPS', 13) : lapsForShare(env('DIST', 25));
  const minImpact = env('MIN', 3);
  const track = bakuTrack;
  const lane = new PitLane(track);
  const profile = new SpeedProfile(track, FORMULA_SPEC);
  const sim = new Simulation(track, new WallCollider(new TrackWalls(track, lane).segments));
  const grid = startGrid(n);
  const place = Math.min(PLAYER_PLACE, n - 1);
  const places = [place, ...grid.map((_, i) => i).filter((i) => i !== place)];
  const drivers = places.map((p) => {
    const slot = grid[p] ?? { back: 0, offset: 0 };
    sim.addCar(FORMULA_SPEC, slotCentre(slot, FORMULA_SPEC.length), slot.offset);
    const style = p === place ? { pace: 1, line: 0 } : gameStyle(p);
    return new RaceDriver(track, profile, sim.cars, style, SIM_DT);
  });
  const race = new RaceControl(
    {
      laps,
      trackLength: track.length,
      lineAt: 0,
      dt: SIM_DT,
      lights: new StartLights(1, SIM_DT),
      limits: TrackLimits.forTrack(track),
    },
    sim.cars,
    0,
  );
  sim.tyres = tyreSettings(laps, env('WEAR', 1));
  sim.cars.forEach((car, i) => {
    fitTyres(car.tyres, startingCompound(places[i] ?? i, n));
  });
  const rule = env('RULE', 1) !== 0;
  const strategy = new Strategy(
    { laps, lapLength: track.length, wearScale: sim.tyres.wearScale, twoCompound: rule },
    (i) => sim.cars[i]?.tyres,
  );
  const compoundRule = new CompoundRule(rule);
  const pits = new PitStops({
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
    strategy,
    human: null,
  });
  const wrapped = drivers.map((d) => pits.wrap(d));

  interface Stop {
    car: number;
    lap: number;
    from: Compound;
    to: Compound | null;
    /** worst corner wear and laps on the set when it came off */
    wear: number;
    age: number;
    lane: number;
    loss: number | null;
    t: number;
  }
  const stops: Stop[] = [];
  const startSet: Compound[] = sim.cars.map((c) => c.tyres.compound);
  // stretch timer: time from LOSS_FROM to LOSS_TO, flagged when the car stopped in between
  const stretch = sim.cars.map(() => ({ from: -1, stopped: false }));
  const clean: number[][] = sim.cars.map(() => []);
  const pitted: { car: number; time: number; stop: Stop | undefined }[] = [];
  const last = sim.cars.map((c) => c.lapDistance);
  const crossed = (a: number, b: number, at: number): boolean => {
    const L = track.length;
    const moved = (((b - a) % L) + L) % L;
    const to = (((at - a) % L) + L) % L;
    return moved < L / 2 && to > 0 && to <= moved;
  };
  const hits = { wall: 0, car: 0, laneWall: 0, laneCar: 0 };
  const hitLines: string[] = [];
  const near = (x: number, y: number): boolean => {
    const at = lane.locate(x, y);
    return (
      at.s > -60 && at.s < lane.length + 60 && Math.abs(at.lateral) < lane.halfWidthAt(at.s) + 3
    );
  };
  const held: CarInput = { steer: 0, throttle: 0, brake: 0 };
  const inputs: CarInput[] = [];
  const maxTicks = Math.round((laps * 140 + 120) / SIM_DT);
  let otherPit = '';
  while (race.phase !== 'classified' && sim.tick < maxTicks) {
    const hold = race.holding(sim.tick);
    sim.cars.forEach((car, i) => {
      const d = wrapped[i];
      if (!d) return;
      const input = d.control(car);
      inputs[i] = hold ? held : pits.input(car, input);
    });
    for (const e of sim.step(inputs)) {
      if (e.impact < minImpact) continue;
      const car = sim.cars[e.carId];
      const inLane = car ? near(car.x, car.y) : false;
      if (e.type === 'wallHit') hits[inLane ? 'laneWall' : 'wall']++;
      else hits[inLane ? 'laneCar' : 'car']++;
      hitLines.push(
        `  ${sim.time.toFixed(1)}s ${e.type} car ${String(e.carId)}${e.type === 'carHit' ? `/${String(e.otherId)}` : ''} ${e.impact.toFixed(1)} m/s lap ${car ? car.lapDistance.toFixed(0) : ''}${inLane ? ' LANE' : ''}`,
      );
    }
    const raceEvents = race.step(sim.cars, sim.tick);
    compoundRule.observe(raceEvents, sim.cars, race);
    for (const e of raceEvents)
      if (e.type === 'penalty')
        otherPit += `  ${sim.time.toFixed(1)}s penalty car ${String(e.carId)} +${String(e.seconds)} s ${e.reason}\n`;
    pits.afterStep(sim.cars, inputs, sim.tick, raceEvents);
    for (const e of pits.drain()) {
      const car = sim.cars[e.carId];
      if (!car) continue;
      if (e.type === 'pitStop') {
        stops.push({
          car: e.carId,
          lap: race.standingOf(e.carId)?.laps ?? 0,
          from: car.tyres.compound,
          to: e.compound,
          wear: worstWear(car.tyres),
          age: tyreAge(car.tyres, track.length),
          lane: 0,
          loss: null,
          t: sim.time,
        });
        if (e.compound) fitTyres(car.tyres, e.compound);
        const st = stretch[e.carId];
        if (st) st.stopped = true;
      } else if (e.type === 'pitExit') {
        const s = [...stops].reverse().find((x) => x.car === e.carId);
        if (s) s.lane = e.laneTime;
      } else if (e.type !== 'pitEntry' && e.type !== 'pitRelease')
        otherPit += `  ${sim.time.toFixed(1)}s ${e.type} car ${String(e.carId)}\n`;
    }
    sim.cars.forEach((car, i) => {
      const a = last[i] ?? car.lapDistance;
      const b = car.lapDistance;
      last[i] = b;
      const st = stretch[i];
      if (!st || race.holding(sim.tick)) return;
      if (crossed(a, b, LOSS_FROM)) {
        st.from = sim.time;
        st.stopped = false;
      } else if (crossed(a, b, LOSS_TO) && st.from >= 0) {
        const time = sim.time - st.from;
        if (st.stopped)
          pitted.push({ car: i, time, stop: [...stops].reverse().find((x) => x.car === i) });
        else clean[i]?.push(time);
        st.from = -1;
      }
    });
  }
  // loss: the stretch with the stop against the median of the car's own clean passes
  for (const p of pitted) {
    const own = [...(clean[p.car] ?? [])].sort((a, b) => a - b);
    const median = own[Math.floor(own.length / 2)];
    if (p.stop && median !== undefined) p.stop.loss = p.time - median;
  }
  const results = race.results ?? race.provisional();
  const row = (s: Stop): string =>
    `  car ${String(s.car).padStart(2)}  lap ${String(s.lap).padStart(2)}  ${s.from} (${s.age.toFixed(1)} laps, ${(100 * s.wear).toFixed(0)} %) -> ${s.to ?? '-'}  lane ${s.lane.toFixed(1)} s  loss ${s.loss === null ? '?' : s.loss.toFixed(1)} s`;
  const losses = stops.map((s) => s.loss).filter((l): l is number => l !== null);
  const mean = losses.reduce((a, b) => a + b, 0) / Math.max(1, losses.length);
  process.stdout.write(
    `\n== race: ${String(n)} cars, ${String(laps)} laps, wear x${sim.tyres.wearScale.toFixed(2)}, rule ${String(rule)}, ${sim.time.toFixed(0)} s ==\n` +
      `start sets: ${startSet.join(' ')}\n` +
      `stops (${String(stops.length)}):\n${stops.map(row).join('\n')}\n` +
      `pit loss mean ${mean.toFixed(1)} s, min ${Math.min(...losses).toFixed(1)}, max ${Math.max(...losses).toFixed(1)}\n` +
      `stops per car: ${sim.cars.map((c) => String(pits.control.stopsOf(c.id))).join(',')}\n` +
      `other pit / penalties:\n${otherPit}` +
      `hits >= ${String(minImpact)} m/s: track walls ${String(hits.wall)}, track cars ${String(hits.car)}, lane walls ${String(hits.laneWall)}, lane cars ${String(hits.laneCar)}\n${hitLines.join('\n')}\n` +
      `result: ${results.map((r) => `${String(r.carId)}${r.status === 'finished' ? '' : `(${r.status})`}`).join(' ')}\n` +
      `compound rule broken: ${compoundRule.broken.join(',') || 'none'}\n`,
  );
}, 1_800_000);
