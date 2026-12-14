import { SpeedProfile } from '@/ai/SpeedProfile';
import type { Game, GameOptions } from '@/game/Game';
import { SessionRules, type SkipTarget } from '@/game/SessionRules';
import { LIVERIES } from '@/models/car/liveries';
import { DRIVERS, driverFor, type DriverInfo } from '@/race/drivers';
import { SPRINT_POINTS } from '@/race/classification';
import { raceLaps, SPRINT_LAPS } from '@/race/raceDistance';
import { parseGrid } from '@/race/Session';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT } from '@/sim/Simulation';
import { teamColour } from '@/ui/format';
import { SessionHud, type SessionTag } from '@/ui/SessionHud';
import type { Track } from '@/world/track';
import type { PitLaneInfo } from '@/world/types';
import { menuChoice, nextSession } from './flow';
import { choiceQuery, GRID_STORE_KEY, readChoice, type WeekendChoice } from './weekend';

/** What the weekend adds to the plain game. */
export interface WeekendSetup {
  /** options that replace the game's own (session rules, grid, start on the real grid) */
  readonly options: Partial<GameOptions>;
  /** Once the game is built and before it starts: binds the session, adds its graphics; returns onFrame. */
  attach(game: Game, onFrame: () => void): () => void;
}

/**
 * Sessions from the URL: `session=menu|practice|quali|race`, `quali=short|ko`, `dist=`, `cars=`, `demo=1`,
 * `grid=quali|<seats>` (race grid), `skip=end|all|<seconds>` (fast-forward a timed session at once), `wk=1`
 * (part of a weekend). Without `session=` the game is the plain one. The menus, the pause and the way on
 * after a race are the shell's (shell.ts).
 */
export function weekendSetup(
  q: URLSearchParams,
  track: Track,
  pit: PitLaneInfo | null,
): WeekendSetup {
  const choice = readChoice(q);
  const num = (key: string): number | null => {
    const raw = q.get(key);
    const v = raw === null || raw === '' ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  };
  const frozen = num('t') !== null;
  const plain: WeekendSetup = {
    options: {},
    attach: (_game, onFrame) => onFrame,
  };
  if (!choice) return plain;
  // the main menu (shell.ts) over the autopilot racing behind it
  if (choice.session === 'menu') return { options: { demo: true }, attach: plain.attach };
  if (choice.session === 'race') {
    const grid = choice.grid === 'quali' ? storedGrid() : choice.grid;
    const at = num('at') ?? 0;
    return {
      options: {
        startAt: at,
        startSeed:
          at === 0 && num('lights') !== 0
            ? (num('seed') ?? (frozen ? 1 : Date.now() % 100000))
            : null,
        // the sprint: 17 laps (laps= still wins), sprint points
        laps:
          choice.sprint === true && num('laps') === null
            ? SPRINT_LAPS
            : raceLaps(num('laps'), choice.dist),
        ...(choice.sprint === true ? { points: SPRINT_POINTS } : {}),
        opponents: choice.cars - 1,
        ...(grid ? { grid } : {}),
      },
      attach: plain.attach,
    };
  }
  if (!pit) return plain;
  const rules = new SessionRules({
    kind: choice.session === 'practice' ? 'practice' : 'qualifying',
    // a sprint weekend's qualifying for the sprint is Sprint Qualifying, SQ1 to SQ3
    format: choice.sprint === true ? 'sprint' : choice.quali,
    track,
    pit,
    profile: new SpeedProfile(track, FORMULA_SPEC),
    dt: SIM_DT,
    humans: choice.demo ? [] : [0],
    playerId: 0,
    scale: num('scale') ?? 1,
  });
  rules.instant = frozen;
  return {
    options: { rules, startSeed: null, opponents: choice.cars - 1, demo: choice.demo },
    attach: (game, onFrame) => {
      const session = rules.bind(game.sim.cars, game.sim.tick);
      const root = document.getElementById('race-hud') ?? document.body;
      const hud = new SessionHud(root, rules, sessionTags(game), game.entries[0]?.car.id ?? 0, {
        race: (order) => {
          // from qualifying the way on (Sprint Qualifying leads to the sprint); a lone practice offers the race too
          go(
            choice.session === 'quali'
              ? nextSession(choice, order)
              : { ...choice, session: 'race', grid: [...order] },
          );
        },
        qualifying: () => {
          go(nextSession(choice));
        },
        menu: () => {
          go(menuChoice(choice));
        },
        weekend: choice.weekend === true,
      });
      const skip = skipTarget(q.get('skip'));
      if (skip) rules.startSkip(skip);
      let stored = false;
      return () => {
        hud.update();
        const grid = session.results;
        if (grid && !stored && rules.kind === 'qualifying') {
          stored = true;
          storeGrid(grid);
        }
        onFrame();
      };
    },
  };
}

/** `skip=end` (this segment), `skip=all` (the whole session) or seconds. */
function skipTarget(text: string | null): SkipTarget | null {
  if (text === null) return null;
  if (text === 'end') return 'segment';
  if (text === 'all') return 'session';
  const seconds = Number(text);
  return Number.isFinite(seconds) && seconds > 0 ? { ticks: Math.round(seconds / SIM_DT) } : null;
}

/** Start a session: its page, through the URL. */
export function go(choice: WeekendChoice): void {
  location.search = choiceQuery(choice);
}

/** The order of the last qualifying, kept for the race page; null without one. */
export function storedGrid(): number[] | null {
  try {
    return parseGrid(sessionStorage.getItem(GRID_STORE_KEY));
  } catch {
    return null;
  }
}

function storeGrid(grid: readonly number[]): void {
  try {
    sessionStorage.setItem(GRID_STORE_KEY, grid.join(','));
  } catch {
    // private mode: the race still runs, from the standard grid
  }
}

/** Name tags in the paint the cars wear, as the race graphics make them. */
function sessionTags(game: Game): Map<number, SessionTag> {
  const tags = new Map<number, SessionTag>();
  const used = new Set<DriverInfo>();
  game.entries.forEach(({ car, livery }, i) => {
    const seat = LIVERIES.findIndex((l) => l.team === livery.team && l.number === livery.number);
    let driver = driverFor(seat >= 0 ? seat : i);
    if (used.has(driver)) driver = DRIVERS.find((d) => !used.has(d)) ?? driver;
    used.add(driver);
    tags.set(car.id, {
      code: driver.code,
      first: driver.first,
      last: driver.last.toLocaleUpperCase('az'),
      teamName: livery.team.toLocaleUpperCase('az'),
      team: teamColour(livery.body, livery.trim),
    });
  });
  return tags;
}
