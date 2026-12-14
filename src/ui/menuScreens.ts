import { button, card, layer, MenuList, type MenuItem, type ShellScreen } from './MenuList';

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
  readonly sessions: () => void;
  readonly settings: () => void;
  readonly controls: () => void;
}

/** The main menu at the left, the race running behind it. */
export function mainMenu(a: MainMenuActions, quickRaceText: string): ShellScreen {
  const hint = document.createElement('span');
  hint.textContent = '↑↓ SEÇ · ENTER TƏSDİQ';
  const credit = document.createElement('span');
  credit.textContent = '© OpenStreetMap contributors';
  return new ListScreen(
    'pg-side',
    'PIXEL GRAND PRIX',
    'BAKI',
    [
      { label: 'HƏFTƏSONU', sub: 'MƏŞQ · KVALİFİKASİYA · YARIŞ', act: a.weekend },
      { label: 'TEZ YARIŞ', sub: quickRaceText, act: a.quickRace },
      { label: 'SESSİYA SEÇ', sub: 'İSTƏNİLƏN SESSİYA, ÖZ AYARLARINLA', act: a.sessions },
      { label: 'AYARLAR', sub: 'SƏS · KAMERA · QRAFİKA', act: a.settings },
      { label: 'İDARƏETMƏ', sub: 'KLAVİATURA VƏ GEYMPAD', act: a.controls },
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
  const hint = document.createElement('span');
  hint.textContent = 'ESC · DAVAM ET';
  return new ListScreen(
    'pg-shade',
    'FASİLƏ',
    sessionName,
    [
      { label: 'DAVAM ET', act: a.resume },
      { label: 'YENİDƏN BAŞLA', sub: 'SESSİYA ƏVVƏLDƏN', act: a.restart },
      { label: 'AYARLAR', sub: 'SƏS · KAMERA · QRAFİKA', act: a.settings },
      { label: 'İDARƏETMƏ', sub: 'KLAVİATURA VƏ GEYMPAD', act: a.controls },
      { label: 'MENYUYA QAYIT', act: a.menu },
    ],
    [hint, button('DAVAM ET ▸', a.resume, 'go')],
  );
}
