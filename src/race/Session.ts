/**
 * The sessions of a race weekend and how long they run. Pure data and small rules, no state: practice and
 * qualifying are timed sessions (best lap counts), the race is run by RaceControl.
 */

export type SessionKind = 'practice' | 'qualifying' | 'race';

/**
 * Short: one qualifying session, best lap sets the grid. Knockout: Q1, Q2, Q3 with the slowest cut.
 * Sprint: Sprint Qualifying, SQ1, SQ2, SQ3 (shorter segments, same cuts), sets the sprint grid.
 */
export type QualiFormat = 'short' | 'knockout' | 'sprint';

/** One timed part of a session: practice and short qualifying have one, knockout qualifying three. */
export interface SegmentSpec {
  /** label on the graphics: 'P', 'Q', 'Q1', 'Q2', 'Q3' */
  readonly name: string;
  /** green-flag length, simulation ticks; the chequered flag comes out when it has run */
  readonly ticks: number;
  /** cars knocked out at the end of the segment (the slowest), 0 for the last one */
  readonly cut: number;
  /** flying laps an AI car drives on each run */
  readonly pushLaps: number;
}

/**
 * Session lengths in minutes of simulation time. A game lap takes about 2:05 against the real 1:43, and the
 * sessions are shortened from the real 60 / 18 / 15 / 12 minutes so that each still fits two AI runs
 * (out-lap, flying lap, in-lap) without long empty stretches.
 */
export const SESSION_MINUTES = {
  practice: 15,
  short: 10,
  q1: 10,
  q2: 10,
  q3: 8,
  /** Sprint Qualifying: real 12 / 10 / 8 minutes against qualifying's 18 / 15 / 12, the same ratio */
  sq1: 7,
  sq2: 6,
  sq3: 5,
} as const;

/** Pause between Q1 and Q2 and between Q2 and Q3, seconds of simulation time (7 minutes in reality). */
export const SEGMENT_BREAK_SECONDS = 12;

/**
 * Cars knocked out after Q1 and again after Q2: a quarter of the field, as 5 of 20 (and 6 of 22) in F1;
 * 4 of 16, 3 of 10. Fields under four cars run a single session instead (no cut).
 */
export function knockoutCut(field: number): number {
  const n = Math.max(0, Math.floor(field));
  return n >= 4 ? Math.floor((n + 2) / 4) : 0;
}

/**
 * The segments of a timed session for a field of `field` cars. `dt` is seconds per tick; `scale` stretches or
 * shortens every segment (tests use short ones).
 */
export function sessionSegments(
  kind: 'practice' | 'qualifying',
  format: QualiFormat,
  field: number,
  dt: number,
  scale = 1,
): SegmentSpec[] {
  const ticks = (minutes: number): number => Math.max(1, Math.round((minutes * 60 * scale) / dt));
  if (kind === 'practice')
    return [{ name: 'P', ticks: ticks(SESSION_MINUTES.practice), cut: 0, pushLaps: 3 }];
  const cut = format === 'short' ? 0 : knockoutCut(field);
  if (cut === 0) return [{ name: 'Q', ticks: ticks(SESSION_MINUTES.short), cut: 0, pushLaps: 1 }];
  if (format === 'sprint')
    return [
      { name: 'SQ1', ticks: ticks(SESSION_MINUTES.sq1), cut, pushLaps: 1 },
      { name: 'SQ2', ticks: ticks(SESSION_MINUTES.sq2), cut, pushLaps: 1 },
      { name: 'SQ3', ticks: ticks(SESSION_MINUTES.sq3), cut: 0, pushLaps: 1 },
    ];
  return [
    { name: 'Q1', ticks: ticks(SESSION_MINUTES.q1), cut, pushLaps: 1 },
    { name: 'Q2', ticks: ticks(SESSION_MINUTES.q2), cut, pushLaps: 1 },
    { name: 'Q3', ticks: ticks(SESSION_MINUTES.q3), cut: 0, pushLaps: 1 },
  ];
}

/**
 * The race grid from a qualifying order: seats (car ids) pole first. Seats outside the field and repeats are
 * dropped; seats the order does not name line up behind, lowest seat first.
 */
export function raceGridOrder(order: readonly number[], field: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const s of order)
    if (Number.isInteger(s) && s >= 0 && s < field && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  for (let s = 0; s < field; s++) if (!seen.has(s)) out.push(s);
  return out;
}

/** Grid order from a URL value: "4,0,7,..." (seats, pole first); null when it holds no seat. */
export function parseGrid(text: string | null): number[] | null {
  if (text === null) return null;
  const seats = text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s))
    .map(Number);
  return seats.length > 0 ? seats : null;
}
