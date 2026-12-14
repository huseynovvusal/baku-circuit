import { it } from 'vitest';
import { bakuTrack } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';
it('w', () => {
  const w = new TrackWalls(bakuTrack);
  process.stdout.write(Object.keys(w).join(',') + '\n');
  for (let d = 2150; d <= 2260; d += 10) process.stdout.write(`${d} w=${bakuTrack.widthAt(d).toFixed(1)} k=${bakuTrack.curvatureAt(d).toFixed(4)}\n`);
});
