import { button, card, layer, type ShellScreen } from './MenuList';

type Binding = readonly [action: string, keys: readonly string[]];

const KEYBOARD: readonly Binding[] = [
  ['QAZ', ['↑', 'W']],
  ['ƏYLƏC', ['↓', 'S', 'BOŞLUQ']],
  ['SÜKAN', ['←', '→', 'A', 'D']],
  ['PİTƏ GİR (BOX)', ['P']],
  ['PİT LİMİTERİ', ['L']],
  ['FASİLƏ', ['ESC']],
  ['SƏS', ['M']],
  ['FƏRQ: İNTERVAL / LİDERƏ', ['G']],
];

const GAMEPAD: readonly Binding[] = [
  ['QAZ', ['RT', 'A']],
  ['ƏYLƏC', ['LT', 'X']],
  ['SÜKAN', ['SOL ÇUBUQ', '◂ ▸']],
  ['FASİLƏ', ['START']],
  ['MENYUDA SEÇ', ['A']],
  ['GERİ', ['B']],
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
    body.append(column('KLAVİATURA', KEYBOARD, false), column('GEYMPAD', GAMEPAD, true));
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
