import { FULL_RACE_LAPS } from './raceDistance';
import { TRACK_TEMP, type TyreSettings } from '@/sim/Tyres';
import type { Compound } from './PitTypes';

/**
 * Tyre settings for a session. A race wears its tyres in proportion to its distance (a 10 % race needs a stop
 * just like the full Grand Prix, so wear runs 51 / laps times faster); practice and qualifying wear at the
 * real rate. `multiplier` is the player's "tyre wear x1/x2/x3" choice; 0 switches wear off (grip and
 * temperature still work).
 */
export function tyreSettings(raceLaps: number | null, multiplier = 1): TyreSettings {
  const distance = raceLaps === null ? 1 : FULL_RACE_LAPS / Math.max(1, raceLaps);
  return { enabled: true, wearScale: Math.max(0, multiplier) * distance, trackTemp: TRACK_TEMP };
}

/** Compound from a URL value: s/m/h or soft/medium/hard, any case; null for anything else. */
export function compoundParam(raw: string | null): Compound | null {
  const v = raw?.trim().toLowerCase() ?? '';
  if (v === 's' || v === 'soft') return 'soft';
  if (v === 'm' || v === 'medium') return 'medium';
  if (v === 'h' || v === 'hard') return 'hard';
  return null;
}
