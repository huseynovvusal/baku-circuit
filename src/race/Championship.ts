/**
 * The championship: drivers' and teams' standings over the rounds of a season. Pure data and functions, no
 * storage and no clock (the UI keeps a season in localStorage, see ui/seasonStore.ts). A season is a list of
 * rounds, each a track and a weekend format, so more tracks plug in as more entries; only Baku exists today.
 *
 * Points (FIA 2026 Sporting Regulations): Grand Prix 25-18-15-12-10-8-6-4-2-1 for P1 to P10, sprint
 * 8-7-6-5-4-3-2-1 for P1 to P8, classified cars only. No point for the fastest lap: that bonus was dropped
 * from 2025 on and is not in the 2026 rules either. A team scores the points of both its cars.
 *
 * Ties: more points first; then the countback, the greatest number of Grand Prix wins, then of second places,
 * and so on down the field (sprint results score points but are left out of the countback [verify against
 * the 2026 text]); then seat order (the FIA decides a tie the countback cannot break; here it never stays open).
 */
import { POINTS, SPRINT_POINTS, type ResultRow } from './classification';

/** A Grand Prix or a sprint. */
export type RaceKind = 'gp' | 'sprint';

/** One round of a season: where it runs and whether the weekend has a sprint. */
export interface RoundSpec {
  /** track id: the folder under assets/tracks */
  readonly track: string;
  /** name on the graphics: 'BAKI' */
  readonly name: string;
  readonly sprint: boolean;
}

/** One car's line in a race result, as the championship keeps it. `seat` = car id = livery = driver. */
export interface SeasonRow {
  readonly seat: number;
  /** 1 = winner */
  readonly position: number;
  readonly classified: boolean;
  readonly dnf: boolean;
  readonly points: number;
}

/** The result of one race of a round. */
export interface RoundResult {
  /** 0-based index into the season's rounds */
  readonly round: number;
  readonly kind: RaceKind;
  readonly rows: readonly SeasonRow[];
}

export interface Season {
  readonly v: 1;
  /** cars on track, the player's included */
  readonly cars: number;
  /** race distance, percent of a full Grand Prix (the sprint is always SPRINT_LAPS) */
  readonly dist: number;
  readonly rounds: readonly RoundSpec[];
  readonly results: readonly RoundResult[];
}

/** The next race to run. */
export interface SeasonEvent {
  readonly round: number;
  readonly kind: RaceKind;
}

export interface DriverStanding {
  /** 1 = leader */
  readonly position: number;
  readonly seat: number;
  readonly team: string;
  readonly points: number;
  /** Grand Prix wins and podiums (sprints left out, as the countback) */
  readonly wins: number;
  readonly podiums: number;
  /** finishing places in Grand Prix: places[k] = how many times P(k + 1) */
  readonly places: readonly number[];
}

export interface TeamStanding {
  readonly position: number;
  readonly team: string;
  /** seats that raced for the team */
  readonly seats: readonly number[];
  readonly points: number;
  readonly wins: number;
  readonly places: readonly number[];
}

const BAKU: RoundSpec = { track: 'baku', name: 'BAKI', sprint: false };

/**
 * The default calendar: six rounds, two of them sprint weekends (6 of 24 in 2026, about the same share).
 * Every round is Baku until more tracks exist.
 */
export const DEFAULT_CALENDAR: readonly RoundSpec[] = [
  BAKU,
  { ...BAKU, sprint: true },
  BAKU,
  BAKU,
  { ...BAKU, sprint: true },
  BAKU,
];

/** The points table of a race kind. */
export function pointsTable(kind: RaceKind): readonly number[] {
  return kind === 'sprint' ? SPRINT_POINTS : POINTS;
}

/** Points for a place (1-based); unclassified cars score nothing. */
export function pointsFor(kind: RaceKind, position: number, classified: boolean): number {
  if (!classified || !Number.isInteger(position) || position < 1) return 0;
  return pointsTable(kind)[position - 1] ?? 0;
}

export function newSeason(
  cars: number,
  dist: number,
  rounds: readonly RoundSpec[] = DEFAULT_CALENDAR,
): Season {
  return { v: 1, cars, dist, rounds: [...rounds], results: [] };
}

/** The races of a round in running order: sprint first on a sprint weekend. */
export function roundRaces(spec: RoundSpec): readonly RaceKind[] {
  return spec.sprint ? ['sprint', 'gp'] : ['gp'];
}

/** The first race of the season without a result; null once the season is over. */
export function nextEvent(season: Season): SeasonEvent | null {
  for (let round = 0; round < season.rounds.length; round++) {
    const spec = season.rounds[round];
    if (!spec) continue;
    for (const kind of roundRaces(spec))
      if (!season.results.some((r) => r.round === round && r.kind === kind)) return { round, kind };
  }
  return null;
}

/** Rounds with their Grand Prix run. */
export function roundsDone(season: Season): number {
  return season.rounds.filter((_, i) =>
    season.results.some((r) => r.round === i && r.kind === 'gp'),
  ).length;
}

/** A race result as the championship keeps it; points from the table of the kind, not from the row. */
export function seasonRows(rows: readonly ResultRow[], kind: RaceKind): SeasonRow[] {
  return rows.map((r) => ({
    seat: r.carId,
    position: r.position,
    classified: r.classified,
    dnf: r.status === 'dnf',
    points: pointsFor(kind, r.position, r.classified),
  }));
}

/**
 * The season with one more result. A result for a race that already has one, or for a round the season
 * does not have, changes nothing (a page reload after the flag must not count a race twice).
 */
export function recordResult(
  season: Season,
  round: number,
  kind: RaceKind,
  rows: readonly SeasonRow[],
): Season {
  const spec = season.rounds[round];
  if (!spec || !roundRaces(spec).includes(kind)) return season;
  if (season.results.some((r) => r.round === round && r.kind === kind)) return season;
  return { ...season, results: [...season.results, { round, kind, rows: [...rows] }] };
}

/** Countback: more of the better places first. Negative when `a` ranks ahead. */
export function compareCountback(a: readonly number[], b: readonly number[]): number {
  const n = Math.max(a.length, b.length);
  for (let k = 0; k < n; k++) {
    const d = (b[k] ?? 0) - (a[k] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

interface Tally {
  points: number;
  places: number[];
}

function tally(): Tally {
  return { points: 0, places: [] };
}

function add(t: Tally, row: SeasonRow, kind: RaceKind): void {
  t.points += row.points;
  if (kind === 'gp' && row.classified && row.position >= 1)
    t.places[row.position - 1] = (t.places[row.position - 1] ?? 0) + 1;
}

/** Dense places list (no holes) for comparing and for the graphics. */
function dense(places: readonly number[]): number[] {
  return Array.from({ length: places.length }, (_, k) => places[k] ?? 0);
}

/**
 * The drivers' standings: every seat of the season's field, also those without a point yet. `teamOf` names
 * the team of a seat.
 */
export function driverStandings(
  season: Season,
  teamOf: (seat: number) => string,
): DriverStanding[] {
  const by = new Map<number, Tally>();
  for (let s = 0; s < season.cars; s++) by.set(s, tally());
  for (const result of season.results)
    for (const row of result.rows) {
      let t = by.get(row.seat);
      if (!t) by.set(row.seat, (t = tally()));
      add(t, row, result.kind);
    }
  const rows = [...by.entries()].map(([seat, t]) => ({ seat, ...t, places: dense(t.places) }));
  rows.sort(
    (a, b) => b.points - a.points || compareCountback(a.places, b.places) || a.seat - b.seat,
  );
  return rows.map((r, i) => ({
    position: i + 1,
    seat: r.seat,
    team: teamOf(r.seat),
    points: r.points,
    wins: r.places[0] ?? 0,
    podiums: (r.places[0] ?? 0) + (r.places[1] ?? 0) + (r.places[2] ?? 0),
    places: r.places,
  }));
}

/** The teams' standings: the points of all the team's cars; the countback counts every car's places. */
export function teamStandings(season: Season, teamOf: (seat: number) => string): TeamStanding[] {
  const by = new Map<string, Tally & { seats: Set<number>; first: number }>();
  const entry = (seat: number): Tally & { seats: Set<number>; first: number } => {
    const team = teamOf(seat);
    let t = by.get(team);
    if (!t) by.set(team, (t = { ...tally(), seats: new Set(), first: seat }));
    t.seats.add(seat);
    t.first = Math.min(t.first, seat);
    return t;
  };
  for (let s = 0; s < season.cars; s++) entry(s);
  for (const result of season.results)
    for (const row of result.rows) add(entry(row.seat), row, result.kind);
  const rows = [...by.entries()].map(([team, t]) => ({ team, ...t, places: dense(t.places) }));
  rows.sort(
    (a, b) => b.points - a.points || compareCountback(a.places, b.places) || a.first - b.first,
  );
  return rows.map((r, i) => ({
    position: i + 1,
    team: r.team,
    seats: [...r.seats].sort((a, b) => a - b),
    points: r.points,
    wins: r.places[0] ?? 0,
    places: r.places,
  }));
}

/** A season read back from storage, or null when the data is not one (old version, damaged, foreign). */
export function parseSeason(data: unknown): Season | null {
  if (!isRecord(data) || data.v !== 1) return null;
  const { cars, dist, rounds, results } = data;
  if (!isCount(cars) || typeof dist !== 'number' || !Number.isFinite(dist)) return null;
  if (!Array.isArray(rounds) || !Array.isArray(results)) return null;
  const specs: RoundSpec[] = [];
  for (const r of rounds as unknown[]) {
    if (!isRecord(r) || typeof r.track !== 'string' || typeof r.name !== 'string') return null;
    specs.push({ track: r.track, name: r.name, sprint: r.sprint === true });
  }
  let season: Season = { v: 1, cars, dist, rounds: specs, results: [] };
  for (const r of results as unknown[]) {
    if (!isRecord(r) || !isCount(r.round) || (r.kind !== 'gp' && r.kind !== 'sprint')) return null;
    if (!Array.isArray(r.rows)) return null;
    const rows: SeasonRow[] = [];
    for (const row of r.rows as unknown[]) {
      if (!isRecord(row) || !isCount(row.seat) || !isCount(row.position)) return null;
      const classified = row.classified === true;
      rows.push({
        seat: row.seat,
        position: row.position,
        classified,
        dnf: row.dnf === true,
        // recomputed: stored points never decide
        points: pointsFor(r.kind, row.position, classified),
      });
    }
    season = recordResult(season, r.round, r.kind, rows);
  }
  return season;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}
