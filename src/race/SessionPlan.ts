/**
 * When the computer cars go out in a timed session. Each run is out-lap, flying lap(s), in-lap; the plan is a
 * list of release times per car, decided once at the start of a segment from lap time estimates, so it is
 * the same on every machine. Pure functions.
 */

/** Lap time estimates for planning, seconds. */
export interface LapEstimates {
  /** a flying lap */
  readonly push: number;
  /** pit exit to the start line at cruising speed */
  readonly out: number;
  /** start line to the pit entry at cruising speed */
  readonly inLap: number;
}

/** Share of the speed profile a car uses on its out-lap and in-lap. */
export const CRUISE_SHARE = 0.85;
/** Top speed on an out-lap or in-lap, m/s (about 250 km/h). */
export const CRUISE_TOP = 70;
/** A flying lap of the computer drivers is this much slower than the speed profile's ideal lap. */
const PUSH_OVER_IDEAL = 1.075;
/** Seconds a car stands in its garage between two runs. */
const GARAGE_SECONDS = 15;
/** The last run starts its flying lap at least this long before the flag, seconds. */
const LAST_RUN_MARGIN = 15;
/** Seconds between two cars' first runs (the pit exit spaces them a little more anyway). */
const FIRST_STAGGER = 2.5;
/** Seconds between two cars' last runs; the last car out first is the first one out last. */
const LAST_STAGGER = 1.5;

/**
 * Estimates from a speed profile: `speeds` m/s at samples `step` metres apart round the lap. The out-lap runs
 * from `exitAt` to the end of the lap, the in-lap from the line to `entryAt`.
 */
export function lapEstimates(
  speeds: ArrayLike<number>,
  step: number,
  exitAt: number,
  entryAt: number,
): LapEstimates {
  let push = 0;
  let out = 0;
  let inLap = 0;
  for (let i = 0; i < speeds.length; i++) {
    const v = Math.max(1, speeds[i] ?? 1);
    const d = i * step;
    push += step / v;
    const cruise = step / Math.min(CRUISE_TOP, v * CRUISE_SHARE);
    if (d >= exitAt) out += cruise;
    if (d < entryAt) inLap += cruise;
  }
  return { push: push * PUSH_OVER_IDEAL, out, inLap };
}

/**
 * Release times of one car, seconds from the start of a segment of `seconds`. `rank` (0..count-1) spreads the
 * field out. The last run is timed so its flying laps start before the flag; an earlier run goes out at the
 * start when there is time for a whole run first; with time for one run only it goes out late. Practice
 * (`repeat`) fills the session with runs.
 */
export function planRuns(
  seconds: number,
  est: LapEstimates,
  rank: number,
  count: number,
  pushLaps: number,
  repeat = false,
): number[] {
  const n = Math.max(1, count);
  const first = Math.min(FIRST_STAGGER, (seconds * 0.1) / n) * rank;
  const onTrack = est.out + est.push * pushLaps + est.inLap;
  const cycle = onTrack + GARAGE_SECONDS;
  if (repeat) {
    const runs: number[] = [];
    // a run is worth starting while its first flying lap can begin before the flag
    for (let t = first; t + est.out < seconds; t += cycle) runs.push(t);
    return runs.length > 0 ? runs : [0];
  }
  const late = Math.min(LAST_STAGGER, (seconds * 0.05) / n) * (n - 1 - rank);
  const last = seconds - est.out - est.push * (pushLaps - 1) - LAST_RUN_MARGIN - late;
  if (last - first >= cycle) return [first, last];
  // one run only: late, so the flying laps come at the end of the session
  return [Math.max(0, last)];
}
