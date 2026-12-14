import { button, card, layer, type ShellScreen } from './MenuList';

type Binding = readonly [action: string, keys: readonly string[]];

/**
 * Every key the race reads: KeyboardDriver, PitButtons, the formation-lap skip (Game, FORMATION_SKIP_KEY), the
 * shell (Esc), the sound (M) and the tower (G).
 */
export const KEYBOARD: readonly Binding[] = [
  ['QAZ', ['↑', 'W']],
  ['ƏYLƏC', ['↓', 'S', 'BOŞLUQ']],
  ['SÜKAN', ['←', '→', 'A', 'D']],
  ['ÖTMƏ REJİMİ (BASILI)', ['O']],
  ['PİTƏ GİR (BOX)', ['P']],
  ['PİT LİMİTERİ', ['L']],
  ['FORMASİYA DÖVRƏSİNİ KEÇ', ['F']],
  ['FASİLƏ', ['ESC']],
  ['SƏS', ['M']],
  ['FƏRQ: İNTERVAL / LİDERƏ', ['G']],
];

/** GamepadDriver (standard mapping) and the shell's pad reading for the menus. */
export const GAMEPAD: readonly Binding[] = [
  ['QAZ', ['RT', 'A']],
  ['ƏYLƏC', ['LT', 'X']],
  ['SÜKAN', ['SOL ÇUBUQ', '◂ ▸']],
  ['ÖTMƏ REJİMİ (BASILI)', ['B']],
  ['FASİLƏ', ['START']],
  ['MENYUDA GƏZ', ['▴ ▾ ◂ ▸']],
  ['MENYUDA SEÇ', ['A']],
  ['GERİ', ['B']],
];

/** The replay viewer's keys (ReplayViewer). */
export const REPLAY: readonly Binding[] = [
  ['OYNAT / DAYAN', ['BOŞLUQ']],
  ['SÜRƏT 0.5x-4x', ['1', '2', '3', '4']],
  ['DÖVRƏ GERİ / İRƏLİ', ['←', '→']],
  ['MAŞIN', ['↑', '↓']],
  ['SƏRBƏST KAMERA', ['C']],
  ['KAMERANI GƏZDİR', ['W A S D', 'Q E']],
];

/**
 * The controls: keyboard and gamepad side by side. Shown once on the first drive and from the menus.
 * Any confirm key closes it.
 */
export class ControlsHelp implements ShellScreen {
  readonly root: HTMLElement;

  constructor(
    private readonly close: () => void,
    firstRun: boolean,
  ) {
    const body = document.createElement('div');
    body.className = 'pg-keys';
    const replay = column('TƏKRARDA', REPLAY, false);
    replay.className = 'pg-keys-wide';
    body.append(column('KLAVİATURA', KEYBOARD, false), column('GEYMPAD', GAMEPAD, true), replay);
    const hint = document.createElement('span');
    hint.textContent = firstRun ? 'ENTER · SÜRMƏYƏ BAŞLA' : 'ESC · GERİ';
    const ok = button(firstRun ? 'BAŞA DÜŞDÜM ▸' : 'GERİ', close, firstRun ? 'go' : '');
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

function column(title: string, bindings: readonly Binding[], pad: boolean): HTMLElement {
  const el = document.createElement('div');
  const h = document.createElement('h3');
  h.textContent = title;
  el.append(h);
  for (const [action, keys] of bindings) {
    const row = document.createElement('div');
    row.className = 'pg-key';
    const name = document.createElement('span');
    name.textContent = action;
    const chips = document.createElement('span');
    for (const k of keys) {
      const kbd = document.createElement('kbd');
      if (pad) kbd.className = 'pad';
      kbd.textContent = k;
      chips.append(kbd);
    }
    row.append(name, chips);
    el.append(row);
  }
  return el;
}
