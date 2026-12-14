import { describe, expect, it } from 'vitest';
import {
  BOX_WEAR,
  planStints,
  startingCompound,
  stopShift,
  stintLife,
  Strategy,
  type StrategyConfig,
} from '@/ai/Strategy';
import type { PitCarState, PitStrategy } from '@/race/PitTypes';
import { fitTyres, TyreState, type Compound } from '@/sim/Tyres';

const LAP = 6000;
const full: StrategyConfig = { laps: 51, lapLength: LAP, wearScale: 1, twoCompound: true };
const none = new Set<Compound>();

/** A car whose set has done `laps` laps with `wear` on its worst corner. */
function worn(c: Compound, laps: number, wear: number): TyreState {
  const t = new TyreState();
  fitTyres(t, c);
  t.distance = laps * LAP + 10;
  t.wear.fill(wear);
  return t;
}

const state = (lapsDone: number, raceLaps = 51): PitCarState => ({ lapsDone, raceLaps, stops: 0 });

describe('stint plans', () => {
  it('one-stops the Baku race on mediums, stopping in the lap 16-24 window for hards', () => {
    const plan = planStints('medium', 0, full, none);
    expect(plan).toHaveLength(2);
    expect(plan[1]?.compound).toBe('hard');
    expect(plan[0]?.toLap).toBeGreaterThanOrEqual(16);
    expect(plan[0]?.toLap).toBeLessThanOrEqual(24);
    expect(plan[1]?.toLap).toBe(51);
  });

  it('one-stops from softs and hards too, always on two compounds', () => {
    for (const c of ['soft', 'hard'] as const) {
      const plan = planStints(c, 0, full, none);
      expect(plan).toHaveLength(2);
      expect(plan[1]?.compound).not.toBe(c);
      for (const [i, s] of plan.entries()) {
        const from = i === 0 ? 0 : (plan[i - 1]?.toLap ?? 0);
        expect(s.toLap - from).toBeLessThanOrEqual(stintLife(s.compound, 1));
      }
    }
  });

  it('two-stops when the wear demands it', () => {
    const plan = planStints('medium', 0, { ...full, wearScale: 2 }, none);
    expect(plan.length).toBeGreaterThanOrEqual(3);
    for (const [i, s] of plan.entries()) {
      const from = i === 0 ? 0 : (plan[i - 1]?.toLap ?? 0);
      expect(s.toLap - from).toBeLessThanOrEqual(stintLife(s.compound, 2));
    }
  });

  it('runs to the end without a stop when the rule is off and the set lasts', () => {
    const plan = planStints('hard', 20, { ...full, twoCompound: false }, none);
    expect(plan).toEqual([{ compound: 'hard', toLap: 51 }]);
    // the rule met already: no stop needed either
    expect(planStints('hard', 20, full, new Set<Compound>(['medium']))).toHaveLength(1);
  });

  it('scales with a short race: a 10 % race still has one stop', () => {
    const plan = planStints('medium', 0, { ...full, laps: 6, wearScale: 51 / 6 }, none);
    expect(plan).toHaveLength(2);
    expect(plan[0]?.toLap).toBeGreaterThanOrEqual(1);
  });

  it('splits the grid: mediums at the front, softs every fifth, hards at the back', () => {
    const field = 20;
    const starts = Array.from({ length: field }, (_, p) => startingCompound(p, field));
    expect(starts[0]).toBe('medium');
    expect(starts[2]).toBe('soft');
    expect(starts[19]).toBe('hard');
    expect(starts.filter((c) => c === 'medium').length).toBeGreaterThan(field / 2);
  });
});

describe('pit calls', () => {
  it('implements PitStrategy and boxes at the planned lap', () => {
    const t = worn('medium', 0, 0);
    const s: PitStrategy = new Strategy(full, () => t);
    const plan = (s as Strategy).planOf(0);
    const stop = plan[0]?.toLap ?? 0;
    // car 0 stops two laps early by its fixed pattern (stopShift(0) = -2)
    let first = 0;
    for (let lap = 1; lap <= 51 && first === 0; lap++) {
      t.distance = (lap - 1) * LAP;
      t.wear.fill(0.025 * (lap - 1));
      if (s.wantsPit(0, lap, state(lap - 1))) first = lap;
    }
    expect(first).toBe(stop - 2);
    expect(s.nextCompound(0)).toBe('hard');
  });

  it('boxes early when the set will pass the box limit', () => {
    const t = worn('medium', 10, BOX_WEAR - 0.01);
    const s = new Strategy(full, () => t);
    expect(s.wantsPit(3, 11, state(10))).toBe(true);
  });

  it('replans after a stop and never stops on the last lap', () => {
    const t = worn('medium', 18, 0.5);
    const s = new Strategy(full, () => t);
    expect(s.wantsPit(1, 19, state(18))).toBe(false);
    expect(s.planOf(1)[1]?.compound).toBe('hard');
    fitTyres(t, 'hard');
    t.distance = 31 * LAP;
    t.wear.fill(0.5);
    expect(s.wantsPit(1, 50, state(49))).toBe(false);
    expect(s.wantsPit(1, 51, state(50))).toBe(false);
  });

  it('forces the second compound before the last lap', () => {
    const t = worn('hard', 49, 0.4);
    const s = new Strategy(full, () => t);
    t.used = 1 << 2; // hard only
    expect(s.wantsPit(2, 50, state(49))).toBe(true);
    expect(s.nextCompound(2)).not.toBe('hard');
  });

  it('makes the same calls every time', () => {
    const calls = (): boolean[] => {
      const t = worn('soft', 0, 0);
      const s = new Strategy(full, () => t);
      const out: boolean[] = [];
      for (let lap = 1; lap <= 51; lap++) {
        t.distance = (lap - 1) * LAP;
        t.wear.fill(Math.min(1, 0.05 * (lap - 1)));
        const box = s.wantsPit(4, lap, state(lap - 1));
        out.push(box);
        if (box) {
          fitTyres(t, s.nextCompound(4));
          t.wear.fill(0);
        }
      }
      return out;
    };
    const a = calls();
    expect(a).toEqual(calls());
    expect(a.filter(Boolean).length).toBeGreaterThanOrEqual(1);
  });
});

describe('short races', () => {
  const short: StrategyConfig = { laps: 13, lapLength: LAP, wearScale: 51 / 13, twoCompound: true };

  it('counts the part of the lap already driven on the set (no extra stop just after one)', () => {
    // a set fitted near the line, 0.8 of a lap done on it: medium lasts 5 laps from the start of the lap
    const t = worn('medium', 0, 0.1);
    t.distance = 0.8 * LAP;
    t.used = 0b011; // soft and medium run already
    const s = new Strategy(short, () => t);
    // 8 laps done, 5 to go: the medium makes it
    expect(s.wantsPit(0, 8, state(8, 13))).toBe(false);
    expect(s.planOf(0)).toHaveLength(1);
  });

  it('spreads the first stop by a lap at most, and never so early the last set cannot finish', () => {
    expect(stopShift(0, 13)).toBe(-1);
    expect(stopShift(0, 51)).toBe(-2);
    for (let i = 0; i < 10; i++) expect(Math.abs(stopShift(i, 13))).toBeLessThanOrEqual(1);
    // a hard start in a 13-lap race: hards to lap 8, then mediums (life 5); car 1 shifts -1 but must not stop
    // before the medium can reach the flag
    const t = worn('hard', 0, 0);
    const s = new Strategy(short, () => t);
    const plan = s.planOf(1);
    const stop = plan[0]?.toLap ?? 0;
    const next = plan[1]?.compound ?? 'medium';
    let first = 0;
    for (let lap = 1; lap <= 13 && first === 0; lap++) {
      t.distance = (lap - 1) * LAP;
      t.wear.fill(0.06 * (lap - 1));
      if (s.wantsPit(1, lap - 1, state(lap - 1, 13))) first = lap;
    }
    expect(first).toBeGreaterThan(0);
    expect(13 - first).toBeLessThanOrEqual(stintLife(next, short.wearScale));
    expect(first).toBeGreaterThanOrEqual(stop - 1);
  });
});
