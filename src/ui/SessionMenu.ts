import { lapsForShare, SPRINT_LAPS } from '@/race/raceDistance';
import { SESSION_MINUTES, type QualiFormat } from '@/race/Session';
import { MENU_DISTANCES, type SessionChoice, type WeekendChoice } from '@/scenes/weekend';
import { button, cardHead, hintLine } from './MenuList';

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

/** One row of the menu: its element, and the keys that move its choice. */
interface Group {
  readonly el: HTMLElement;
  /** at least one choice applies to the session picked */
  live(): boolean;
  /** -1 or +1: the next choice that applies */
  step(dir: number): void;
}

/**
 * The session menu over the game: practice, qualifying or race, the qualifying format, race distance, grid,
 * field size and who drives. Plain DOM in the shell's card; choosing starts the session through its URL.
 * Keys: up and down pick a row, left and right change it, Enter starts, Esc closes (the shell passes the
 * pad's d-pad and A as the same keys).
 */
export class SessionMenu {
  readonly root = document.createElement('div');
  private choice: WeekendChoice;
  private readonly refreshers: (() => void)[] = [];
  private readonly groups: Group[] = [];
  private index = 0;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' && this.options.close) this.options.close();
    else if (!this.key(e.code)) return;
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
    this.root.className = 'pg-layer pg-shade pg-sessions';
    const card = document.createElement('div');
    card.className = 'pg-card ss-card';
    const body = document.createElement('div');
    body.className = 'pg-body ss-body';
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
    const foot = document.createElement('div');
    foot.className = 'pg-foot';
    const hint = hintLine([
      [['UP', 'DOWN'], 'SEÇ'],
      [['LEFT', 'RIGHT'], 'DƏYİŞ'],
      [['ENTER'], 'BAŞLA'],
      ...(options.close ? [[['ESC'], 'BAĞLA'] as const] : []),
    ]);
    foot.append(
      hint,
      button(
        'BAŞLA',
        () => {
          this.options.start(this.choice);
        },
        'go',
        'chevronRight',
      ),
    );
    card.append(cardHead('QRAN PRİ', 'BAKI ŞƏHƏR TRASSI'), body, foot);
    this.root.append(card);
    parent.append(this.root);
    window.addEventListener('keydown', this.onKey);
    this.refresh();
    this.select(0);
  }

  /** A key (`KeyboardEvent.code`); the shell sends the pad's d-pad and A here too. True when used. */
  key(code: string): boolean {
    if (code === 'Enter' || code === 'NumpadEnter') this.options.start(this.choice);
    else if (code === 'ArrowUp' || code === 'KeyW') this.move(-1);
    else if (code === 'ArrowDown' || code === 'KeyS') this.move(1);
    else if (code === 'ArrowLeft' || code === 'KeyA') this.groups[this.index]?.step(-1);
    else if (code === 'ArrowRight' || code === 'KeyD') this.groups[this.index]?.step(1);
    else return false;
    return true;
  }

  remove(): void {
    window.removeEventListener('keydown', this.onKey);
    this.root.remove();
  }

  private refresh(): void {
    for (const r of this.refreshers) r();
    // the row in focus may have no choice left for this session: move on to one that has
    if (this.groups[this.index]?.live() === false) this.move(1);
  }

  /** The next row up or down with a choice that applies. */
  private move(dir: number): void {
    const n = this.groups.length;
    for (let k = 1; k <= n; k++) {
      const i = (((this.index + dir * k) % n) + n) % n;
      if (this.groups[i]?.live()) {
        this.select(i);
        return;
      }
    }
  }

  private select(i: number): void {
    this.index = i;
    this.groups.forEach((g, k) => g.el.classList.toggle('on', k === i));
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
    const pick = (value: T): void => {
      this.choice = { ...this.choice, ...set(value) };
      this.refresh();
    };
    const buttons = options.map((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.textContent = o.label;
      b.addEventListener('click', () => {
        pick(o.value);
        b.blur();
      });
      row.append(b);
      return b;
    });
    this.refreshers.push(() => {
      const now = current();
      let live = false;
      options.forEach((o, i) => {
        const b = buttons[i];
        if (!b) return;
        const on = enabled(o.value);
        live ||= on;
        b.classList.toggle('on', o.value === now);
        b.disabled = !on;
      });
      el.classList.toggle('off', !live);
    });
    const index = this.groups.length;
    this.groups.push({
      el,
      live: () => options.some((o) => enabled(o.value)),
      step: (dir) => {
        const now = options.findIndex((o) => o.value === current());
        for (let i = now + dir; i >= 0 && i < options.length; i += dir) {
          const o = options[i];
          if (o && enabled(o.value)) {
            pick(o.value);
            return;
          }
        }
      },
    });
    el.addEventListener('pointerenter', () => {
      if (this.groups[index]?.live()) this.select(index);
    });
    el.append(head, row);
    return el;
  }
}
