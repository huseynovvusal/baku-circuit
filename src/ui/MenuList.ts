import { icon, ICON_NAMES, type IconName, type PadIcon } from './icons';
import './tokens.css';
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
  /** a glyph in front of the label */
  readonly icon?: IconName;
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
      if (item.icon) {
        const glyph = document.createElement('span');
        glyph.className = 'pg-item-ico';
        glyph.append(icon(item.icon));
        row.append(glyph);
      }
      const text = document.createElement('span');
      text.className = 'pg-item-text';
      const label = document.createElement('b');
      label.textContent = item.label;
      text.append(label);
      if (item.sub !== undefined) {
        const sub = document.createElement('small');
        sub.textContent = item.sub;
        text.append(sub);
      }
      row.append(text, icon('chevronRight', { className: 'pg-item-go' }));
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
    this.rows.forEach((r, k) => {
      r.classList.toggle('on', k === this.index);
      r.setAttribute('aria-current', k === this.index ? 'true' : 'false');
    });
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
  el.append(cardHead(title, sub));
  const wrap = document.createElement('div');
  wrap.className = 'pg-body';
  wrap.append(body);
  const f = document.createElement('div');
  f.className = 'pg-foot';
  f.append(...foot);
  el.append(wrap, f);
  return el;
}

/** The card head: the flag mark, the title in condensed caps, the line on the right. */
export function cardHead(title: string, sub: string): HTMLElement {
  const head = document.createElement('div');
  head.className = 'pg-head';
  const mark = document.createElement('i');
  mark.className = 'pg-mark';
  const name = document.createElement('span');
  name.textContent = title;
  const small = document.createElement('small');
  small.textContent = sub;
  head.append(mark, name, small);
  return head;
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

/**
 * A shell button. `glyph` adds an icon: after the text (a way on: chevron, play) or, with `lead`, before it
 * (back, close).
 */
export function button(
  text: string,
  act: () => void,
  className = '',
  glyph?: IconName,
  lead = false,
): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  const label = document.createElement('span');
  label.textContent = text;
  b.append(label);
  if (glyph) {
    if (lead) b.prepend(icon(glyph));
    else b.append(icon(glyph));
  }
  if (className) b.className = className;
  b.addEventListener('click', () => {
    b.blur();
    act();
  });
  return b;
}

/** Keyboard keys drawn as a glyph on the key instead of a word. */
const KEY_GLYPHS: Readonly<Record<string, IconName>> = {
  UP: 'arrowUp',
  DOWN: 'arrowDown',
  LEFT: 'arrowLeft',
  RIGHT: 'arrowRight',
  ENTER: 'enter',
};
/** The space bar: a wide key with the space glyph and its name. */
const SPACE = 'BOŞLUQ';
/** Small captions under the pad buttons that are not obvious from the glyph alone. */
const PAD_CAPTIONS: Partial<Record<PadIcon, string>> = { padStart: 'START', padSelect: 'SELECT' };

function isPad(token: string): token is PadIcon {
  return (
    (token.startsWith('pad') || token.startsWith('dpad') || token.startsWith('stick')) &&
    (ICON_NAMES as readonly string[]).includes(token)
  );
}

/**
 * One key or pad button as it is drawn in the controls help and the hint lines. A token is the text on a
 * keyboard key ("W", "ESC"), a named key with a glyph (UP, DOWN, LEFT, RIGHT, ENTER), the space bar
 * ("BOŞLUQ") or a pad icon name ("padA", "dpad", "stickL").
 */
export function keyCap(token: string): HTMLElement {
  if (isPad(token)) {
    const pad = document.createElement('span');
    pad.className = `pg-pad pg-pad-${token}`;
    pad.append(icon(token));
    const caption = PAD_CAPTIONS[token];
    if (caption) {
      const small = document.createElement('small');
      small.textContent = caption;
      pad.append(small);
    }
    return pad;
  }
  const kbd = document.createElement('kbd');
  kbd.className = 'pg-cap';
  const glyph = KEY_GLYPHS[token];
  if (glyph) {
    kbd.classList.add('glyph');
    kbd.append(icon(glyph));
  } else if (token === SPACE) {
    kbd.classList.add('wide');
    kbd.append(icon('space'), token);
  } else {
    if (token.length > 1) kbd.classList.add('word');
    kbd.textContent = token;
  }
  return kbd;
}

/** One part of a hint line: the keys, then what they do. */
export type Hint = readonly [keys: readonly string[], what: string];

/** The foot line of a card: small keys and pad buttons with what each does ("↑↓ SEÇ · ENTER TƏSDİQ"). */
export function hintLine(hints: readonly Hint[]): HTMLElement {
  const line = document.createElement('span');
  line.className = 'pg-hints';
  for (const [keys, what] of hints) {
    const part = document.createElement('span');
    part.className = 'pg-hint';
    for (const k of keys) part.append(keyCap(k));
    const word = document.createElement('span');
    word.textContent = what;
    part.append(word);
    line.append(part);
  }
  return line;
}
