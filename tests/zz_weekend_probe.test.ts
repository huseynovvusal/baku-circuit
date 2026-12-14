import { it } from 'vitest';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { lapEstimates } from '@/race/SessionPlan';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { bakuTrack, bakuPitLane } from '@/world/baku';

it('probe', () => {
  const prof = new SpeedProfile(bakuTrack, FORMULA_SPEC);
  console.log(JSON.stringify(lapEstimates(prof.speeds, bakuTrack.step, bakuPitLane?.exit ?? 0, bakuPitLane?.entry ?? 0)));
});
