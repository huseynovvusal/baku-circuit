import { describe, expect, it } from 'vitest';
import { AutoDriver } from '@/ai/AutoDriver';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { AIDS_OFF, aidsFor, type AidSettings } from '@/sim/DriverAids';
import {
  BATTERY,
  bookEnergy,
  EnergyState,
  ersAvailable,
  ersDraw,
  ersTaper,
  ERS_POWER,
  harvestAllowance,
  ICE_POWER,
  LAP_HARVEST,
  newLap,
  OVERTAKE_HARVEST,
  powerFactorFor,
} from '@/sim/Energy';
import { crossing, judgeDetection, OvertakeState, OVERTAKE_GAP } from '@/sim/OvertakeMode';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import {
  findStraightZones,
  flapDragFactor,
  FlapState,
  inZone,
  STRAIGHT_DRAG,
  stepFlaps,
} from '@/sim/StraightMode';
import { NO_INPUT } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { overtakeLamp } from '@/ui/EnergyPanel';
import { bakuTrack } from '@/world/baku';
import { overtakeLines } from '@/world/overtakeLines';
import { TrackWalls } from '@/world/TrackWalls';

const KMH = 1 / 3.6;

describe('Straight Mode zones', () => {
  it('finds the two Baku straights the 2026 rules mark: T2 to T3 and T19 exit through the line to T1', () => {
    const zones = findStraightZones(bakuTrack);
    expect(zones).toHaveLength(2);
    const [a, b] = zones;
    // report: ~620 to ~1330 and ~4660 through the line to ~120 (game lap metres)
    expect(a?.from).toBeGreaterThan(580);
    expect(a?.from).toBeLessThan(660);
    expect(a?.to).toBeGreaterThan(1280);
    expect(a?.to).toBeLessThan(1360);
    expect(b?.from).toBeGreaterThan(4600);
    expect(b?.from).toBeLessThan(4700);
    expect(b?.to).toBeGreaterThan(60);
    expect(b?.to).toBeLessThan(160);
  });

  it('knows a zone that runs through the line', () => {
    const z = { from: 4635, to: 112 };
    expect(inZone(z, 5000)).toBe(true);
    expect(inZone(z, 50)).toBe(true);
    expect(inZone(z, 200)).toBe(false);
    expect(inZone({ from: 600, to: 1300 }, 1300)).toBe(false);
  });

  it('opens the flaps under power in a zone and closes them on the brake until back on the throttle', () => {
    const f = new FlapState();
    const run = (zone: boolean, throttle: number, brake: number, steer = 0, ticks = 60): void => {
      for (let i = 0; i < ticks; i++) stepFlaps(f, zone, { throttle, brake }, steer, SIM_DT);
    };
    run(true, 1, 0);
    expect(f.flap).toBe(1);
    expect(flapDragFactor(f.flap)).toBeCloseTo(STRAIGHT_DRAG);
    run(true, 0, 0.5, 0, 1);
    expect(f.open).toBe(false);
    run(true, 0, 0);
    expect(f.flap).toBe(0);
    run(true, 1, 0, 0.6);
    expect(f.open).toBe(false); // steering hard: no flaps
    run(false, 1, 0);
    expect(f.open).toBe(false); // out of the zone
  });
});

describe('energy', () => {
  it('tapers the MGU-K from 290 to 355 km/h, from 337 in Overtake Mode', () => {
    expect(ersTaper(280 * KMH, false)).toBe(1);
    expect(ersTaper(290 * KMH, false)).toBe(1);
    expect(ersTaper(322.5 * KMH, false)).toBeCloseTo(0.5);
    expect(ersTaper(355 * KMH, false)).toBe(0);
    expect(ersTaper(337 * KMH, true)).toBe(1);
    expect(ersTaper(346 * KMH, true)).toBeCloseTo(0.5);
    expect(powerFactorFor(ERS_POWER)).toBe(1);
    expect(powerFactorFor(0)).toBeCloseTo(ICE_POWER / (ICE_POWER + ERS_POWER));
  });

  it('draws only what the combustion engine cannot give, within the limit', () => {
    expect(ersDraw(1, 100_000, ERS_POWER)).toBe(0); // traction limited: the engine alone is enough
    expect(ersDraw(1, 2_000_000, ERS_POWER)).toBe(ERS_POWER);
    expect(ersDraw(0.5, 2_000_000, ERS_POWER)).toBe(ERS_POWER / 2);
    expect(ersDraw(1, 2_000_000, 100_000)).toBe(100_000);
  });

  it('books energy in and out without making or losing any', () => {
    const e = new EnergyState();
    e.soc = 2_000_000;
    const dt = 0.5;
    bookEnergy(e, 300_000, 0, dt);
    expect(e.soc).toBe(2_000_000 - 150_000);
    expect(e.deployed).toBe(300_000);
    bookEnergy(e, 0, 200_000, dt);
    expect(e.soc).toBe(1_850_000 + 100_000);
    expect(e.lapHarvest).toBe(100_000);
    // Overtake energy is spent first
    const fromExtra = bookEnergy(e, 300_000, 0, dt, 100_000);
    expect(fromExtra).toBe(100_000);
    expect(e.soc).toBe(1_950_000 - 50_000);
  });

  it('never goes below empty or above the store, nor past the lap cap', () => {
    const e = new EnergyState();
    e.soc = 1000;
    bookEnergy(e, ERS_POWER, 0, 1);
    expect(e.soc).toBe(0);
    expect(ersAvailable(e, 30, false)).toBe(0);
    for (let i = 0; i < 100; i++) bookEnergy(e, 0, ERS_POWER, 1);
    expect(e.soc).toBe(BATTERY);
    e.soc = 0;
    for (let i = 0; i < 100; i++) {
      bookEnergy(e, 0, ERS_POWER, 1);
      e.soc = 0; // spent at once: only the lap cap stops the recovery
    }
    expect(e.lapHarvest).toBe(LAP_HARVEST);
    newLap(e, true);
    expect(e.lapHarvest).toBe(0);
    expect(e.lapCap).toBe(LAP_HARVEST + OVERTAKE_HARVEST);
  });

  it('spreads the recovery over the lap', () => {
    const e = new EnergyState();
    expect(harvestAllowance(e, 0)).toBeLessThan(LAP_HARVEST / 4);
    expect(harvestAllowance(e, 0.5)).toBeLessThan(LAP_HARVEST);
    expect(harvestAllowance(e, 1)).toBe(LAP_HARVEST);
  });
});

describe('Overtake Mode detection', () => {
  const L = 5962;

  it('finds where in a tick a line was crossed, through the start line too', () => {
    expect(crossing(4050, 4070, 4060, L)).toBeCloseTo(0.5);
    expect(crossing(4060, 4070, 4060, L)).toBeNull(); // crossed the tick before
    expect(crossing(4040, 4050, 4060, L)).toBeNull();
    expect(crossing(L - 5, 5, 0, L)).toBeCloseTo(0.5);
    expect(crossing(100, 3000, 2000, L)).toBeNull(); // a jump, not a drive
  });

  function states(n: number, passes = 1): OvertakeState[] {
    return Array.from({ length: n }, () => {
      const s = new OvertakeState();
      s.passes = passes;
      return s;
    });
  }

  it('gives the mode to a car within a second of the car ahead at the line', () => {
    const [a, b, c] = states(3);
    if (!a || !b || !c) throw new Error('states');
    const all = [a, b, c];
    judgeDetection(all, [{ state: a, id: 0, time: 10 }], true);
    judgeDetection(all, [{ state: b, id: 1, time: 10 + OVERTAKE_GAP - 0.01 }], true);
    judgeDetection(all, [{ state: c, id: 2, time: 10 + 2 * OVERTAKE_GAP + 0.1 }], true);
    expect(a.phase).toBe('none'); // nobody ahead
    expect(b.phase).toBe('earned');
    expect(b.gap).toBeCloseTo(OVERTAKE_GAP - 0.01);
    expect(c.phase).toBe('none');
  });

  it('judges crossings of one tick in time order, and not on the first pass or when switched off', () => {
    const [a, b] = states(2);
    if (!a || !b) throw new Error('states');
    // b listed first but crossed later in the tick: b follows a
    judgeDetection(
      [a, b],
      [
        { state: b, id: 1, time: 5.004 },
        { state: a, id: 0, time: 5.001 },
      ],
      true,
    );
    expect(a.phase).toBe('none');
    expect(b.phase).toBe('earned');
    const [c, d] = states(2, 0);
    if (!c || !d) throw new Error('states');
    judgeDetection([c, d], [{ state: c, id: 0, time: 1 }], true);
    judgeDetection([c, d], [{ state: d, id: 1, time: 1.5 }], true);
    expect(d.phase).toBe('none'); // opening lap
    const [e, f] = states(2);
    if (!e || !f) throw new Error('states');
    judgeDetection([e, f], [{ state: e, id: 0, time: 1 }], false);
    judgeDetection([e, f], [{ state: f, id: 1, time: 1.5 }], false);
    expect(f.phase).toBe('none');
  });

  it('shows the lamp by the grant state', () => {
    const s = new Simulation(bakuTrack, new WallCollider([]));
    const car = s.addCar(FORMULA_SPEC, 100);
    expect(overtakeLamp(car.aids)).toBe('off');
    car.aids.overtake.phase = 'earned';
    expect(overtakeLamp(car.aids)).toBe('earned');
    car.aids.overtake.phase = 'ready';
    car.aids.overtake.energy = 1;
    expect(overtakeLamp(car.aids)).toBe('ready');
    car.aids.overtake.active = true;
    expect(overtakeLamp(car.aids)).toBe('on');
  });
});

describe('aids in the simulation', () => {
  const walls = new TrackWalls(bakuTrack).segments;
  const profile = new SpeedProfile(bakuTrack, FORMULA_SPEC);

  /** Two autopilot cars `gap` metres apart before the detection line, past their opening lap. */
  function run(aids: AidSettings, gap: number, seconds: number): Simulation {
    const sim = new Simulation(bakuTrack, new WallCollider(walls), undefined, aids);
    const lead = sim.addCar(FORMULA_SPEC, 3700);
    const chase = sim.addCar(FORMULA_SPEC, 3700 - gap);
    for (const car of [lead, chase]) {
      car.aids.overtake.passes = 1;
      const v = 0.8 * profile.at(car.lapDistance);
      car.vx = Math.cos(car.heading) * v;
      car.vy = Math.sin(car.heading) * v;
      car.forwardSpeed = v;
    }
    const drivers = sim.cars.map(() => new AutoDriver(bakuTrack, profile));
    const ticks = Math.round(seconds / SIM_DT);
    for (let i = 0; i < ticks; i++)
      sim.step(
        sim.cars.map((c, k) => ({ ...(drivers[k]?.control(c) ?? NO_INPUT), overtake: true })),
      );
    return sim;
  }

  it('gives the follower Overtake Mode at the activation line and lets it use the energy', () => {
    const aids = aidsFor(bakuTrack, overtakeLines(bakuTrack));
    expect(aids.lines.detection).toBeGreaterThan(4030);
    expect(aids.lines.detection).toBeLessThan(4090);
    const sim = run(aids, 20, 14);
    const [lead, chase] = sim.cars;
    expect(lead?.aids.overtake.phase).toBe('none');
    expect(chase?.aids.overtake.phase).toBe('ready');
    expect(chase?.aids.overtake.gap).toBeLessThan(OVERTAKE_GAP);
    // the follower pressed the button all the way: some of the grant has gone
    expect(chase?.aids.overtake.energy).toBeLessThan(500_000);
  });

  it('gives nothing to a car more than a second behind', () => {
    const sim = run(aidsFor(bakuTrack, overtakeLines(bakuTrack)), 160, 16);
    expect(sim.cars[1]?.aids.overtake.phase).toBe('none');
  });

  it('is deterministic', () => {
    const aids = aidsFor(bakuTrack, overtakeLines(bakuTrack));
    const a = run(aids, 20, 10);
    const b = run(aids, 20, 10);
    const state = (s: Simulation): number[] =>
      s.cars.flatMap((c) => [
        c.x,
        c.y,
        c.heading,
        c.aids.energy.soc,
        c.aids.overtake.energy,
        c.aids.flaps.flap,
      ]);
    expect(state(a)).toEqual(state(b));
  });

  it('the demo autopilot presses Overtake Mode when it has it, as the computer drivers do', () => {
    // the game's demo car is a RaceDriver at full pace on the centre line (Game.playerDriver); it earns the
    // mode a second behind a slower car at the detection line and uses it on the Straight Mode run to T1
    const sim = new Simulation(
      bakuTrack,
      new WallCollider(walls),
      undefined,
      aidsFor(bakuTrack, overtakeLines(bakuTrack)),
    );
    const lead = sim.addCar(FORMULA_SPEC, 3700);
    const demo = sim.addCar(FORMULA_SPEC, 3680);
    for (const car of sim.cars) {
      car.aids.overtake.passes = 1;
      const v = 0.8 * profile.at(car.lapDistance);
      car.vx = Math.cos(car.heading) * v;
      car.vy = Math.sin(car.heading) * v;
      car.forwardSpeed = v;
    }
    const drivers = [
      new RaceDriver(bakuTrack, profile, sim.cars, { pace: 0.9, line: 0 }, SIM_DT),
      new RaceDriver(bakuTrack, profile, sim.cars, { pace: 1, line: 0 }, SIM_DT),
    ];
    let pressed = 0;
    let used = 0;
    for (let i = 0; i < Math.round(40 / SIM_DT); i++) {
      const inputs = sim.cars.map((c, k) => drivers[k]?.control(c) ?? NO_INPUT);
      if (inputs[1]?.overtake === true) pressed++;
      sim.step(inputs);
      if (demo.aids.overtake.active) used++;
    }
    expect(lead.aids.overtake.phase).toBe('none');
    expect(pressed).toBeGreaterThan(0);
    expect(used).toBeGreaterThan(0);
    // the grant's energy went into the move
    expect(demo.aids.overtake.energy).toBeLessThan(500_000);
  });

  it('changes nothing while off', () => {
    const sim = run(AIDS_OFF, 40, 3);
    for (const car of sim.cars) {
      expect(car.powerFactor).toBe(1);
      expect(car.dragFactor).toBe(1);
      expect(car.aids.energy.soc).toBe(BATTERY);
    }
  });
});
