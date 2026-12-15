import { button, card, hintLine, layer, type ShellScreen } from './MenuList';
import type { CameraPreference, Settings, SettingsStore } from './settings';

interface Row {
  readonly el: HTMLElement;
  /** -1 or +1 from the arrow keys */
  step(dir: number): void;
  refresh(s: Settings): void;
}

type Volume = 'master' | 'engine' | 'ambience';

const CAMERA: readonly { readonly label: string; readonly value: CameraPreference }[] = [
  { label: 'AVTO', value: 'auto' },
  { label: 'YAXIN', value: 'close' },
  { label: 'GENİŞ', value: 'wide' },
];

/**
 * Sound levels, the camera's zoom preference and the HUD. Every change goes straight to the store, which
 * saves it and tells the game. Arrow keys: up and down pick a row, left and right change it.
 */
export class SettingsPanel implements ShellScreen {
  readonly root: HTMLElement;
  private readonly rows: Row[] = [];
  private index = 0;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly store: SettingsStore,
    back: () => void,
  ) {
    const body = document.createElement('div');
    body.append(section('SƏS'));
    this.add(body, this.volume('ÜMUMİ', 'master'));
    this.add(body, this.volume('MÜHƏRRİK', 'engine'));
    this.add(body, this.volume('MÜHİT', 'ambience'));
    body.append(section('KAMERA VƏ EKRAN'));
    this.add(
      body,
      this.choice<CameraPreference>(
        'KAMERA',
        CAMERA,
        (s) => s.camera,
        (camera) => ({ camera }),
      ),
    );
    this.add(
      body,
      this.choice<boolean>(
        'QRAFİKA (HUD)',
        [
          { label: 'GÖSTƏR', value: true },
          { label: 'GİZLƏT', value: false },
        ],
        (s) => s.hud,
        (hud) => ({ hud }),
      ),
    );
    const hint = hintLine([
      [['UP', 'DOWN'], 'SEÇ'],
      [['LEFT', 'RIGHT'], 'DƏYİŞ'],
      [['ESC'], 'GERİ'],
    ]);
    this.root = layer(
      'pg-shade',
      card('AYARLAR', 'YADDA SAXLANILIR', body, [hint, button('GERİ', back, '', 'back', true)]),
    );
    this.refresh(store.settings);
    this.unsubscribe = store.onChange((s) => {
      this.refresh(s);
    });
  }

  dispose(): void {
    this.unsubscribe();
  }

  key(code: string): boolean {
    if (code === 'ArrowUp' || code === 'KeyW') this.select(this.index - 1);
    else if (code === 'ArrowDown' || code === 'KeyS') this.select(this.index + 1);
    else if (code === 'ArrowLeft' || code === 'KeyA') this.rows[this.index]?.step(-1);
    else if (code === 'ArrowRight' || code === 'KeyD') this.rows[this.index]?.step(1);
    else return false;
    return true;
  }

  private add(body: HTMLElement, row: Row): void {
    const i = this.rows.length;
    row.el.addEventListener('pointerenter', () => {
      this.select(i);
    });
    this.rows.push(row);
    body.append(row.el);
  }

  private select(i: number): void {
    const n = this.rows.length;
    this.index = ((i % n) + n) % n;
    this.rows.forEach((r, k) => r.el.classList.toggle('on', k === this.index));
  }

  private refresh(s: Settings): void {
    for (const r of this.rows) r.refresh(s);
    this.select(this.index);
  }

  private volume(label: string, key: Volume): Row {
    const el = document.createElement('div');
    el.className = 'pg-row';
    const name = document.createElement('span');
    name.textContent = label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '5';
    input.tabIndex = -1;
    const val = document.createElement('span');
    val.className = 'val';
    input.addEventListener('input', () => {
      this.store.update({ [key]: Number(input.value) / 100 });
    });
    el.append(name, input, val);
    return {
      el,
      step: (dir) => {
        this.store.update({ [key]: this.store.settings[key] + dir * 0.05 });
      },
      refresh: (s) => {
        const pct = Math.round(s[key] * 100);
        input.value = String(pct);
        // the filled part of the track (shell.css)
        input.style.setProperty('--v', `${String(pct)}%`);
        val.textContent = `${String(pct)}%`;
      },
    };
  }

  private choice<T>(
    label: string,
    options: readonly { readonly label: string; readonly value: T }[],
    current: (s: Settings) => T,
    set: (value: T) => Partial<Settings>,
  ): Row {
    const el = document.createElement('div');
    el.className = 'pg-row';
    const name = document.createElement('span');
    name.textContent = label;
    const opts = document.createElement('div');
    opts.className = 'pg-opts';
    const buttons = options.map((o) =>
      button(o.label, () => {
        this.store.update(set(o.value));
      }),
    );
    for (const b of buttons) b.tabIndex = -1;
    opts.append(...buttons);
    el.append(name, opts);
    return {
      el,
      step: (dir) => {
        const now = options.findIndex((o) => o.value === current(this.store.settings));
        const next = options[Math.max(0, Math.min(options.length - 1, now + dir))];
        if (next) this.store.update(set(next.value));
      },
      refresh: (s) => {
        const now = current(s);
        options.forEach((o, i) => buttons[i]?.classList.toggle('on', o.value === now));
      },
    };
  }
}

function section(text: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'pg-section';
  el.textContent = text;
  return el;
}
