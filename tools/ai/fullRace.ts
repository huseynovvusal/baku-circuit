import { FormationDriver } from '@/ai/FormationDriver';
import { RaceDriver, type DriverStyle } from '@/ai/RaceDriver';
import { rollingSpeed, SpeedProfile } from '@/ai/SpeedProfile';
import { startingCompound, Strategy } from '@/ai/Strategy';
import type { Driver } from '@/drivers/Driver';
import { PitStops } from '@/game/PitStops';
import { RaceNeutral } from '@/game/RaceNeutral';
import type { ForcedIncident, TrackState } from '@/race/Neutralisation';
import { fixedStops } from '@/race/PitTypes';
import { FORMATION_SPEED, RaceControl, type RaceEvent } from '@/race/RaceControl';
import { slotCentre, startGrid } from '@/race/StartGrid';
import { StartLights } from '@/race/StartLights';
import { TrackLimits } from '@/race/TrackLimits';
import { CompoundRule, compoundRuleApplies } from '@/race/TyreRule';
import { tyreSettings } from '@/race/TyreSetup';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { aidsFor } from '@/sim/DriverAids';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import { fitTyres } from '@/sim/Tyres';
import type { CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuCorners, bakuPitLane, bakuTrack, bakuWorld } from '@/world/baku';
import { overtakeLines } from '@/world/overtakeLines';
import { PitLane } from '@/world/PitLane';
import type { Track } from '@/world/track';
import { TrackDressing } from '@/world/TrackDressing';
import { TrackWalls } from '@/world/TrackWalls';

/**
 * A whole race wired as src/game/Game.ts wires it, without the DOM: the grid (the demo car fifth), the
 * formation lap and its drivers, start lights, track limits, tyres and the computer cars' strategy, pit
 * stops, Straight Mode and Overtake Mode, flags with forced incidents (safety car, red flag), the restart.
 * Every car is a computer driver; the demo car drives at full pace on the centre line.
 */
export interface FullRaceSetup {
  readonly cars: number;
  readonly laps: number;
  /** a formation lap before the lights (the game's `?formation=1`) */
  readonly formation?: boolean;
  /** no start sequence: the cars start rolling (the game's `lights=0`) */
  readonly rolling?: boolean;
  /** incidents set up in advance */
  readonly incidents?: readonly ForcedIncident[];
  /** every car boxes at the end of these laps (the game's `?box=`); left out: the tyre strategy */
  readonly boxLaps?: readonly number[];
  /** tyre wear multiplier (1 = the game's) */
  readonly wear?: number;
  readonly seed?: number;
  /** hits below this are not reported, m/s */
  readonly minImpact?: number;
  /** where the grid and the line stand, lap metres (the game's `?at=`; 0 = the real grid) */
  readonly startAt?: number;
  /** marshal posts, lap metres (the game's come from the track dressing); left out: one every 200 m */
  readonly posts?: readonly number[];
  /** stop after this many race seconds (left out: the end of the race) */
  readonly maxTime?: number;
  /** called after every simulation step with the cars' inputs of that step (probes) */
  readonly onStep?: (sim: Simulation, race: RaceControl, inputs: readonly CarInput[]) => void;
}

export interface FullRaceLog {
  /** wall and car hits over minImpact: time, what, lap metre, track state */
  readonly hits: string[];
  readonly penalties: string[];
  /** track states, formation, lights, stops, retirements */
  readonly log: string[];
  readonly result: string;
  readonly order: { readonly neutral: number[]; readonly restart: number[] }[];
  readonly gridReady: number | null;
  readonly time: number;
  readonly classified: boolean;
  readonly stops: number;
  /** every track state race control announced, with the race seconds */
  readonly states: readonly { readonly state: TrackState; readonly time: number }[];
  /** cars that touched the safety car (any impact) */
  readonly scContacts: readonly {
    readonly carId: number;
    readonly impact: number;
    readonly time: number;
  }[];
  /** car and wall hits over minImpact */
  readonly hitCount: number;
  /** race seconds the safety car first came onto the track (null: it never did) */
  readonly scTrackAt: number | null;
  /** car and wall hits over minImpact while the track was red, as race seconds */
  readonly redHits: readonly number[];
}

/** The marshal posts of the Baku track dressing (src/game/Scenery.ts), lap metres. */
export function bakuMarshalPosts(): number[] {
  const walls = new TrackWalls(bakuTrack, new PitLane(bakuTrack));
  const dressing = new TrackDressing(bakuTrack, walls, bakuWorld, {
    corners: bakuCorners,
    pitLane: bakuPitLane,
  });
  return dressing.placements
    .filter((p) => p.kind === 'marshalPost')
    .map((p) => bakuTrack.locate(p.x, p.y).d)
    .sort((a, b) => a - b);
}

/** Where the plain game URL puts the grid and the line on Baku: 320 m before the Maiden Tower (gameScene.ts). */
export const BAKU_TOWER_START = bakuTrack.locate(-491, 317).d - 320;

const PLAYER_PLACE = 4;

function styleOf(i: number): DriverStyle {
  return { pace: 0.9 + ((i * 7) % 10) * 0.009, line: ((i * 5) % 7) * 0.5 - 1.5 };
}

export function runFullRace(track: Track, setup: FullRaceSetup): FullRaceLog {
  const lane = new PitLane(track);
  const profile = new SpeedProfile(track, FORMULA_SPEC);
  const sim = new Simulation(track, new WallCollider(new TrackWalls(track, lane).segments));
  const n = setup.cars;
  const startAt = setup.startAt ?? 0;
  const grid = startGrid(n);
  const place = Math.min(PLAYER_PLACE, n - 1);
  const places = [place, ...grid.map((_, i) => i).filter((i) => i !== place)];
  const aware: typeof sim.cars = [];
  const drivers: Driver[] = places.map((p) => {
    const slot = grid[p] ?? { back: 0, offset: 0 };
    sim.addCar(FORMULA_SPEC, startAt + slotCentre(slot, FORMULA_SPEC.length), slot.offset);
    const style = p === place ? { pace: 1, line: 0 } : styleOf(p);
    return new RaceDriver(track, profile, aware, style, SIM_DT);
  });
  const racers = drivers.filter((d): d is RaceDriver => d instanceof RaceDriver);
  aware.push(...sim.cars);
  const rolling = setup.rolling === true;
  if (rolling)
    for (const car of sim.cars) {
      const v = 0.9 * rollingSpeed(profile, car.lapDistance);
      car.vx = Math.cos(car.heading) * v;
      car.vy = Math.sin(car.heading) * v;
      car.forwardSpeed = v;
    }
  let pits: PitStops | null = null;
  const race = new RaceControl(
    {
      laps: setup.laps,
      trackLength: track.length,
      lineAt: startAt,
      dt: SIM_DT,
      lights: rolling ? null : new StartLights(setup.seed ?? 1, SIM_DT),
      formation: setup.formation === true && !rolling,
      limits: TrackLimits.forTrack(track),
      neutral: {
        track,
        lane,
        pace: (d) => profile.at(d),
        pitPosition: (id) => pits?.control.positionOf(id) ?? null,
        forced: setup.incidents ?? null,
        ...(setup.posts ? { posts: setup.posts } : {}),
      },
    },
    sim.cars,
    0,
  );
  const remaining = (c: (typeof sim.cars)[number]): number | null => race.formationRemaining(c.id);
  const formation = race.forming
    ? sim.cars.map(
        (car, i) =>
          new FormationDriver(
            track,
            profile,
            sim.cars[places.indexOf((places[i] ?? i) - 1)] ?? null,
            { offset: grid[places[i] ?? i]?.offset ?? 0, remaining },
            FORMATION_SPEED,
            car.spec,
            sim.cars,
          ),
      )
    : null;
  sim.tyres = tyreSettings(setup.wear ?? 1);
  sim.aids = aidsFor(track, overtakeLines(track), true);
  sim.cars.forEach((car, i) => {
    fitTyres(car.tyres, startingCompound(places[i] ?? i, n));
  });
  const strategy = new Strategy(
    {
      laps: setup.laps,
      lapLength: track.length,
      wearScale: sim.tyres.wearScale,
      twoCompound: compoundRuleApplies(setup.laps),
    },
    (i) => sim.cars[i]?.tyres,
  );
  const compoundRule = new CompoundRule(compoundRuleApplies(setup.laps));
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
    strategy: setup.boxLaps ? fixedStops(setup.boxLaps) : strategy,
    human: null,
  });
  const pitStops = pits;
  const stack: Driver[] = drivers.map((d) => pitStops.wrap(d));
  const neutral = new RaceNeutral({
    race,
    track,
    cars: sim.cars,
    aware,
    pits: pitStops,
    lane,
    strategy: setup.boxLaps ? null : strategy,
    dt: SIM_DT,
    aids: () => sim.aids,
  });
  for (const d of racers) d.rules = neutral.rules;
  stack.forEach((d, i) => (stack[i] = neutral.wrap(d)));

  const held: CarInput = { steer: 0, throttle: 0, brake: 0 };
  const inputs: CarInput[] = [];
  const minImpact = setup.minImpact ?? 2;
  const hits: string[] = [];
  const penalties: string[] = [];
  const log: string[] = [];
  const orders: { neutral: number[]; restart: number[] }[] = [];
  const states: { state: TrackState; time: number }[] = [];
  const scContacts: { carId: number; impact: number; time: number }[] = [];
  let scTrackAt: number | null = null;
  const redHits: number[] = [];
  let gridReady: number | null = null;
  let stops = 0;
  const order = (): number[] => race.standings().map((s) => s.carId);
  const maxTicks = Math.round((setup.maxTime ?? setup.laps * 200 + 900) / SIM_DT);
  const t = (): string => `${sim.time.toFixed(1)}s`;
  let scPlace = 'garage';
  let liningUp = false;
  const lineErr: number[] = [];
  let leaderQueued = false;
  while (race.phase !== 'classified' && sim.tick < maxTicks) {
    const hold = race.holding(sim.tick);
    const forming = formation !== null && race.forming && !hold;
    sim.cars.forEach((car, i) => {
      const raw = forming ? formation[i]?.control(car) : stack[i]?.control(car);
      if (!raw) return;
      const input = forming ? race.limit(car, raw) : raw;
      const pitted = !forming && !hold ? pitStops.input(car, input) : input;
      inputs[i] = hold ? held : race.limit(car, pitted);
    });
    const simEvents = sim.step(inputs);
    setup.onStep?.(sim, race, inputs);
    const trace = Number(process.env.TRACE_CAR ?? -1);
    const tc = sim.cars[trace];
    if (
      tc &&
      sim.tick % 30 === 0 &&
      sim.time >= Number(process.env.TRACE_FROM ?? 0) &&
      sim.time <= Number(process.env.TRACE_TO ?? 1e9)
    )
      log.push(
        `${t()} car ${String(trace)} d ${tc.lapDistance.toFixed(1)} off ${tc.trackOffset.toFixed(2)} v ${tc.speed.toFixed(1)} prof ${profile.at(tc.lapDistance).toFixed(1)} grip ${tc.tyres.grip.toFixed(3)} in ${JSON.stringify(inputs[trace])}`,
      );
    if (
      process.env.TRACE_PIT &&
      sim.tick % 30 === 0 &&
      sim.time >= Number(process.env.TRACE_FROM ?? 0) &&
      sim.time <= Number(process.env.TRACE_TO ?? 1e9)
    )
      log.push(
        `${t()} pit sc ${race.flags?.safetyCar?.place ?? '-'} s=${race.flags?.safetyCar?.s.toFixed(1) ?? '-'} v=${race.flags?.safetyCar?.speed.toFixed(1) ?? '-'} | ` +
          process.env.TRACE_PIT.split(',')
            .map((k) => {
              const id = Number(k);
              const c = sim.cars[id];
              const pos = pitStops.control.positionOf(id);
              return `${k}:${pitStops.control.phaseOf(id) ?? '-'} s=${pos ? pos.s.toFixed(1) : '-'} lat=${pos && 'lateral' in pos ? String((pos as { lateral: number }).lateral.toFixed(1)) : ''} v=${c ? c.speed.toFixed(1) : ''} in=${JSON.stringify(inputs[id])}`;
            })
            .join(' | '),
      );
    // TRACE_CARS=<id>,<id>: lap metre, offset, speed, pedals and the car owed a place, every 0.25 s
    if (
      process.env.TRACE_CARS &&
      sim.tick % 30 === 0 &&
      sim.time >= Number(process.env.TRACE_FROM ?? 0) &&
      sim.time <= Number(process.env.TRACE_TO ?? 1e9)
    )
      log.push(
        `${t()} cars ` +
          process.env.TRACE_CARS.split(',')
            .map((k) => {
              const c = sim.cars[Number(k)];
              const i = inputs[Number(k)];
              const owes = race.flags?.owes(Number(k)) ?? null;
              return c
                ? `${k}:${c.lapDistance.toFixed(1)}/${c.trackOffset.toFixed(1)}/${c.speed.toFixed(1)} t${(i?.throttle ?? 0).toFixed(2)} b${(i?.brake ?? 0).toFixed(2)}${owes === null ? '' : ` owes${String(owes)}`}${race.flags?.mayPass(Number(k)) === false ? '' : ' P'}`
                : k;
            })
            .join(' | '),
      );
    const state = race.flags?.state ?? 'green';
    for (const e of simEvents) {
      if (e.impact < minImpact) continue;
      const car = sim.cars[e.carId];
      const pos = pitStops.control.positionOf(e.carId);
      if (state === 'red') redHits.push(sim.time);
      hits.push(
        `${t()} ${e.type} car ${String(e.carId)}${e.type === 'carHit' ? `/${String(e.otherId)}` : ''} ${e.impact.toFixed(1)} m/s at ${car ? car.lapDistance.toFixed(0) : '?'} m${pos ? ` (pit lane ${pos.s.toFixed(0)})` : ''} [${race.phase} ${state}${race.flags?.resuming ? ' restart' : ''}]`,
      );
    }
    const events: RaceEvent[] = race.step(sim.cars, sim.tick, simEvents);
    neutral.afterStep(events);
    for (const c of neutral.contacts) scContacts.push({ ...c, time: sim.time });
    for (const c of neutral.contacts)
      if (c.impact >= minImpact)
        hits.push(`${t()} safety car touched by car ${String(c.carId)} ${c.impact.toFixed(1)} m/s`);
    if (race.liningUp !== liningUp) {
      liningUp = race.liningUp;
      log.push(
        liningUp
          ? `${t()} lining up for the standing restart: ${sim.cars.map((c) => `${String(c.id)}@${String(race.restartPlace(c.id))}`).join(' ')}`
          : `${t()} restart grid stands, box errors ${lineErr.map((e) => e.toFixed(2)).join(' ')}`,
      );
    }
    if (liningUp && process.env.TRACE_LINE && sim.tick % 60 === 0)
      log.push(
        `${t()} line ` +
          sim.cars
            .map(
              (c) =>
                `${String(c.id)}:${c.lapDistance.toFixed(0)}/${c.trackOffset.toFixed(1)}/${c.speed.toFixed(0)}/${(race.formationRemaining(c.id) ?? NaN).toFixed(0)}${pitStops.control.positionOf(c.id) ? 'P' : ''}`,
            )
            .join(' '),
      );
    if (liningUp) sim.cars.forEach((c, i) => (lineErr[i] = race.formationRemaining(c.id) ?? NaN));
    const scNow = race.flags?.safetyCar ?? null;
    if (scNow && scNow.place !== scPlace) {
      scPlace = scNow.place;
      if (scPlace === 'track') scTrackAt ??= sim.time;
      log.push(`${t()} safety car ${scPlace}`);
    }
    const leadId = race.provisional()[0]?.carId;
    if (
      process.env.TRACE_SC &&
      scNow &&
      (scNow.place === 'track' || process.env.TRACE_SC === '2') &&
      sim.tick % 600 === 0
    ) {
      const f = race.flags;
      log.push(
        `${t()} sc d ${scNow.d.toFixed(0)} v ${scNow.speed.toFixed(1)} lead ${String(leadId)} | ` +
          sim.cars
            .map(
              (c) =>
                `${String(c.id)}:${c.lapDistance.toFixed(0)}${f?.queued(c.id) ? 'q' : ''}${f?.unlapping(c.id) ? 'u' : ''}`,
            )
            .join(' '),
      );
    }
    const leadQueued = leadId !== undefined && (race.flags?.queued(leadId) ?? false);
    if (leadQueued !== leaderQueued) {
      leaderQueued = leadQueued;
      if (leadQueued) log.push(`${t()} leader ${String(leadId)} behind the safety car`);
    }
    compoundRule.observe(events, sim.cars, race);
    pitStops.afterStep(sim.cars, inputs, sim.tick, events);
    for (const e of pitStops.drain()) {
      const car = sim.cars[e.carId];
      if (e.type === 'pitStop') {
        stops++;
        if (e.compound && car) fitTyres(car.tyres, e.compound);
        log.push(`${t()} stop car ${String(e.carId)} ${e.compound ?? 'stop-go'}`);
      }
    }
    for (const e of events) {
      if (e.type === 'trackState') {
        states.push({ state: e.state, time: sim.time });
        log.push(
          `${t()} ${e.state}${e.resumption ? ' (resumption)' : ''} leader lap ${String(race.leaderLap)}`,
        );
        if (e.state !== 'green' && (orders.at(-1)?.restart.length ?? 1) > 0)
          orders.push({ neutral: order(), restart: [] });
        const last = orders.at(-1);
        if (e.state === 'green' && last && last.restart.length === 0) last.restart = order();
      } else if (e.type === 'penalty') {
        penalties.push(`${t()} car ${String(e.carId)} +${String(e.seconds)} s ${e.reason}`);
      } else if (e.type === 'gridReady') {
        gridReady = sim.time;
        log.push(`${t()} gridReady`);
      } else if (
        e.type === 'lightsOut' ||
        e.type === 'formation' ||
        e.type === 'retired' ||
        e.type === 'chequered'
      )
        log.push(`${t()} ${JSON.stringify(e)}`);
    }
  }
  const res = race.provisional();
  return {
    hits,
    penalties,
    log,
    result: res
      .map((r) => `${String(r.carId)}${r.penalty > 0 ? `(+${String(r.penalty)})` : ''}`)
      .join(' '),
    order: orders,
    gridReady,
    time: sim.time,
    classified: race.phase === 'classified',
    stops,
    states,
    scContacts,
    hitCount: hits.length,
    scTrackAt,
    redHits,
  };
}
