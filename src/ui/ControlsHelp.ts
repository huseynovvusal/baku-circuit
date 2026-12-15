import { icon, type IconName } from './icons';
import { button, card, hintLine, keyCap, layer, type ShellScreen } from './MenuList';

/** An action and its keys: key tokens as `keyCap` draws them (text, UP/DOWN/LEFT/RIGHT, BOŞLUQ, pad names). */
type Binding = readonly [action: string, keys: readonly string[]];

/**
 * Every key the race reads: KeyboardDriver, PitButtons, the formation-lap skip (Game, FORMATION_SKIP_KEY), the
 * shell (Esc), the sound (M) and the tower (G).
 */
export const KEYBOARD: readonly Binding[] = [
  ['QAZ', ['UP', 'W']],
  ['ƏYLƏC', ['DOWN', 'S', 'BOŞLUQ']],
  ['SÜKAN', ['LEFT', 'RIGHT', 'A', 'D']],
  ['ÖTMƏ REJİMİ (BASILI)', ['O']],
  ['PİTƏ GİR (BOX)', ['P']],
  ['PİT LİMİTERİ', ['L']],
  ['FORMASİYA DÖVRƏSİNİ KEÇ', ['F']],
  ['FASİLƏ', ['ESC']],
  ['SƏS', ['M']],
  ['QÜLLƏ: İNTERVAL / LİDERƏ / TƏKƏR DÖV.', ['G']],
];

/** GamepadDriver (standard mapping) and the shell's pad reading for the menus. */
export const GAMEPAD: readonly Binding[] = [
  ['QAZ', ['padRT', 'padA']],
  ['ƏYLƏC', ['padLT', 'padX']],
  ['SÜKAN', ['stickL', 'dpadLeftRight']],
  ['ÖTMƏ REJİMİ (BASILI)', ['padB']],
  ['FASİLƏ', ['padStart']],
  ['MENYUDA GƏZ', ['dpad']],
  ['MENYUDA SEÇ', ['padA']],
  ['GERİ', ['padB']],
];

/** The replay viewer's keys (ReplayViewer). */
export const REPLAY: readonly Binding[] = [
  ['OYNAT / DAYAN', ['BOŞLUQ']],
  ['SÜRƏT 0.5x-4x', ['1', '2', '3', '4']],
  ['DÖVRƏ GERİ / İRƏLİ', ['LEFT', 'RIGHT']],
  ['MAŞIN', ['UP', 'DOWN']],
  ['SƏRBƏST KAMERA', ['C']],
  ['KAMERANI GƏZDİR', ['W', 'A', 'S', 'D', 'Q', 'E']],
];

/**
 * The controls: keyboard and gamepad side by side, the replay keys under both. Shown once on the first drive
 * and from the menus. Any confirm key closes it.
 */
export class ControlsHelp implements ShellScreen {
  readonly root: HTMLElement;

  constructor(
    private readonly close: () => void,
    firstRun: boolean,
  ) {
    const body = document.createElement('div');
    body.className = 'pg-keys';
    const replay = document.createElement('div');
    replay.className = 'pg-keys-wide';
    const half = Math.ceil(REPLAY.length / 2);
    replay.append(
      heading('TƏKRARDA', 'rewind'),
      rows(REPLAY.slice(0, half)),
      rows(REPLAY.slice(half)),
    );
    body.append(
      column('KLAVİATURA', 'keyboard', KEYBOARD),
      column('GEYMPAD', 'gamepad', GAMEPAD),
      replay,
    );
    const hint = firstRun
      ? hintLine([[['ENTER'], 'SÜRMƏYƏ BAŞLA']])
      : hintLine([[['ESC'], 'GERİ']]);
    const ok = firstRun
      ? button('BAŞA DÜŞDÜM', close, 'go', 'chevronRight')
      : button('GERİ', close, '', 'back', true);
    this.root = layer(
      'pg-shade',
      card('İDARƏETMƏ', firstRun ? 'İLK SÜRÜŞ' : 'DÜYMƏLƏR', body, [hint, ok], true),
    );
  }

  key(code: string): boolean {
    if (code !== 'Enter' && code !== 'Space' && code !== 'NumpadEnter') return false;
    this.close();
    return true;
  }
}

function heading(title: string, glyph: IconName): HTMLElement {
  const h = document.createElement('h3');
  h.append(icon(glyph), title);
  return h;
}

function column(title: string, glyph: IconName, bindings: readonly Binding[]): HTMLElement {
  const el = document.createElement('div');
  el.append(heading(title, glyph), rows(bindings));
  return el;
}

function rows(bindings: readonly Binding[]): HTMLElement {
  const list = document.createElement('div');
  list.className = 'pg-key-list';
  for (const [action, keys] of bindings) {
    const row = document.createElement('div');
    row.className = 'pg-key';
    const name = document.createElement('span');
    name.textContent = action;
    const caps = document.createElement('span');
    caps.className = 'pg-caps';
    for (const k of keys) caps.append(keyCap(k));
    row.append(name, caps);
    list.append(row);
  }
  return list;
}
