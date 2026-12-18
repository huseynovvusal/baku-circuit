import { card, hintLine, layer, MenuList, type MenuItem, type ShellScreen } from './MenuList';

/** A screen made of one list of choices in a card. */
class ListScreen implements ShellScreen {
  readonly root: HTMLElement;
  private readonly list: MenuList;

  constructor(
    kind: 'pg-shade' | 'pg-side',
    title: string,
    sub: string,
    items: readonly MenuItem[],
    foot: readonly (string | HTMLElement)[],
  ) {
    this.list = new MenuList(items);
    this.root = layer(kind, card(title, sub, this.list.root, foot));
  }

  key(code: string): boolean {
    return this.list.key(code);
  }
}

export interface MainMenuActions {
  readonly weekend: () => void;
  readonly quickRace: () => void;
  readonly season: () => void;
  readonly sessions: () => void;
  /** watch the last race again; left out when none is kept */
  readonly replay?: () => void;
  readonly settings: () => void;
  readonly controls: () => void;
}

/** The lines under the menu entries that depend on what is stored. */
export interface MainMenuText {
  readonly quickRace: string;
  /** "RAUND 2 / 6 · SPRİNT" or how to start one */
  readonly season: string;
  /** what the last replay is */
  readonly replay?: string;
}

/** The main menu at the left, the race running behind it. */
export function mainMenu(a: MainMenuActions, text: MainMenuText): ShellScreen {
  const hint = hintLine([
    [['UP', 'DOWN'], 'SEÇ'],
    [['ENTER'], 'TƏSDİQ'],
  ]);
  const credit = document.createElement('span');
  credit.className = 'pg-osm';
  credit.textContent = '© OpenStreetMap contributors';
  return new ListScreen(
    'pg-side',
    'BAKU CIRCUIT',
    'QRAN PRİ 2026',
    [
      {
        label: 'HƏFTƏSONU',
        sub: 'MƏŞQ · KVALİFİKASİYA · YARIŞ',
        icon: 'flag',
        act: a.weekend,
      },
      { label: 'TEZ YARIŞ', sub: text.quickRace, icon: 'play', act: a.quickRace },
      { label: 'ÇEMPİONAT', sub: text.season, icon: 'trophy', act: a.season },
      {
        label: 'SESSİYA SEÇ',
        sub: 'İSTƏNİLƏN SESSİYA, SPRİNT DƏ',
        icon: 'calendar',
        act: a.sessions,
      },
      ...(a.replay
        ? [
            {
              label: 'TƏKRAR',
              sub: text.replay ?? 'SON YARIŞ',
              icon: 'rewind' as const,
              act: a.replay,
            },
          ]
        : []),
      { label: 'AYARLAR', sub: 'SƏS · KAMERA · QRAFİKA', icon: 'settings', act: a.settings },
      { label: 'İDARƏETMƏ', sub: 'KLAVİATURA VƏ GEYMPAD', icon: 'gamepad', act: a.controls },
    ],
    [hint, credit],
  );
}

export interface PauseActions {
  readonly resume: () => void;
  readonly restart: () => void;
  readonly settings: () => void;
  readonly controls: () => void;
  readonly menu: () => void;
}

/** The pause menu over the stopped session. */
export function pauseMenu(a: PauseActions, sessionName: string): ShellScreen {
  const hint = hintLine([
    [['UP', 'DOWN'], 'SEÇ'],
    [['ESC'], 'DAVAM ET'],
  ]);
  return new ListScreen(
    'pg-shade',
    'FASİLƏ',
    sessionName,
    [
      { label: 'DAVAM ET', icon: 'play', act: a.resume },
      { label: 'YENİDƏN BAŞLA', sub: 'SESSİYA ƏVVƏLDƏN', icon: 'restart', act: a.restart },
      { label: 'AYARLAR', sub: 'SƏS · KAMERA · QRAFİKA', icon: 'settings', act: a.settings },
      { label: 'İDARƏETMƏ', sub: 'KLAVİATURA VƏ GEYMPAD', icon: 'gamepad', act: a.controls },
      { label: 'MENYUYA QAYIT', icon: 'home', act: a.menu },
    ],
    // the first row resumes, so the foot carries only the hints (no second DAVAM ET)
    [hint],
  );
}
