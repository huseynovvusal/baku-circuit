import type { Car } from '@/sim/Car';
import { compoundsUsed, type TyreState } from '@/sim/Tyres';
import { SPRINT_POINTS } from './classification';
import type { PenaltyReason, RaceEvent } from './RaceControl';

/**
 * The two-compound rule of a dry race: every car must run at least two different dry compounds. Judged when
 * the chequered flag comes out: from then on each car finishes at its next line crossing, so a car still on
 * one compound can no longer put that right (a stop on the very last lap does not count). Breaking it costs
 * a time penalty (the real sanction is up to the stewards; a fixed +30 s is the game's choice).
 */

export const COMPOUND_RULE_PENALTY = 30;
/** Shorter races have no room for a stop: the rule is off, laps. */
export const COMPOUND_RULE_MIN_LAPS = 3;

/**
 * Does the two-compound rule apply to a race? Only to a Grand Prix (not a sprint, which runs with the
 * sprint points table) long enough for a stop.
 */
export function compoundRuleApplies(laps: number, points?: readonly number[]): boolean {
  const sprint = points !== undefined && points[0] === SPRINT_POINTS[0];
  return !sprint && laps >= COMPOUND_RULE_MIN_LAPS;
}

/** The race control calls the rule needs. */
export interface PenaltyDesk {
  addPenalty(carId: number, seconds: number, reason?: PenaltyReason): void;
}

/** True when a set history keeps the rule: two or more dry compounds, or a wet race. */
export function keepsCompoundRule(t: TyreState, wet = false): boolean {
  return wet || compoundsUsed(t) >= 2;
}

export class CompoundRule {
  private judged = false;
  /** cars penalised, in id order */
  readonly broken: number[] = [];

  constructor(
    private readonly enabled: boolean,
    private readonly seconds = COMPOUND_RULE_PENALTY,
  ) {}

  /**
   * Look at what race control announced this step; at the chequered flag penalise every car that ran one
   * compound only. Returns the cars penalised now.
   */
  observe(
    events: readonly RaceEvent[],
    cars: readonly Pick<Car, 'id' | 'tyres'>[],
    desk: PenaltyDesk,
    wet = false,
  ): number[] {
    if (!this.enabled || this.judged || !events.some((e) => e.type === 'chequered')) return [];
    this.judged = true;
    const now: number[] = [];
    for (const car of [...cars].sort((a, b) => a.id - b.id)) {
      if (keepsCompoundRule(car.tyres, wet)) continue;
      desk.addPenalty(car.id, this.seconds, 'compoundRule');
      now.push(car.id);
    }
    this.broken.push(...now);
    return now;
  }
}
