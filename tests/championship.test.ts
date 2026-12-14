import { describe, expect, it } from 'vitest';
import {
  compareCountback,
  DEFAULT_CALENDAR,
  driverStandings,
  newSeason,
  nextEvent,
  parseSeason,
  pointsFor,
  recordResult,
  roundsDone,
  seasonRows,
  teamStandings,
  type RaceKind,
  type Season,
  type SeasonRow,
} from '@/race/Championship';
import { classify, POINTS, SPRINT_POINTS } from '@/race/classification';
import { SPRINT_LAPS } from '@/race/raceDistance';
import { sessionSegments } from '@/race/Session';

/** Rows for a finishing order of seats; every car classified unless listed in `out`. */
function rows(kind: RaceKind, order: readonly number[], out: readonly number[] = []): SeasonRow[] {
  return order.map((seat, i) => {
    const classified = !out.includes(seat);
    return {
      seat,
      position: i + 1,
      classified,
      dnf: !classified,
      points: pointsFor(kind, i + 1, classified),
    };
  });
}

/** Seats 0..5 in three teams of two: seat s races for team s % 3. */
const teamOf = (seat: number): string => ['Alov', 'Qobustan', 'Naftalan'][seat % 3] ?? '?';

describe('points', () => {
  it('uses the 2026 tables: Grand Prix to P10, sprint to P8, no fastest-lap point', () => {
    expect(POINTS).toEqual([25, 18, 15, 12, 10, 8, 6, 4, 2, 1]);
    expect(SPRINT_POINTS).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
    expect([1, 2, 10, 11].map((p) => pointsFor('gp', p, true))).toEqual([25, 18, 1, 0]);
    expect([1, 8, 9].map((p) => pointsFor('sprint', p, true))).toEqual([8, 1, 0]);
    expect(pointsFor('gp', 1, false)).toBe(0);
  });

  it('classifies a sprint with the sprint table', () => {
    const rec = (carId: number, t: number) => ({
      carId,
      laps: 3,
      lineTimes: [100, 200, t],
      penalty: 0,
      status: 'finished' as const,
      progress: 3000,
    });
    const res = classify([rec(0, 300), rec(1, 301), rec(2, 302)], SPRINT_POINTS);
    expect(res.map((r) => r.points)).toEqual([8, 7, 6]);
    expect(seasonRows(res, 'sprint').map((r) => r.points)).toEqual([8, 7, 6]);
    expect(seasonRows(res, 'gp').map((r) => r.points)).toEqual([25, 18, 15]);
  });

  it('runs a 17-lap sprint after a shorter SQ1 / SQ2 / SQ3', () => {
    expect(SPRINT_LAPS).toBe(17);
    const sq = sessionSegments('qualifying', 'sprint', 20, 1 / 120);
    const q = sessionSegments('qualifying', 'knockout', 20, 1 / 120);
    expect(sq.map((s) => s.name)).toEqual(['SQ1', 'SQ2', 'SQ3']);
    expect(sq.map((s) => s.cut)).toEqual(q.map((s) => s.cut));
    sq.forEach((s, i) => expect(s.ticks).toBeLessThan(q[i]?.ticks ?? 0));
  });
});

describe('season', () => {
  it('runs the rounds in order, the sprint before the Grand Prix, each race once', () => {
    let s: Season = newSeason(6, 10);
    expect(s.rounds).toEqual(DEFAULT_CALENDAR);
    expect(nextEvent(s)).toEqual({ round: 0, kind: 'gp' });
    s = recordResult(s, 0, 'gp', rows('gp', [0, 1, 2, 3, 4, 5]));
    expect(nextEvent(s)).toEqual({ round: 1, kind: 'sprint' });
    // a second result for the same race (a reload after the flag) changes nothing
    expect(recordResult(s, 0, 'gp', rows('gp', [5, 4, 3, 2, 1, 0]))).toBe(s);
    // and a sprint where the round has none is refused
    expect(recordResult(s, 0, 'sprint', rows('sprint', [0]))).toBe(s);
    s = recordResult(s, 1, 'sprint', rows('sprint', [3, 0, 1, 2, 4, 5]));
    expect(nextEvent(s)).toEqual({ round: 1, kind: 'gp' });
    expect(roundsDone(s)).toBe(1);
    const d = driverStandings(s, teamOf);
    expect(d.map((x) => [x.seat, x.points])).toEqual([
      [0, 32],
      [1, 24],
      [2, 20],
      [3, 20],
      [4, 14],
      [5, 11],
    ]);
  });

  it('breaks a points tie on Grand Prix wins, then seconds, and leaves sprints out of the countback', () => {
    let s = newSeason(4, 10, [
      { track: 'baku', name: 'BAKI', sprint: false },
      { track: 'baku', name: 'BAKI', sprint: true },
      { track: 'baku', name: 'BAKI', sprint: false },
    ]);
    // seat 1 wins round 1, seat 0 wins round 3; seat 2 is second twice
    s = recordResult(s, 0, 'gp', rows('gp', [1, 2, 0, 3]));
    s = recordResult(s, 1, 'sprint', rows('sprint', [3, 0, 1, 2]));
    s = recordResult(s, 1, 'gp', rows('gp', [3, 1, 0, 2]));
    s = recordResult(s, 2, 'gp', rows('gp', [0, 2, 3, 1]));
    const d = driverStandings(s, teamOf);
    const pts = new Map(d.map((x) => [x.seat, x.points]));
    // 0: 15 + 7 + 15 + 25 = 62; 1: 25 + 6 + 18 + 12 = 61; 2: 18 + 5 + 12 + 18 = 53; 3: 12 + 8 + 25 + 15 = 60
    expect([0, 1, 2, 3].map((x) => pts.get(x))).toEqual([62, 61, 53, 60]);
    expect(d.map((x) => x.seat)).toEqual([0, 1, 3, 2]);
    expect(d[0]?.wins).toBe(1);
    expect(d[2]?.wins).toBe(1);

    // equal points: wins decide; equal wins: second places
    expect(compareCountback([1, 0, 2], [1, 1, 0])).toBeGreaterThan(0);
    expect(compareCountback([2], [1, 5])).toBeLessThan(0);
    expect(compareCountback([0, 1], [0, 1, 0])).toBe(0);
    // a sprint win does not count as a win
    let t = newSeason(2, 10, [{ track: 'baku', name: 'BAKI', sprint: true }]);
    t = recordResult(t, 0, 'sprint', rows('sprint', [1, 0]));
    t = recordResult(t, 0, 'gp', rows('gp', [0, 1]));
    const td = driverStandings(t, teamOf);
    expect(td.map((x) => [x.seat, x.points, x.wins])).toEqual([
      [0, 32, 1],
      [1, 26, 0],
    ]);
  });

  it('a full countback: equal points and places fall back to seat order', () => {
    let s = newSeason(5, 10, [
      { track: 'baku', name: 'BAKI', sprint: false },
      { track: 'baku', name: 'BAKI', sprint: false },
    ]);
    s = recordResult(s, 0, 'gp', rows('gp', [1, 3, 2, 0, 4], [4]));
    s = recordResult(s, 1, 'gp', rows('gp', [4, 0, 1, 3, 2]));
    // 1: 40; 0 and 3: 30 with one second and one fourth each; 4 and 2: 25, seat 4 has the win
    expect(driverStandings(s, teamOf).map((x) => [x.seat, x.points])).toEqual([
      [1, 40],
      [0, 30],
      [3, 30],
      [4, 25],
      [2, 25],
    ]);
  });

  it('ties without a countback stay in seat order; unclassified cars score nothing', () => {
    let s = newSeason(3, 10, [{ track: 'baku', name: 'BAKI', sprint: false }]);
    s = recordResult(s, 0, 'gp', rows('gp', [2, 1, 0], [2, 1, 0]));
    expect(driverStandings(s, teamOf).map((x) => [x.seat, x.points])).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
    ]);
  });

  it('adds both cars of a team, with the countback over all its cars', () => {
    let s = newSeason(6, 10, [{ track: 'baku', name: 'BAKI', sprint: false }]);
    // Alov: seats 0, 3; Qobustan: 1, 4; Naftalan: 2, 5
    s = recordResult(s, 0, 'gp', rows('gp', [1, 0, 3, 2, 5, 4]));
    const t = teamStandings(s, teamOf);
    // 33 each: Qobustan has the win
    expect(t.map((x) => [x.team, x.points])).toEqual([
      ['Qobustan', 33],
      ['Alov', 33],
      ['Naftalan', 22],
    ]);
    s = recordResult(newSeason(6, 10, s.rounds), 0, 'gp', rows('gp', [0, 1, 4, 3, 2, 5]));
    // Alov 25 + 12 = 37, Qobustan 18 + 15 = 33
    expect(teamStandings(s, teamOf)[0]?.team).toBe('Alov');
    expect(teamStandings(s, teamOf)[0]?.seats).toEqual([0, 3]);
  });

  it('reads back what it stores and refuses foreign data', () => {
    let s = newSeason(4, 25);
    s = recordResult(s, 0, 'gp', rows('gp', [3, 2, 1, 0]));
    const back = parseSeason(JSON.parse(JSON.stringify(s)) as unknown);
    expect(back).toEqual(s);
    expect(parseSeason({ v: 2 })).toBeNull();
    expect(parseSeason('x')).toBeNull();
    // stored points never decide: they are recomputed from the place
    const forged = JSON.parse(JSON.stringify(s)) as { results: { rows: { points: number }[] }[] };
    const first = forged.results[0]?.rows[0];
    if (first) first.points = 999;
    expect(parseSeason(forged)?.results[0]?.rows[0]?.points).toBe(25);
  });
});
