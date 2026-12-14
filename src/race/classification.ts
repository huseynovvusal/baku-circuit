/**
 * The race result from what each car did: laps completed, when it crossed the line each time, penalties.
 * Pure functions, no state: the same records give the same table on every machine.
 */

/** Grand Prix points for first to tenth. No point for the fastest lap (gone since 2025, also in 2026). */
export const POINTS: readonly number[] = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
/** Sprint points for first to eighth (2026 sporting regulations, unchanged since 2022). */
export const SPRINT_POINTS: readonly number[] = [8, 7, 6, 5, 4, 3, 2, 1];
/** A car must cover this share of the winner's laps (rounded down) to be classified. */
export const CLASSIFIED_SHARE = 0.9;

export type CarStatus =
  /** took the chequered flag */
  | 'finished'
  /** still running when the results closed, flag not taken */
  | 'running'
  /** retired */
  | 'dnf';

/** What one car did in the race, as RaceControl records it. Times in seconds from lights out. */
export interface CarRecord {
  readonly carId: number;
  /** laps completed (frozen at the flag) */
  readonly laps: number;
  /** race time at which each lap was completed: lineTimes[k] ends lap k + 1 */
  readonly lineTimes: readonly number[];
  /** time penalties, seconds, added to the race time */
  readonly penalty: number;
  readonly status: CarStatus;
  /** lap distance covered in the race, metres; orders cars that stopped on the same lap */
  readonly progress: number;
  /** laps whose times were deleted for track limits (1-based): they never count as the best lap */
  readonly deleted?: readonly number[];
  /** laps driven under the VSC, the safety car or the red flag (1-based): never the best lap either */
  readonly neutral?: readonly number[];
}

export type Gap =
  | { readonly kind: 'winner' }
  | { readonly kind: 'time'; readonly seconds: number }
  | { readonly kind: 'laps'; readonly laps: number };

export interface ResultRow {
  /** 1 for the winner; every row has a place, classified or not */
  readonly position: number;
  readonly carId: number;
  readonly laps: number;
  /** race time to the last completed lap plus penalties, seconds; null before the first lap */
  readonly time: number | null;
  readonly gap: Gap;
  readonly penalty: number;
  readonly status: CarStatus;
  /** covered enough of the winner's laps */
  readonly classified: boolean;
  readonly points: number;
  /**
   * fastest lap, seconds (lap 1 includes the standing start), deleted and neutralised laps left out; null
   * without a lap that counts
   */
  readonly bestLap: number | null;
}

/** Lap times from the line times; the first lap starts at race time 0. */
export function lapTimes(lineTimes: readonly number[]): number[] {
  return lineTimes.map((t, i) => t - (lineTimes[i - 1] ?? 0));
}

/** Fastest lap from the line times, leaving out deleted laps (1-based). */
export function bestLap(
  lineTimes: readonly number[],
  deleted: readonly number[] = [],
): number | null {
  let best: number | null = null;
  lapTimes(lineTimes).forEach((lap, i) => {
    if (!deleted.includes(i + 1) && (best === null || lap < best)) best = lap;
  });
  return best;
}

/** Race time of a record: time of its last line crossing plus penalties. */
function raceTime(r: CarRecord): number | null {
  const last = r.lineTimes[r.laps - 1];
  return last === undefined ? null : last + r.penalty;
}

/**
 * Order: more laps first; on the same laps, the lower race time (penalties included); cars without a lap
 * by distance covered. Unclassified cars come after all classified ones. Points go to classified cars in
 * the first ten places.
 */
export function classify(
  records: readonly CarRecord[],
  /** points for first, second, ...: the Grand Prix table unless given (SPRINT_POINTS for a sprint) */
  points: readonly number[] = POINTS,
): ResultRow[] {
  const winnerLaps = Math.max(0, ...records.map((r) => r.laps));
  const needed = Math.floor(winnerLaps * CLASSIFIED_SHARE);
  const isClassified = (r: CarRecord): boolean => winnerLaps > 0 && r.laps >= needed;
  const sorted = [...records].sort((a, b) => {
    const ca = isClassified(a);
    const cb = isClassified(b);
    if (ca !== cb) return ca ? -1 : 1;
    if (a.laps !== b.laps) return b.laps - a.laps;
    const ta = raceTime(a);
    const tb = raceTime(b);
    if (ta !== null && tb !== null && ta !== tb) return ta - tb;
    if (a.progress !== b.progress) return b.progress - a.progress;
    return a.carId - b.carId;
  });
  const winner = sorted[0];
  const winnerTime = winner ? raceTime(winner) : null;
  return sorted.map((r, i): ResultRow => {
    const time = raceTime(r);
    const classified = isClassified(r);
    let gap: Gap;
    if (i === 0) gap = { kind: 'winner' };
    else if (winner && r.laps < winner.laps) gap = { kind: 'laps', laps: winner.laps - r.laps };
    else
      gap = { kind: 'time', seconds: time !== null && winnerTime !== null ? time - winnerTime : 0 };
    return {
      position: i + 1,
      carId: r.carId,
      laps: r.laps,
      time,
      gap,
      penalty: r.penalty,
      status: r.status,
      classified,
      points: classified ? (points[i] ?? 0) : 0,
      bestLap: bestLap(r.lineTimes.slice(0, r.laps), [...(r.deleted ?? []), ...(r.neutral ?? [])]),
    };
  });
}
