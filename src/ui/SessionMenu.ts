import { lapsForShare, SPRINT_LAPS } from '@/race/raceDistance';
import { SESSION_MINUTES, type QualiFormat } from '@/race/Session';
import { MENU_DISTANCES, type SessionChoice, type WeekendChoice } from '@/scenes/weekend';
import './session.css';

export interface SessionMenuOptions {
  /** a finished qualifying is stored, so the race can start from its grid */
  readonly qualiGrid: boolean;
  readonly start: (choice: WeekendChoice) => void;
  /** Esc or the close button; left out: the menu cannot be closed (the menu page) */
  readonly close?: () => void;
}

interface Option<T> {
  readonly label: string;
  readonly value: T;
}

/**
 * The session menu over the game: practice, qualifying or race, the qualifying format, race distance, grid,
 * field size and who drives. Plain DOM; choosing starts the session through its URL.
 */
export class SessionMenu {
  readonly root = document.createElement('div');
  private choice: WeekendChoice;
  private readonly refreshers: (() => void)[] = [];
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Enter') this.options.start(this.choice);
    else if (e.code === 'Escape' && this.options.close) this.options.close();
    else return;
    e.preventDefault();
  };

  constructor(
    parent: HTMLElement,
    initial: WeekendChoice,
    private readonly options: SessionMenuOptions,
  ) {
    this.choice = {
      ...initial,
      session: initial.session === 'menu' ? 'race' : initial.session,
      grid: initial.grid === 'quali' && !options.qualiGrid ? null : initial.grid,
    };
    this.root.className = 'ss-menu';
    const card = document.createElement('div');
    card.className = 'ss-card';
    const brand = document.createElement('div');
    brand.className = 'ss-brand';
    const mark = document.createElement('i');
    mark.className = 'mark';
    const title = document.createElement('span');
    title.textContent = 'QRAN PRİ';
    const sub = document.createElement('small');
    sub.textContent = 'BAKI ŞƏHƏR TRASSI';
    brand.append(mark, title, sub);
    const body = document.createElement('div');
    body.className = 'ss-body';
    body.append(
      this.group<SessionChoice>(
        'SESSİYA',
        [
          { label: 'MƏŞQ', value: 'practice' },
          { label: 'KVALİFİKASİYA', value: 'quali' },
          { label: 'YARIŞ', value: 'race' },
        ],
        () => this.choice.session,
        (session) => ({ session }),
      ),
      this.group<boolean>(
        'FORMAT',
        [
          { label: 'QRAN PRİ', value: false },
          {
            label: `SPRİNT · SQ1-SQ3 · ${String(SPRINT_LAPS)} DÖVRƏ`,
            value: true,
          },
        ],
        () => this.choice.sprint === true,
        (sprint) => ({ sprint }),
        () => this.choice.session !== 'practice',
      ),
      this.group<QualiFormat>(
        'KVALİFİKASİYA',
        [
          { label: `QISA · ${String(SESSION_MINUTES.short)} DƏQ`, value: 'short' },
          { label: 'Q1 · Q2 · Q3', value: 'knockout' },
        ],
        () => this.choice.quali,
        (quali) => ({ quali }),
        () => this.choice.session === 'quali' && this.choice.sprint !== true,
      ),
      this.group<number>(
        'YARIŞ MƏSAFƏSİ · DÖVRƏ',
        MENU_DISTANCES.map((d) => ({
          label: `${String(d)}% · ${String(lapsForShare(d))}`,
          value: d,
        })),
        () => this.choice.dist,
        (dist) => ({ dist }),
        () => this.choice.session !== 'practice' && this.choice.sprint !== true,
      ),
      this.group<'standard' | 'quali'>(
        'START SIRASI',
        [
          { label: 'STANDART', value: 'standard' },
          { label: 'KVALİFİKASİYADAN', value: 'quali' },
        ],
        () => (this.choice.grid === null ? 'standard' : 'quali'),
        (g) => ({ grid: g === 'quali' ? 'quali' : null }),
        (g) => this.choice.session === 'race' && (g === 'standard' || options.qualiGrid),
      ),
      this.group<number>(
        'MAŞINLAR',
        [10, 16, 20].map((n) => ({ label: String(n), value: n })),
        () => this.choice.cars,
        (cars) => ({ cars }),
      ),
      this.group<boolean>(
        'SÜRÜCÜ',
        [
          { label: 'SƏN', value: false },
          { label: 'AVTOPİLOT', value: true },
        ],
        () => this.choice.demo,
        (demo) => ({ demo }),
      ),
    );
    const go = document.createElement('div');
    go.className = 'ss-go';
    const hint = document.createElement('span');
    hint.textContent = options.close ? 'ENTER · BAŞLA   ESC · BAĞLA' : 'ENTER · BAŞLA';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'BAŞLA ▸';
    button.addEventListener('click', () => {
      this.options.start(this.choice);
    });
    go.append(hint, button);
    card.append(brand, body, go);
    this.root.append(card);
    parent.append(this.root);
    window.addEventListener('keydown', this.onKey);
    this.refresh();
  }

  remove(): void {
    window.removeEventListener('keydown', this.onKey);
    this.root.remove();
  }

  private refresh(): void {
    for (const r of this.refreshers) r();
  }

  /** A row of buttons for one setting; `enabled` greys out what does not apply to the session chosen. */
  private group<T>(
    label: string,
    options: readonly Option<T>[],
    current: () => T,
    set: (value: T) => Partial<WeekendChoice>,
    enabled: (value: T) => boolean = () => true,
  ): HTMLElement {
    const el = document.createElement('div');
    el.className = 'ss-group';
    const head = document.createElement('div');
    head.className = 'ss-label';
    head.textContent = label;
    const row = document.createElement('div');
    row.className = 'ss-options';
    const buttons = options.map((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.label;
      b.addEventListener('click', () => {
        this.choice = { ...this.choice, ...set(o.value) };
        this.refresh();
        b.blur();
      });
      row.append(b);
      return b;
    });
    this.refreshers.push(() => {
      const now = current();
      options.forEach((o, i) => {
        const b = buttons[i];
        if (!b) return;
        b.classList.toggle('on', o.value === now);
        b.disabled = !enabled(o.value);
      });
    });
    el.append(head, row);
    return el;
  }
}
