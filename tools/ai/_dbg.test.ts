import { it } from 'vitest';
import { bakuTrack } from '@/world/baku';
import { runRace } from './raceRun';
it('dbg', () => {
  const W = Number(process.env.W ?? 7),
    T0 = Number(process.env.T0 ?? 100),
    T1 = Number(process.env.T1 ?? 110);
  runRace(bakuTrack, {
    cars: Number(process.env.CARS ?? 10),
    laps: 3,
    fixedWalls: process.env.WALLFIX === '1',
    startAt: Number(process.env.AT ?? 300),
    maxTime: T1,
    onStep: (sim, inp, drv) => {
      if (sim.time < T0 || sim.tick % Number(process.env.EVERY ?? 12)) return;
      const c = sim.cars[W];
      const i = inp[W];
      if (!c || !i) return;
      process.stdout.write(
        `t=${sim.time.toFixed(2)} d=${c.lapDistance.toFixed(1)} off=${c.trackOffset.toFixed(2)} v=${c.speed.toFixed(1)} vf=${c.forwardSpeed.toFixed(1)} vl=${c.sideSpeed.toFixed(1)} hd=${(c.heading - bakuTrack.headingAt(c.lapDistance)).toFixed(3)} yaw=${c.yawRate.toFixed(2)} st=${i.steer.toFixed(2)} th=${i.throttle.toFixed(2)} br=${i.brake.toFixed(2)} L=${drv[W]?.intent.line.toFixed(2)} P=${drv[W]?.intent.passing} Y=${drv[W]?.intent.yielding} | ` +
          sim.cars
            .filter((o) => o !== c && Math.abs(o.lapDistance - c.lapDistance) < 30)
            .map(
              (o) =>
                `${o.id}:${(o.lapDistance - c.lapDistance).toFixed(1)}/${o.trackOffset.toFixed(1)}/${o.speed.toFixed(0)}`,
            )
            .join(' ') +
          '\n',
      );
    },
  });
}, 600000);
