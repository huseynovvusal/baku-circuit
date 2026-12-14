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
  /** the weekend has a sprint (practice, Sprint Qualifying, sprint, qualifying, Grand Prix): `fmt=sprint` */
  readonly format?: 'sprint';
  /** this session is the sprint part: Sprint Qualifying (SQ1-SQ3) or the 17-lap sprint: `sprint=1` */
  readonly sprint?: boolean;
  /** a round of the championship (0-based): its race results go to the standings: `round=<n>` */
  readonly round?: number;
  /** the menu opens with this panel up: `panel=season|sessions` */
  readonly panel?: MenuPanel;
}

/** Panels the menu page can open with. */
export type MenuPanel = 'season' | 'sessions';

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

const PANELS: readonly MenuPanel[] = ['season', 'sessions'];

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
  const round = num('round');
  const panel = PANELS.find((p) => p === q.get('panel'));
  return {
    session,
    quali: q.get('quali') === 'short' ? 'short' : 'knockout',
    dist: num('dist') ?? DEFAULT_CHOICE.dist,
    cars: Math.max(1, Math.min(20, Math.round(num('cars') ?? DEFAULT_CHOICE.cars))),
    demo: q.get('demo') === '1',
    grid: gridText === 'quali' ? 'quali' : parseGrid(gridText),
    ...(q.get('wk') === '1' ? { weekend: true } : {}),
    ...(q.get('fmt') === 'sprint' ? { format: 'sprint' as const } : {}),
    ...(q.get('sprint') === '1' ? { sprint: true } : {}),
    ...(round !== null && Number.isInteger(round) && round >= 0 ? { round } : {}),
    ...(panel ? { panel } : {}),
  };
}

/** The URL query that starts a choice. */
export function choiceQuery(c: WeekendChoice): string {
  const p = new URLSearchParams();
  p.set('session', c.session);
  if (c.session === 'quali') p.set('quali', c.quali === 'short' ? 'short' : 'ko');
  // a weekend keeps its race distance through practice and the sprint, for the Grand Prix at its end
  if ((c.session !== 'practice' && c.sprint !== true) || c.weekend === true)
    p.set('dist', String(c.dist));
  p.set('cars', String(c.cars));
  if (c.demo) p.set('demo', '1');
  if (c.session === 'race' && c.grid !== null)
    p.set('grid', c.grid === 'quali' ? 'quali' : c.grid.join(','));
  if (c.weekend === true) p.set('wk', '1');
  if (c.format === 'sprint') p.set('fmt', 'sprint');
  if (c.sprint === true && c.session !== 'menu') p.set('sprint', '1');
  if (c.round !== undefined) p.set('round', String(c.round));
  if (c.panel && c.session === 'menu') p.set('panel', c.panel);
  // commas stay readable
  return `?${p.toString().replace(/%2C/g, ',')}`;
}

/** The distances the menu offers. */
export const MENU_DISTANCES: readonly number[] = DISTANCE_SHARES;
