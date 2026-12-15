import { TRACK_TEMP, type TyreSettings } from '@/sim/Tyres';
import type { Compound } from './PitTypes';

/**
 * Tyre settings for a session or a race. Wear follows the real distance driven in every session and race
 * length: a lap costs the same rubber in a 1-lap race as in the full Grand Prix (a short race needs no stop
 * for wear; the two-compound rule still makes one). `multiplier` is the player's "tyre wear x1/x2/x3" choice
 * (`?wear=`); 0 switches wear off (grip and temperature still work).
 */
export function tyreSettings(multiplier = 1): TyreSettings {
  return { enabled: true, wearScale: Math.max(0, multiplier), trackTemp: TRACK_TEMP };
}

/** Compound from a URL value: s/m/h or soft/medium/hard, any case; null for anything else. */
export function compoundParam(raw: string | null): Compound | null {
  const v = raw?.trim().toLowerCase() ?? '';
  if (v === 's' || v === 'soft') return 'soft';
  if (v === 'm' || v === 'medium') return 'medium';
  if (v === 'h' || v === 'hard') return 'hard';
  return null;
}
