import type { Season, SeasonEvent } from '@/race/Championship';
import type { WeekendChoice } from './weekend';

/**
 * The product loop as pure state: which screen the page opens on, which overlay is up (title, main menu,
 * session menu, pause, settings, controls help), whether the game is paused, and where each session leads
 * (practice, then qualifying, then the race, then the menu). No DOM: the shell (shell.ts) draws what this
 * says.
 */

/** What a page opens on: the title (bare URL), the main menu (`session=menu`) or the game (anything else). */
export type EntryScreen = 'title' | 'menu' | 'game';

export function entryScreen(q: URLSearchParams): EntryScreen {
  if ([...q.keys()].length === 0) return 'title';
  return q.get('session') === 'menu' ? 'menu' : 'game';
}

/** A screen over the game. 'title' and 'menu' are the bottom of the menu pages; the others stack on top. */
export type Overlay = 'title' | 'menu' | 'sessions' | 'season' | 'pause' | 'settings' | 'controls';

/** Overlays that can be opened over another one. */
export type Panel = 'sessions' | 'season' | 'settings' | 'controls';

/** The overlay stack: menu pages keep their base screen, the game runs while nothing is up. */
export class UiFlow {
  private readonly stack: Overlay[];
  private readonly listeners: (() => void)[] = [];
  /** the page runs a race behind menus only, or the player's own session */
  readonly playing: boolean;

  constructor(entry: EntryScreen, firstRunHelp = false) {
    this.playing = entry === 'game';
    this.stack = entry === 'title' ? ['title'] : entry === 'menu' ? ['menu'] : [];
    if (firstRunHelp && this.playing) this.stack.push('controls');
  }

  get top(): Overlay | null {
    return this.stack[this.stack.length - 1] ?? null;
  }

  /** The overlays, bottom first. */
  get screens(): readonly Overlay[] {
    return this.stack;
  }

  /** The player's session stands still while anything is over it. */
  get paused(): boolean {
    return this.playing && this.stack.length > 0;
  }

  /** On the title or the main menu (the race behind them is only a backdrop). */
  get inMenus(): boolean {
    return !this.playing;
  }

  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  /** Esc (or the pad's Start): pause, resume, or close the panel on top. Nothing on the title or menu. */
  escape(): void {
    const top = this.top;
    if (top === null) {
      if (this.playing) this.push('pause');
    } else if (top === 'title' || top === 'menu') return;
    else this.back();
  }

  /** From the title to the main menu. */
  continueFromTitle(): void {
    if (this.top !== 'title') return;
    this.stack[this.stack.length - 1] = 'menu';
    this.changed();
  }

  open(panel: Panel): void {
    if (this.top === 'title' || (this.top === null && !this.playing)) return;
    if (this.top === panel) return;
    this.push(panel);
  }

  /** Close the top panel; the base menu screen and the title stay. */
  back(): void {
    const top = this.top;
    if (top === null || top === 'title' || top === 'menu') return;
    this.stack.pop();
    this.changed();
  }

  /** Back to the session from anything over it. */
  resume(): void {
    if (!this.playing || this.stack.length === 0) return;
    this.stack.length = 0;
    this.changed();
  }

  private push(o: Overlay): void {
    this.stack.push(o);
    this.changed();
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }
}

/** The race settings of a choice without anything that ties it to a weekend, a round or a panel. */
function settingsOf(c: WeekendChoice): WeekendChoice {
  const { weekend: _w, format: _f, sprint: _s, round: _r, panel: _p, ...rest } = c;
  void [_w, _f, _s, _r, _p];
  return rest;
}

/**
 * A weekend from the start: practice first, the standard grid until qualifying sets one; the player drives.
 * `sprint`: a sprint weekend (practice, Sprint Qualifying, sprint, qualifying, Grand Prix).
 */
export function weekendStart(c: WeekendChoice, sprint = c.format === 'sprint'): WeekendChoice {
  const { sprint: _s, panel: _p, ...rest } = c;
  void [_s, _p];
  return {
    ...rest,
    session: 'practice',
    grid: null,
    demo: false,
    weekend: true,
    ...(sprint ? { format: 'sprint' as const } : {}),
  };
}

/** One race at once, from the standard grid, outside any weekend; the player drives. A sprint stays one. */
export function quickRace(c: WeekendChoice): WeekendChoice {
  return {
    ...settingsOf(c),
    session: 'race',
    grid: null,
    demo: false,
    ...(c.sprint === true ? { sprint: true } : {}),
  };
}

/**
 * The weekend of a championship round, at the race the season needs next: the round's practice, or (the
 * sprint already run) the qualifying for its Grand Prix. Field and distance are the season's.
 */
export function seasonWeekend(c: WeekendChoice, season: Season, next: SeasonEvent): WeekendChoice {
  const spec = season.rounds[next.round];
  const base: WeekendChoice = {
    ...settingsOf(c),
    cars: season.cars,
    dist: season.dist,
    round: next.round,
  };
  const start = weekendStart(base, spec?.sprint === true);
  if (spec?.sprint === true && next.kind === 'gp') return { ...start, session: 'quali' };
  return start;
}

/**
 * Where a finished session leads: practice to qualifying (Sprint Qualifying on a sprint weekend), qualifying
 * to the race (from its grid, the seats given or the stored one), the sprint to the Grand Prix qualifying,
 * the Grand Prix back to the menu (to the standings in a season). A single session goes to the menu too,
 * unless it is practice or qualifying, which still offer the next step.
 */
export function nextSession(c: WeekendChoice, grid?: readonly number[]): WeekendChoice {
  switch (c.session) {
    case 'practice':
      return { ...c, session: 'quali', ...(c.format === 'sprint' ? { sprint: true } : {}) };
    case 'quali':
      return { ...c, session: 'race', grid: grid ? [...grid] : 'quali' };
    default:
      if (c.sprint === true && c.weekend === true) {
        const { sprint: _s, ...rest } = c;
        void _s;
        return { ...rest, session: 'quali', grid: null };
      }
      return c.round !== undefined ? seasonMenu(c) : menuChoice(c);
  }
}

/** The main menu, keeping the race settings and dropping the weekend. */
export function menuChoice(c: WeekendChoice): WeekendChoice {
  return { ...settingsOf(c), session: 'menu', grid: null };
}

/** The main menu with the championship standings up. */
export function seasonMenu(c: WeekendChoice): WeekendChoice {
  return { ...menuChoice(c), panel: 'season' };
}

/** What the race results offer. */
export type RaceEndTarget = 'menu' | 'restart' | 'weekend' | 'next' | 'season' | 'replay';

export interface RaceEndAction {
  readonly label: string;
  readonly target: RaceEndTarget;
}

/**
 * The buttons under the race results: a sprint of a weekend leads on to qualifying; a championship Grand
 * Prix to the standings; a weekend ends at the menu or starts again; a single race may rerun. `replay`: the
 * race was saved as a replay, so it can be watched.
 */
export function raceEndActions(c: WeekendChoice, replay = false): readonly RaceEndAction[] {
  const watch: readonly RaceEndAction[] = replay ? [{ label: 'TƏKRAR', target: 'replay' }] : [];
  if (c.sprint === true && c.weekend === true)
    return [
      { label: 'KVALİFİKASİYA ▸', target: 'next' },
      ...watch,
      c.round !== undefined
        ? { label: 'ÇEMPİONAT', target: 'season' }
        : { label: 'MENYU', target: 'menu' },
    ];
  if (c.round !== undefined)
    return [
      { label: 'ÇEMPİONAT ▸', target: 'season' },
      ...watch,
      { label: 'MENYU', target: 'menu' },
    ];
  if (c.weekend === true)
    return [
      { label: 'MENYU ▸', target: 'menu' },
      ...watch,
      { label: 'YENİ HƏFTƏSONU', target: 'weekend' },
    ];
  return [{ label: 'MENYU ▸', target: 'menu' }, ...watch, { label: 'YENİDƏN', target: 'restart' }];
}

/** The choice a race-end button starts, or null for one that is not a session (restart, replay). */
export function raceEndChoice(c: WeekendChoice, target: RaceEndTarget): WeekendChoice | null {
  if (target === 'menu') return menuChoice(c);
  if (target === 'weekend') return weekendStart(settingsOf(c), c.format === 'sprint');
  if (target === 'next') return nextSession(c);
  if (target === 'season') return seasonMenu(c);
  return null;
}
