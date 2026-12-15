import type { GameSound } from '@/audio/GameSound';
import { browserPads, firstPad, held, PAD } from '@/drivers/GamepadDriver';
import type { Game } from '@/game/Game';
import { nextEvent, seasonRows, type RaceKind } from '@/race/Championship';
import { lapsForShare, SPRINT_LAPS } from '@/race/raceDistance';
import { ChampionshipPanel } from '@/ui/ChampionshipPanel';
import { ControlsHelp } from '@/ui/ControlsHelp';
import { icon } from '@/ui/icons';
import type { ShellScreen } from '@/ui/MenuList';
import { mainMenu, pauseMenu } from '@/ui/menuScreens';
import { SessionMenu } from '@/ui/SessionMenu';
import { SettingsPanel } from '@/ui/SettingsPanel';
import { replayNote } from '@/ui/replayStore';
import { demoSeason, SeasonStore } from '@/ui/seasonStore';
import { browserStorage, SettingsStore, zoomLevels, type Settings } from '@/ui/settings';
import { TitleScreen, type TitleInfo } from '@/ui/TitleScreen';
import {
  menuChoice,
  quickRace,
  raceEndActions,
  raceEndChoice,
  seasonWeekend,
  UiFlow,
  weekendStart,
  type EntryScreen,
  type Overlay,
} from './flow';
import { DEFAULT_CHOICE, type WeekendChoice } from './weekend';
import { go, storedGrid } from './weekendScene';

export interface ShellOptions {
  readonly game: Game;
  readonly sound: GameSound | null;
  readonly entry: EntryScreen;
  /** the session of this page; null for the plain game */
  readonly choice: WeekendChoice | null;
  readonly title: TitleInfo;
  /** a frozen screenshot (t=): no first-run help, no pad */
  readonly frozen: boolean;
  /** the player drives, not the autopilot */
  readonly human: boolean;
  /** practice or qualifying: the session graphics have their own end panel */
  readonly timed: boolean;
  /** a replay is playing: no race-end buttons, nothing goes to the championship */
  readonly replay?: boolean;
  /** open the replay of this race (once it is kept); left out when the race is not recorded */
  readonly watchReplay?: () => Promise<boolean>;
  /** the standings show a made-up season (`season=demo`, screenshots); nothing is stored */
  readonly demoSeason?: boolean;
}

/** Pad buttons the menus read, and the key each one stands for. */
const PAD_KEYS: readonly (readonly [number, string])[] = [
  [PAD.a, 'Enter'],
  [PAD.up, 'ArrowUp'],
  [PAD.down, 'ArrowDown'],
  [PAD.left, 'ArrowLeft'],
  [PAD.right, 'ArrowRight'],
];

/**
 * The product loop round the game: title, main menu, pause (Esc or the pad's Start), settings, controls
 * help and the way on after a race. Draws what the UiFlow says and applies the stored settings to the game,
 * its camera and its sound. Never touches the simulation beyond the game's pause flag.
 */
export class Shell {
  private readonly flow: UiFlow;
  private readonly store = new SettingsStore(browserStorage());
  private readonly seasons = new SeasonStore(browserStorage());
  private resultStored = false;
  private readonly choice: WeekendChoice;
  private screen: ShellScreen | null = null;
  private sessions: SessionMenu | null = null;
  private shownFor: Overlay | null = null;
  private raceEndShown = false;
  private readonly padDown = new Set<number>();

  constructor(private readonly o: ShellOptions) {
    this.choice = o.choice ?? DEFAULT_CHOICE;
    const help = o.entry === 'game' && o.human && !o.frozen && !this.store.settings.helpSeen;
    this.flow = new UiFlow(o.entry, help);
    this.apply(this.store.settings);
    this.store.onChange((s) => {
      this.apply(s);
    });
    this.flow.onChange(() => {
      this.render();
    });
    window.addEventListener('keydown', (e) => {
      this.onKey(e);
    });
    this.render();
    // session=menu&panel=season|sessions: the menu page opens with that panel up
    const panel = o.choice?.panel;
    if (panel && o.entry === 'menu') this.flow.open(panel);
    if (!o.frozen) this.pollPad();
  }

  /** The game's per-frame callback with the race-end check added. */
  wrap(onFrame: () => void): () => void {
    return () => {
      const results = this.o.game.race.results;
      if (results && !this.o.timed && !this.o.replay) {
        if (!this.resultStored) this.storeResult();
        if (!this.raceEndShown) this.showRaceEnd();
      }
      onFrame();
    };
  }

  /** A championship race's final classification goes to the season (once; a reload adds nothing). */
  private storeResult(): void {
    this.resultStored = true;
    const c = this.o.choice;
    const results = this.o.game.race.results;
    if (!c || c.round === undefined || c.session !== 'race' || !results) return;
    const kind: RaceKind = c.sprint === true ? 'sprint' : 'gp';
    this.seasons.record(c.round, kind, seasonRows(results, kind));
  }

  private apply(s: Settings): void {
    this.o.sound?.setLevels({ master: s.master, engine: s.engine, ambience: s.ambience });
    this.o.game.zoomFilter = (levels) => zoomLevels(levels, s.camera);
    document.documentElement.classList.toggle('pg-hud-off', !s.hud);
  }

  private onKey(e: KeyboardEvent): void {
    // the session menu reads its own keys (Enter starts, Esc closes)
    if (this.flow.top === 'sessions') return;
    if (e.code === 'Escape') {
      if (!e.repeat) this.flow.escape();
      e.preventDefault();
      return;
    }
    if (this.screen?.key?.(e.code)) e.preventDefault();
  }

  private render(): void {
    const top = this.flow.top;
    const paused = this.flow.paused;
    this.o.game.paused = paused;
    this.o.sound?.setPaused(paused);
    document.documentElement.classList.toggle('pg-menus', this.flow.inMenus);
    document.documentElement.dataset.overlay = top ?? 'none';
    if (top === this.shownFor) return;
    this.shownFor = top;
    this.screen?.dispose?.();
    this.screen?.root.remove();
    this.screen = null;
    this.sessions?.remove();
    this.sessions = null;
    if (top === 'season') {
      this.screen = this.seasonPanel();
      document.body.append(this.screen.root);
      return;
    }
    if (top === 'sessions') {
      const menu = new SessionMenu(document.body, this.choice, {
        qualiGrid: storedGrid() !== null,
        start: go,
        close: () => {
          this.flow.back();
        },
      });
      // above the loading screen, like the other menus
      menu.root.style.zIndex = '60';
      this.sessions = menu;
      return;
    }
    this.screen = top === null ? null : this.build(top);
    if (this.screen) document.body.append(this.screen.root);
  }

  /** The standings: the stored season (or a made-up one for screenshots), next race, new season. */
  private seasonPanel(): ShellScreen {
    const c = this.choice;
    const demo = this.o.demoSeason === true;
    const season = demo ? demoSeason(c.cars, c.dist) : this.seasons.season;
    return new ChampionshipPanel(
      season,
      {
        next: (event) => {
          if (season) go(seasonWeekend(c, season, event));
        },
        restart: () => {
          this.seasons.start(c.cars, c.dist);
          // build the panel again for the new season
          this.shownFor = null;
          this.render();
        },
        back: () => {
          this.flow.back();
        },
      },
      demo ? 'DEMO MÖVSÜM · SAXLANMIR' : '',
    );
  }

  private build(top: Exclude<Overlay, 'sessions' | 'season'>): ShellScreen {
    const flow = this.flow;
    switch (top) {
      case 'title':
        return new TitleScreen(this.o.title, () => {
          flow.continueFromTitle();
        });
      case 'menu': {
        const c = this.choice;
        const replay = replayNote();
        return mainMenu(
          {
            weekend: () => {
              go(weekendStart(c));
            },
            quickRace: () => {
              go(quickRace(c));
            },
            season: () => {
              flow.open('season');
            },
            sessions: () => {
              flow.open('sessions');
            },
            ...(replay
              ? {
                  replay: () => {
                    location.search = '?scene=replay';
                  },
                }
              : {}),
            settings: () => {
              flow.open('settings');
            },
            controls: () => {
              flow.open('controls');
            },
          },
          {
            quickRace: `${String(c.dist)}% · ${String(lapsForShare(c.dist))} DÖVRƏ · ${String(c.cars)} MAŞIN · STANDART START`,
            season: seasonLine(this.seasons),
            ...(replay
              ? {
                  replay: `SON YARIŞ · ${String(replay.cars)} MAŞIN · ${String(replay.laps)} DÖVRƏ · ${(replay.bytes / 1048576).toFixed(1)} MB`,
                }
              : {}),
          },
        );
      }
      case 'pause':
        return pauseMenu(
          {
            resume: () => {
              flow.resume();
            },
            restart: () => {
              location.reload();
            },
            settings: () => {
              flow.open('settings');
            },
            controls: () => {
              flow.open('controls');
            },
            menu: () => {
              go(menuChoice(this.choice));
            },
          },
          this.o.replay ? 'TƏKRAR' : sessionName(this.o.choice),
        );
      case 'settings':
        return new SettingsPanel(this.store, () => {
          flow.back();
        });
      case 'controls': {
        const first = flow.playing && !this.store.settings.helpSeen;
        // seen once it is up, however it is closed
        if (!this.store.settings.helpSeen) this.store.update({ helpSeen: true });
        return new ControlsHelp(() => {
          flow.back();
        }, first);
      }
    }
  }

  /** Buttons under the race results: on to the menu, a rerun or a new weekend. */
  private showRaceEnd(): void {
    const panel = document.querySelector('#race-hud .result.on:not(.ss-result)');
    if (!panel) return;
    this.raceEndShown = true;
    const foot = document.createElement('div');
    foot.className = 'ss-actions pg-race-end';
    const watch = this.o.watchReplay;
    for (const a of raceEndActions(this.choice, watch !== undefined)) {
      const b = document.createElement('button');
      b.type = 'button';
      // a way on ("MENYU ▸") gets the chevron icon instead of the text arrow
      const onward = a.label.endsWith(' ▸');
      b.textContent = onward ? a.label.slice(0, -2) : a.label;
      if (onward) b.append(icon('chevronRight'));
      b.addEventListener('click', () => {
        if (a.target === 'replay') {
          void watch?.().then((ok) => {
            if (!ok) b.textContent = 'TƏKRAR SAXLANMADI';
          });
          return;
        }
        const next = raceEndChoice(this.choice, a.target);
        if (next) go(next);
        else location.reload();
      });
      foot.append(b);
    }
    panel.append(foot);
  }

  /** Pad buttons for the menus and Start for pause, read every frame (the race loop may not run yet). */
  private pollPad(): void {
    const tick = (): void => {
      const pad = firstPad(browserPads);
      if (pad) {
        const pressed = (button: number): boolean => {
          const now = held(pad, button);
          const was = this.padDown.has(button);
          if (now) this.padDown.add(button);
          else this.padDown.delete(button);
          return now && !was;
        };
        const start = pressed(PAD.start);
        const back = pressed(PAD.b);
        const keys = PAD_KEYS.filter(([b]) => pressed(b)).map(([, k]) => k);
        const top = this.flow.top;
        if (start) {
          if (top === 'title') this.flow.continueFromTitle();
          else this.flow.escape();
        } else if (top !== null) {
          if (back) {
            if (top === 'sessions') this.flow.back();
            else this.flow.escape();
          }
          for (const k of keys) {
            if (this.sessions) this.sessions.key(k);
            else this.screen?.key?.(k);
          }
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

/** The pause menu's head: what is being driven. */
function sessionName(c: WeekendChoice | null): string {
  if (!c) return 'SƏRBƏST SÜRÜŞ';
  const sprint = c.sprint === true;
  const name =
    c.session === 'practice'
      ? 'MƏŞQ'
      : c.session === 'quali'
        ? sprint
          ? 'SPRİNT KVALİFİKASİYASI'
          : 'KVALİFİKASİYA'
        : sprint
          ? `SPRİNT · ${String(SPRINT_LAPS)} DÖVRƏ`
          : 'YARIŞ';
  const where =
    c.round !== undefined ? `RAUND ${String(c.round + 1)}` : c.weekend === true ? 'HƏFTƏSONU' : '';
  return where ? `${where} · ${name}` : name;
}

/** The main menu's line under ÇEMPİONAT: where the season stands. */
function seasonLine(store: SeasonStore): string {
  const s = store.season;
  if (!s) return 'YENİ MÖVSÜM · 6 RAUND, 2 SPRİNT';
  const next = nextEvent(s);
  if (!next) return 'MÖVSÜM BİTDİ · CƏDVƏL';
  const kind = next.kind === 'sprint' ? 'SPRİNT' : 'QRAN PRİ';
  return `RAUND ${String(next.round + 1)} / ${String(s.rounds.length)} · NÖVBƏTİ: ${kind}`;
}
