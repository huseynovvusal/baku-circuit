import { it } from 'vitest';
import { AutoDriver } from '@/ai/AutoDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { Simulation } from '@/sim/Simulation';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack, bakuWorld } from '@/world/baku';
import { TrackDressing } from '@/world/TrackDressing';
import { BARRIER_SETBACK, TrackWalls } from '@/world/TrackWalls';

it('probe', () => {
  const walls = new TrackWalls(bakuTrack);
  const sim = new Simulation(bakuTrack, new WallCollider(walls.segments));
  const car = sim.addCar(FORMULA_SPEC, 0);
  const driver = new AutoDriver(bakuTrack, new SpeedProfile(bakuTrack, FORMULA_SPEC));
  let travelled = 0;
  let last = car.lapDistance;
  const hits: string[] = [];
  let maxOff = 0,
    maxOffAt = 0;
  while (travelled < bakuTrack.length && sim.time < 200) {
    for (const e of sim.step([driver.control(car)]))
      if (e.impact > 1) hits.push(`${car.lapDistance.toFixed(0)}m:${e.impact.toFixed(1)}`);
    const step = car.lapDistance - last;
    travelled += step < -bakuTrack.length / 2 ? step + bakuTrack.length : step;
    last = car.lapDistance;
    const pos = bakuTrack.locate(car.x, car.y, undefined);
    const rel = Math.abs(pos.offset) / (bakuTrack.widthAt(pos.d) / 2);
    if (rel > maxOff) {
      maxOff = rel;
      maxOffAt = pos.d;
    }
  }
  console.log(
    'PROBE lap time',
    sim.time.toFixed(1),
    'hits',
    hits.join(' ') || 'none',
    'max offset/halfwidth',
    maxOff.toFixed(2),
    'at',
    maxOffAt.toFixed(0),
  );
  const dressing = new TrackDressing(bakuTrack, walls, bakuWorld);
  const bad: string[] = [];
  for (const p of dressing.placements) {
    if (p.kind === 'gantry') continue;
    const at = bakuTrack.locate(p.x, p.y);
    const m = Math.abs(at.offset) - (bakuTrack.widthAt(at.d) / 2 + BARRIER_SETBACK - 1);
    if (m < 0.3) bad.push(`${p.kind}@${at.d.toFixed(0)}:${m.toFixed(2)}`);
  }
  console.log(
    'PROBE dressing margins below 0.3:',
    bad.join(' ') || 'none',
    'wall pts',
    walls.left.length,
    walls.right.length,
  );
});
