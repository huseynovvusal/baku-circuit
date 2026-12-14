import { it } from 'vitest';
import { bakuCorners, bakuPitLane, bakuTrack, bakuWorld } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';
import { TrackDressing } from '@/world/TrackDressing';
it('near', () => {
  const d = new TrackDressing(bakuTrack, new TrackWalls(bakuTrack), bakuWorld, { corners: bakuCorners, pitLane: bakuPitLane });
  const [cx, cy] = [152.29, -223.54];
  for (const p of d.placements) {
    const r = Math.hypot(p.x - cx, p.y - cy);
    if (r < 25 && !p.kind.includes('arrier')) process.stdout.write(`${p.kind} r=${r.toFixed(1)} (${p.x.toFixed(1)},${p.y.toFixed(1)}) off=${bakuTrack.locate(p.x, p.y).offset.toFixed(2)} v=${p.variant}\n`);
  }
  process.stdout.write(Object.keys(bakuWorld).join(',') + '\n');
});
