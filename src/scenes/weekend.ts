import { parseGrid, type QualiFormat } from '@/race/Session';
import { DISTANCE_SHARES } from '@/race/raceDistance';

/** The sessions the URL and the menu can start. */
export type SessionChoice = 'menu' | 'practice' | 'quali' | 'race';

/** A session to run and how: read from the URL (`?session=...`), written by the menu. */
export interface WeekendChoice {
  readonly session: SessionChoice;
  readonly quali: QualiFormat;
  /** race distance, percent of the full Grand Prix */
  readonly dist: number;
  /** cars on track, the player's included */
  readonly cars: number;
  /** the autopilot drives the player's car */
  readonly demo: boolean;
  /** race grid: the last qualifying ('quali'), seats pole first, or null for the standard order */
  readonly grid: 'quali' | readonly number[] | null;
  /** part of a weekend (practice, then qualifying, then the race): `wk=1`; left out for a single session */
  readonly weekend?: boolean;
}

export const DEFAULT_CHOICE: WeekendChoice = {
  session: 'race',
  quali: 'knockout',
  dist: 10,
  cars: 20,
  demo: false,
  grid: null,
};

/** Where the order of the last qualifying is kept between the qualifying page and the race page. */
export const GRID_STORE_KEY = 'pgp.qualiGrid';

const SESSIONS: Record<string, SessionChoice> = {
  menu: 'menu',
  practice: 'practice',
  fp: 'practice',
  quali: 'quali',
  qualifying: 'quali',
  q: 'quali',
  race: 'race',
};

/** The session asked for in the URL, or null without `session=` (the plain game, unchanged). */
export function readChoice(q: URLSearchParams): WeekendChoice | null {
  const session = SESSIONS[q.get('session') ?? ''];
  if (!session) return null;
  const num = (key: string): number | null => {
    const raw = q.get(key);
    const v = raw === null || raw === '' ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  };
  const gridText = q.get('grid');
  return {
    session,
    quali: q.get('quali') === 'short' ? 'short' : 'knockout',
    dist: num('dist') ?? DEFAULT_CHOICE.dist,
    cars: Math.max(1, Math.min(20, Math.round(num('cars') ?? DEFAULT_CHOICE.cars))),
    demo: q.get('demo') === '1',
    grid: gridText === 'quali' ? 'quali' : parseGrid(gridText),
    ...(q.get('wk') === '1' ? { weekend: true } : {}),
  };
}

/** The URL query that starts a choice. */
export function choiceQuery(c: WeekendChoice): string {
  const p = new URLSearchParams();
  p.set('session', c.session);
  if (c.session === 'quali') p.set('quali', c.quali === 'short' ? 'short' : 'ko');
  if (c.session !== 'practice') p.set('dist', String(c.dist));
  p.set('cars', String(c.cars));
  if (c.demo) p.set('demo', '1');
  if (c.session === 'race' && c.grid !== null)
    p.set('grid', c.grid === 'quali' ? 'quali' : c.grid.join(','));
  if (c.weekend === true) p.set('wk', '1');
  // commas stay readable
  return `?${p.toString().replace(/%2C/g, ',')}`;
}

/** The distances the menu offers. */
export const MENU_DISTANCES: readonly number[] = DISTANCE_SHARES;
