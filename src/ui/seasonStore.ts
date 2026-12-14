import { mulberry32 } from '@/core/rng';
import {
  newSeason,
  nextEvent,
  parseSeason,
  pointsFor,
  recordResult,
  type RaceKind,
  type Season,
  type SeasonRow,
} from '@/race/Championship';
import type { KeyValueStore } from './settings';

/**
 * The championship season between pages, in localStorage. UI layer only: the race page writes a result
 * once its classification is final; nothing here reaches the simulation.
 */

export const SEASON_KEY = 'pgp.season';

export class SeasonStore {
  private current: Season | null;

  constructor(private readonly storage: KeyValueStore | null) {
    this.current = read(storage);
  }

  get season(): Season | null {
    return this.current;
  }

  /** Start a new season (the old one is gone). */
  start(cars: number, dist: number): Season {
    return this.save(newSeason(cars, dist));
  }

  clear(): void {
    this.current = null;
    try {
      this.storage?.setItem(SEASON_KEY, '');
    } catch {
      // private mode: nothing was kept
    }
  }

  /** Add a race result; a race that already has one is left as it is. */
  record(round: number, kind: RaceKind, rows: readonly SeasonRow[]): Season | null {
    const s = this.current;
    if (!s) return null;
    const next = recordResult(s, round, kind, rows);
    return next === s ? s : this.save(next);
  }

  private save(s: Season): Season {
    this.current = s;
    try {
      this.storage?.setItem(SEASON_KEY, JSON.stringify(s));
    } catch {
      // private mode or full: the season holds for this page
    }
    return s;
  }
}

function read(storage: KeyValueStore | null): Season | null {
  try {
    const text = storage?.getItem(SEASON_KEY) ?? null;
    return text === null || text === '' ? null : parseSeason(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

/**
 * A season with its first `rounds` rounds already raced, in a seeded shuffled order (`season=demo` in the
 * URL, for screenshots of the standings); kept in memory only.
 */
export function demoSeason(cars: number, dist: number, rounds = 3, seed = 7): Season {
  let s = newSeason(cars, dist);
  const rng = mulberry32(seed);
  for (let guard = 0; guard < 20; guard++) {
    const next = nextEvent(s);
    if (!next || next.round >= rounds) break;
    // the faster seats finish ahead more often: each seat's pace plus a seeded spread
    const order = Array.from({ length: cars }, (_, seat) => ({ seat, t: seat * 0.6 + rng() * 9 }))
      .sort((a, b) => a.t - b.t)
      .map((x) => x.seat);
    const kind = next.kind;
    const rows: SeasonRow[] = order.map((seat, i) => {
      const classified = rng() > 0.06;
      return {
        seat,
        position: i + 1,
        classified,
        dnf: !classified,
        points: pointsFor(kind, i + 1, classified),
      };
    });
    s = recordResult(s, next.round, kind, rows);
  }
  return s;
}
