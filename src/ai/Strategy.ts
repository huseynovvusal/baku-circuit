import type { Compound, PitCarState, PitStrategy } from '@/race/PitTypes';
import { FULL_RACE_LAPS } from '@/race/raceDistance';
import { compoundsUsed, tyreAge, worstWear, type TyreState } from '@/sim/Tyres';

/**
 * Race strategy for the computer cars: a plan of stints made before the start from how long each compound
 * lasts and how fast it is, then followed lap by lap and redone when the tyres wear faster than planned.
 * One stop by default; two when no one-stop plan keeps every set off the cliff (or two are clearly quicker).
 * Reads the cars' tyre state only, no clock, no randomness: every machine makes the same calls.
 */

/** What a strategist knows about a compound at Baku, at wear scale 1 (measured with tools/ai/tyres.test.ts). */
export interface CompoundPace {
  /** lap time against a new medium, seconds */
  readonly base: number;
  /** time lost per lap of age, seconds per lap */
  readonly fade: number;
  /** wear of the most worn corner per lap, 0..1 */
  readonly wearPerLap: number;
}

export const COMPOUND_PACE: Readonly<Record<Compound, CompoundPace>> = {
  soft: { base: -0.55, fade: 0.14, wearPerLap: 0.05 },
  medium: { base: 0, fade: 0.065, wearPerLap: 0.032 },
  hard: { base: 0.5, fade: 0.04, wearPerLap: 0.016 },
};

const ALL: readonly Compound[] = ['soft', 'medium', 'hard'];
/** A planned stint ends before the most worn corner reaches this (the cliff is at 0.75). */
export const PLAN_WEAR = 0.7;
/** Past this the car comes in whatever the plan says. */
export const BOX_WEAR = 0.78;
/** Time lost to a stop at Baku: pit lane plus the stop, seconds (19.3 s in 2026, rounded up for the game). */
export const PIT_LOSS = 21;
/**
 * A two-stop plan must beat the best one-stop by this much to be chosen, seconds: the extra stop puts the car
 * back in traffic, which the lap sums do not see.
 */
const TWO_STOP_MARGIN = 8;

export interface StrategyConfig {
  /** race distance, laps */
  readonly laps: number;
  /** lap length, metres (for the age of a set) */
  readonly lapLength: number;
  /** the tyre wear multiplier of the race (TyreSettings.wearScale) */
  readonly wearScale: number;
  /** two dry compounds must be used (dry race with pit stops) */
  readonly twoCompound: boolean;
  /** time lost to a stop, seconds; PIT_LOSS when left out */
  readonly pitLoss?: number;
}

/** One stint of a plan: the compound and the lap at whose end the car stops (the last one: the race distance). */
export interface Stint {
  readonly compound: Compound;
  readonly toLap: number;
}

/**
 * Laps a compound lasts before the plan wants it off, counted from the start of the lap being driven. `fromWear`
 * is the wear on the set now and `into` the share of that lap already driven on it (the wear of that share is
 * in `fromWear`, so it is given back as laps).
 */
export function stintLife(c: Compound, wearScale: number, fromWear = 0, into = 0): number {
  if (wearScale <= 0) return Infinity;
  return Math.max(
    0,
    Math.floor((PLAN_WEAR - fromWear) / (COMPOUND_PACE[c].wearPerLap * wearScale) + into),
  );
}

/** Estimated time of a stint against new mediums, seconds; `age` laps already on the set. */
export function stintCost(c: Compound, laps: number, wearScale: number, age = 0): number {
  const p = COMPOUND_PACE[c];
  const fade = p.fade * wearScale;
  // sum over the laps of base + fade x age
  return laps * p.base + fade * (laps * age + (laps * (laps - 1)) / 2);
}

/**
 * The quickest plan for the laps from `fromLap` (laps done) to `laps` on the set fitted now (`age` laps,
 * `wear` on it, `into` of the lap being driven already done on it). `used`: the compounds already run, for the
 * two-compound rule. Zero, one or two more stops.
 */
export function planStints(
  current: Compound,
  fromLap: number,
  config: StrategyConfig,
  used: ReadonlySet<Compound>,
  wear = 0,
  age = 0,
  into = 0,
): Stint[] {
  const laps = config.laps;
  const scale = config.wearScale;
  const loss = config.pitLoss ?? PIT_LOSS;
  const lifeNow = stintLife(current, scale, wear, into);
  const ruleMet = (extra: readonly Compound[]): boolean =>
    !config.twoCompound || new Set([...used, current, ...extra]).size >= 2;
  const first = (s: number): number => stintCost(current, s - fromLap, scale, age);
  // one stop or none: the quickest plan that keeps every set off the cliff
  let one: Plan | null = null;
  if (lifeNow >= laps - fromLap && ruleMet([]))
    one = { cost: first(laps), stints: [{ compound: current, toLap: laps }] };
  for (const next of ALL) {
    if (!ruleMet([next])) continue;
    const life = stintLife(next, scale);
    for (let s = fromLap + 1; s < laps; s++) {
      if (s - fromLap > lifeNow || laps - s > life) continue;
      const cost = first(s) + loss + stintCost(next, laps - s, scale);
      if (!one || cost < one.cost - 1e-9)
        one = {
          cost,
          stints: [
            { compound: current, toLap: s },
            { compound: next, toLap: laps },
          ],
        };
    }
  }
  // two stops: only when one stop cannot do it, or is clearly slower
  let two: Plan | null = null;
  for (const a of ALL)
    for (const b of ALL) {
      if (!ruleMet([a, b])) continue;
      const lifeA = stintLife(a, scale);
      const lifeB = stintLife(b, scale);
      for (let s1 = fromLap + 1; s1 < laps - 1 && s1 - fromLap <= lifeNow; s1++)
        for (let s2 = s1 + 1; s2 < laps && s2 - s1 <= lifeA; s2++) {
          if (laps - s2 > lifeB) continue;
          const cost =
            first(s1) + 2 * loss + stintCost(a, s2 - s1, scale) + stintCost(b, laps - s2, scale);
          if (!two || cost < two.cost - 1e-9)
            two = {
              cost,
              stints: [
                { compound: current, toLap: s1 },
                { compound: a, toLap: s2 },
                { compound: b, toLap: laps },
              ],
            };
        }
    }
  if (two && (!one || two.cost < one.cost - TWO_STOP_MARGIN)) return two.stints;
  if (one) return one.stints;
  // nothing fits (very high wear): as many stops as it takes on the longest-lasting set (the wear check in
  // wantsPit brings a car in early if even that is not enough)
  const stints: Stint[] = [
    { compound: current, toLap: Math.min(laps, fromLap + Math.max(1, lifeNow)) },
  ];
  const spare: Compound =
    current === 'hard' && config.twoCompound && used.size === 0 ? 'medium' : 'hard';
  const life = Math.max(1, stintLife(spare, scale));
  for (let at = stints[0]?.toLap ?? laps; at < laps; at += life)
    stints.push({ compound: spare, toLap: Math.min(laps, at + life) });
  return stints;
}

interface Plan {
  readonly cost: number;
  readonly stints: Stint[];
}

/**
 * Starting compound by grid place, the way a Baku field splits: most on mediums, every fifth car from third
 * on softs to jump the cars around it, the back quarter on hards to run long.
 */
export function startingCompound(gridPlace: number, field: number): Compound {
  if (field > 4 && gridPlace >= Math.ceil(field * 0.75)) return 'hard';
  if (gridPlace % 5 === 2) return 'soft';
  return 'medium';
}

/**
 * Each driver stops a lap or two either side of the plan, by a fixed pattern (no dice). In a short race the
 * spread shrinks with the distance (a 13-lap race: one lap either side at most).
 */
export function stopShift(carIndex: number, raceLaps = FULL_RACE_LAPS): number {
  const shift = ((carIndex * 7) % 5) - 2;
  return Math.round(shift * Math.min(1, raceLaps / FULL_RACE_LAPS));
}

/** A car's plan: the stint on the car now first. */
interface CarPlan {
  readonly stints: Stint[];
  /** `TyreState.sets` when the plan was made: a new set means a stop has happened, so plan again */
  readonly sets: number;
}

/** The computer cars' pit wall. `tyres(i)` is the tyre state of car i (sim.cars[i].tyres). */
export class Strategy implements PitStrategy {
  private readonly plans = new Map<number, CarPlan>();

  constructor(
    private readonly config: StrategyConfig,
    private readonly tyres: (carIndex: number) => TyreState | undefined,
  ) {}

  /** The plan a car follows now (made from the start if it has none yet), for tests and graphics. */
  planOf(carIndex: number): readonly Stint[] {
    return this.follow(carIndex, 0)?.stints ?? [];
  }

  /**
   * Box at the end of the lap being driven? That lap is `state.lapsDone + 1` when the pit system passes its
   * state (it hands laps completed as `lap` too); without a state `lap` is the lap being driven, 1-based.
   */
  wantsPit(carIndex: number, lapArg: number, state?: PitCarState): boolean {
    const t = this.tyres(carIndex);
    const laps = state?.raceLaps ?? this.config.laps;
    const lap = state ? state.lapsDone + 1 : lapArg;
    const plan = this.follow(carIndex, lap - 1);
    if (!t || !plan) return false;
    const left = laps - lap;
    if (left < 1) return false;
    const stint = plan.stints[0];
    if (!stint) return false;
    const last = plan.stints.length === 1;
    // the rule: the last chance to fit the second compound is the end of the lap before the last
    if (this.config.twoCompound && compoundsUsed(t) < 2 && left <= 1) return true;
    const wear = worstWear(t);
    const age = Math.max(1, tyreAge(t, this.config.lapLength));
    // the set will be past the box limit before this lap is done
    if (left > 1 && wear + wear / age >= BOX_WEAR) return true;
    if (last) return false;
    // only the first stop moves with the driver; the wear check above catches a set that will not make it,
    // and an early stop never leaves the last set more laps than it lasts
    let shift = t.sets <= 1 ? stopShift(carIndex, laps) : 0;
    const next = plan.stints[1];
    if (shift < 0 && next && plan.stints.length === 2)
      shift = Math.max(shift, laps - stintLife(next.compound, this.config.wearScale) - stint.toLap);
    return lap >= Math.max(1, stint.toLap + shift);
  }

  nextCompound(carIndex: number): Compound {
    const t = this.tyres(carIndex);
    const plan = this.plans.get(carIndex);
    const planned = plan?.stints[1]?.compound;
    const current = t?.compound ?? 'medium';
    if (planned) return planned;
    // off plan (an early stop for wear): the longest-lasting set that keeps the rule
    if (t && this.config.twoCompound && compoundsUsed(t) < 2)
      return current === 'hard' ? 'medium' : 'hard';
    return 'hard';
  }

  /** The car's plan, made on first sight and redone after every stop. */
  private follow(carIndex: number, lap: number): CarPlan | null {
    const t = this.tyres(carIndex);
    if (!t) return null;
    let plan = this.plans.get(carIndex);
    if (!plan || plan.sets !== t.sets) {
      const used = new Set<Compound>(ALL.filter((_, i) => (t.used & (1 << i)) !== 0));
      const age = tyreAge(t, this.config.lapLength);
      // sets go on near the line (the grid, the pit boxes): the part of a lap on the set is how far into the
      // lap being driven the car is
      const exact = t.ageAtFit + t.distance / this.config.lapLength;
      const into = Math.min(exact, exact - Math.floor(exact));
      const stints = planStints(t.compound, lap, this.config, used, worstWear(t), age, into);
      plan = { stints, sets: t.sets };
      this.plans.set(carIndex, plan);
    }
    return plan;
  }
}
