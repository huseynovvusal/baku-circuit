/**
 * How long a race is. A Grand Prix runs the fewest laps that cover 305 km; at Baku that is 51 laps of the
 * real 6.003 km lap. Shorter races are a share of that, rounded up to whole laps the same way.
 */

/** Laps of the full Baku Grand Prix. */
export const FULL_RACE_LAPS = 51;
/**
 * Laps of a sprint: the fewest laps over 100 km. At Baku (6.003 km) that is 17 laps, 102.1 km; on the game's
 * 5.962 km lap 101.4 km.
 */
export const SPRINT_LAPS = 17;
/** The distance shares the menu offers, percent of a full Grand Prix. */
export const DISTANCE_SHARES = [10, 25, 50, 100] as const;
/** The most laps a race may be given. */
export const MAX_RACE_LAPS = 200;

/** Laps for a share of a full race in percent: 10 -> 6, 25 -> 13, 50 -> 26, 100 -> 51. */
export function lapsForShare(percent: number, fullLaps = FULL_RACE_LAPS): number {
  // a hair under a whole number is that number (51 x 0.5 = 25.5 must give 26, 51 x 1 must stay 51)
  return Math.max(1, Math.ceil((fullLaps * percent) / 100 - 1e-9));
}

/**
 * Race laps from the URL: `laps` (whole laps) wins over `dist` (percent of a full race); with neither, the
 * full race. Values out of range are clamped; nonsense falls back to the full race.
 */
export function raceLaps(laps: number | null, dist: number | null): number {
  if (laps !== null && Number.isFinite(laps) && laps >= 1)
    return Math.min(MAX_RACE_LAPS, Math.round(laps));
  if (dist !== null && Number.isFinite(dist) && dist > 0)
    return Math.min(MAX_RACE_LAPS, lapsForShare(dist));
  return FULL_RACE_LAPS;
}
