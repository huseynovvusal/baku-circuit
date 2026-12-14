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
export type Overlay = 'title' | 'menu' | 'sessions' | 'pause' | 'settings' | 'controls';

/** Overlays that can be opened over another one. */
export type Panel = 'sessions' | 'settings' | 'controls';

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

/** A weekend from the start: practice first, the standard grid until qualifying sets one; the player drives. */
export function weekendStart(c: WeekendChoice): WeekendChoice {
  return { ...c, session: 'practice', grid: null, demo: false, weekend: true };
}

/** One race at once, from the standard grid, outside any weekend; the player drives. */
export function quickRace(c: WeekendChoice): WeekendChoice {
  const { weekend: _weekend, ...rest } = c;
  void _weekend;
  return { ...rest, session: 'race', grid: null, demo: false };
}

/**
 * Where a finished session leads: practice to qualifying, qualifying to the race (from its grid, the seats
 * given or the stored one), the race back to the menu. A single session goes to the menu too, unless it is
 * practice or qualifying, which still offer the next step.
 */
export function nextSession(c: WeekendChoice, grid?: readonly number[]): WeekendChoice {
  switch (c.session) {
    case 'practice':
      return { ...c, session: 'quali' };
    case 'quali':
      return { ...c, session: 'race', grid: grid ? [...grid] : 'quali' };
    default:
      return menuChoice(c);
  }
}

/** The main menu, keeping the race settings and dropping the weekend. */
export function menuChoice(c: WeekendChoice): WeekendChoice {
  const { weekend: _weekend, ...rest } = c;
  void _weekend;
  return { ...rest, session: 'menu', grid: null };
}

/** What the race results offer. */
export type RaceEndTarget = 'menu' | 'restart' | 'weekend';

export interface RaceEndAction {
  readonly label: string;
  readonly target: RaceEndTarget;
}

/** The buttons under the race results: a weekend ends at the menu or starts again; a single race may rerun. */
export function raceEndActions(c: WeekendChoice): readonly RaceEndAction[] {
  if (c.weekend === true)
    return [
      { label: 'MENYU ▸', target: 'menu' },
      { label: 'YENİ HƏFTƏSONU', target: 'weekend' },
    ];
  return [
    { label: 'MENYU ▸', target: 'menu' },
    { label: 'YENİDƏN', target: 'restart' },
  ];
}

/** The choice a race-end button starts, or null for a restart of this page. */
export function raceEndChoice(c: WeekendChoice, target: RaceEndTarget): WeekendChoice | null {
  if (target === 'menu') return menuChoice(c);
  if (target === 'weekend') return weekendStart(c);
  return null;
}
