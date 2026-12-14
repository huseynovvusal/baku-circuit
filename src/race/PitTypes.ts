/**
 * The small contract between pit stops (PitControl, the drivers that use the pit lane) and tyre strategy
 * (the tyre model and the AI strategy, built elsewhere). Kept tiny on purpose.
 */

/** Dry tyre compounds. Same values as the tyre model's own `Compound`. */
export type Compound = 'soft' | 'medium' | 'hard';

const TYRE_CODES: readonly Compound[] = ['soft', 'medium', 'hard'];

/**
 * The set a driver asks for at its next stop as CarInput.tyre: 1 soft, 2 medium, 3 hard (0: no wish). It
 * travels in the input stream, so a replay (or another machine) fits the same set without the pit wall.
 */
export function tyreCode(c: Compound): number {
  return TYRE_CODES.indexOf(c) + 1;
}

/** The compound of a CarInput.tyre code; null for no wish or an unknown code. */
export function compoundOfCode(code: number | undefined): Compound | null {
  if (code === undefined || !Number.isInteger(code)) return null;
  return TYRE_CODES[code - 1] ?? null;
}

/** What a strategy may look at when it decides whether a car boxes. */
export interface PitCarState {
  /** laps completed by this car */
  readonly lapsDone: number;
  /** race distance, laps */
  readonly raceLaps: number;
  /** stops made so far this race */
  readonly stops: number;
}

/**
 * Decides when a computer car boxes and what it gets. Asked once per lap and car, before the pit entry; must
 * be deterministic (same arguments, same answer) because every machine of a multiplayer race asks it.
 */
export interface PitStrategy {
  /**
   * Should car `carIndex` box at the end of the lap it is driving now? `lap` = laps completed so far (the lap
   * being driven is `lap + 1`), the same number as `state.lapsDone`.
   */
  wantsPit(carIndex: number, lap: number, state: PitCarState): boolean;
  /** The compound fitted at the car's next stop. */
  nextCompound(carIndex: number): Compound;
}

/** No computer car ever boxes (until a tyre strategy is plugged in); fresh mediums if one does. */
export const NO_STOPS: PitStrategy = {
  wantsPit: () => false,
  nextCompound: () => 'medium',
};

/** Box at the end of the given laps (1-based; tests, probes and the `?box=` URL), hards fitted. */
export function fixedStops(laps: readonly number[], carIds?: readonly number[]): PitStrategy {
  const who = carIds ? new Set(carIds) : null;
  return {
    wantsPit: (carIndex, lap) => (who === null || who.has(carIndex)) && laps.includes(lap + 1),
    nextCompound: () => 'hard',
  };
}

/** Pit penalties that must be served in the lane. Time penalties are served at a stop (or added at the flag). */
export type PitPenaltyKind = 'driveThrough' | 'stopGo';

/** Laps a car has to serve a drive-through or stop-go before it is shown the black flag. */
export const SERVE_WITHIN_LAPS = 3;
/** A stop-go holds the car this long in its box, without work, seconds. */
export const STOP_GO_SECONDS = 10;
/** A normal stop: crew work, seconds (fixed, no dice). */
export const STOP_SECONDS = 2.4;
/** Being over the limit by more than this in the limit zone is speeding, km/h. */
export const SPEEDING_TOLERANCE_KMH = 1;
/** Time penalty for speeding in the pit lane, seconds. */
export const SPEEDING_PENALTY = 5;
/**
 * Time penalty for crossing the pit exit line on the way out, seconds. A car crosses it when its centre is
 * over the line (more than half the car on the track side) before the line ends.
 */
export const EXIT_LINE_PENALTY = 5;
