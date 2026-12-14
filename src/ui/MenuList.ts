import './shell.css';

/** One screen of the shell (title, menu, pause, settings, help): its element and what it does with keys. */
export interface ShellScreen {
  readonly root: HTMLElement;
  /** A key (`KeyboardEvent.code`; the pad sends ArrowUp/Down/Left/Right and Enter). True when used. */
  key?(code: string): boolean;
  /** Called once the screen is taken down. */
  dispose?(): void;
}

export interface MenuItem {
  readonly label: string;
  readonly sub?: string;
  readonly act: () => void;
}

/** A column of choices; one is selected. Arrow keys or W/S move, Enter or Space chooses, the mouse too. */
export class MenuList {
  readonly root = document.createElement('div');
  private readonly rows: HTMLElement[] = [];
  private index = 0;

  constructor(private readonly items: readonly MenuItem[]) {
    this.root.className = 'pg-list';
    items.forEach((item, i) => {
      const row = document.createElement('div');
      row.className = 'pg-item';
      row.setAttribute('role', 'button');
      const label = document.createElement('b');
      label.textContent = item.label;
      row.append(label);
      if (item.sub !== undefined) {
        const sub = document.createElement('small');
        sub.textContent = item.sub;
        row.append(sub);
      }
      row.addEventListener('pointerenter', () => {
        this.select(i);
      });
      row.addEventListener('click', () => {
        item.act();
      });
      this.rows.push(row);
      this.root.append(row);
    });
    this.select(0);
  }

  key(code: string): boolean {
    if (code === 'ArrowUp' || code === 'KeyW') this.select(this.index - 1);
    else if (code === 'ArrowDown' || code === 'KeyS') this.select(this.index + 1);
    else if (code === 'Enter' || code === 'Space' || code === 'NumpadEnter')
      this.items[this.index]?.act();
    else return false;
    return true;
  }

  private select(i: number): void {
    const n = this.rows.length;
    if (n === 0) return;
    this.index = ((i % n) + n) % n;
    this.rows.forEach((r, k) => r.classList.toggle('on', k === this.index));
  }
}

/** A card: black head with the flag mark, a body, and a foot line of hints and buttons. */
export function card(
  title: string,
  sub: string,
  body: HTMLElement,
  foot: readonly (string | HTMLElement)[],
  wide = false,
): HTMLElement {
  const el = document.createElement('div');
  el.className = wide ? 'pg-card wide' : 'pg-card';
  const head = document.createElement('div');
  head.className = 'pg-head';
  const mark = document.createElement('i');
  mark.className = 'pg-mark';
  const name = document.createElement('span');
  name.textContent = title;
  const small = document.createElement('small');
  small.textContent = sub;
  head.append(mark, name, small);
  const wrap = document.createElement('div');
  wrap.className = 'pg-body';
  wrap.append(body);
  const f = document.createElement('div');
  f.className = 'pg-foot';
  f.append(...foot);
  el.append(head, wrap, f);
  return el;
}

/** A full-screen layer of the shell; `kind` picks the backdrop ('pg-shade' centred, 'pg-side' left). */
export function layer(
  kind: 'pg-shade' | 'pg-side' | 'pg-title',
  ...children: Element[]
): HTMLElement {
  const el = document.createElement('div');
  el.className = `pg-layer ${kind}`;
  el.append(...children);
  return el;
}

export function button(text: string, act: () => void, className = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  if (className) b.className = className;
  b.addEventListener('click', () => {
    b.blur();
    act();
  });
  return b;
}
