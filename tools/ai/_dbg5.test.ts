import { it } from 'vitest';
import { backToBack } from '@/ai/barriers';
import { bakuTrack } from '@/world/baku';
it('b', () => {
  const b = backToBack(bakuTrack);
  let row = '';
  for (let d = 4560; d <= 4640; d += 5) { const i = Math.round(d / bakuTrack.step) % bakuTrack.points.length; row += `${d}:${b.left[i]}${b.right[i]} k=${bakuTrack.curvatureAt(d).toFixed(3)} w=${bakuTrack.widthAt(d).toFixed(1)}\n`; }
  process.stdout.write(row);
});
