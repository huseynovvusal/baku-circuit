import type { OvertakeLines } from '@/sim/DriverAids';
import type { Track } from './track';

/** A line placed against a numbered corner: `offset` metres after (negative: before) its apex. */
export interface CornerRef {
  readonly corner: number;
  readonly offset: number;
}

/**
 * Baku 2026 (F1 circuit guide and FIA event map, see docs/reports/race-format.md): Overtake detection shortly
 * after T16, activation at the entry of T17. Game lap metres about 4060 and 4180.
 */
export const BAKU_OVERTAKE: { readonly detection: CornerRef; readonly activation: CornerRef } = {
  detection: { corner: 16, offset: 57 },
  activation: { corner: 17, offset: -27 },
};

/** The Overtake Mode lines of a track from corner references; a corner the track lacks falls back to 0. */
export function overtakeLines(track: Track, ref = BAKU_OVERTAKE): OvertakeLines {
  const at = (r: CornerRef): number => {
    const c = track.corners.find((k) => k.number === r.corner);
    return track.wrap((c?.at ?? 0) + r.offset);
  };
  return { detection: at(ref.detection), activation: at(ref.activation) };
}
