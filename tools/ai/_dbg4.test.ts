import { it } from 'vitest';
import { bakuTrack } from '@/world/baku';
import { runRace } from './raceRun';
it('castle', () => {
  runRace(bakuTrack, { cars: 10, laps: 1, startAt: 2600, maxTime: 4, minImpact: 0.5, onStep: (sim) => {
    if (sim.tick !== 1 && sim.tick !== 480) return;
    for (const c of sim.cars) process.stdout.write(`t=${sim.time.toFixed(2)} car ${c.id} d=${c.lapDistance.toFixed(1)} off=${c.trackOffset.toFixed(2)} half=${(bakuTrack.widthAt(c.lapDistance)/2).toFixed(2)} v=${c.speed.toFixed(1)}\n`);
  } }).hits.forEach((h) => process.stdout.write(`HIT ${h.kind} t=${h.t.toFixed(2)} d=${h.d.toFixed(0)} imp=${h.impact.toFixed(1)} ${h.ids.join(',')}\n`));
}, 60000);
