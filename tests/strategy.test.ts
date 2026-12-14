import { describe, expect, it } from 'vitest';
import {
  BOX_WEAR,
  planStints,
  startingCompound,
  stintLife,
  Strategy,
  type StrategyConfig,
} from '@/ai/Strategy';
import { fitTyres, TyreState, type Compound } from '@/sim/Tyres';

const LAP = 6000;
const full: StrategyConfig = { laps: 51, lapLength: LAP, wearScale: 1, twoCompound: true };
const none = new Set<Compound>();

describe('strategy plans', () => {
  it('prints', () => {
    for (const c of ['soft', 'medium', 'hard'] as const)
      for (const scale of [1, 2, 3, 5.1])
        process.stdout.write(`${c} ${scale} ` + JSON.stringify(planStints(c, 0, { ...full, wearScale: scale }, none)) + "\n");
  });
});
