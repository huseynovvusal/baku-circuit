/**
 * Pixel fonts for sponsor logos: capitals, digits and the Azerbaijani letters (Ç Ə Ğ I İ Ö Ş Ü).
 * A glyph is its body rows ('#' is ink) plus an optional mark one row above (dots, breve) or one row below
 * (cedilla). Logos leave that row free on both sides of a line of text.
 */

export type LogoFont = 'small' | 'large';

export interface GlyphSet {
  /** body width and height, pixels */
  readonly width: number;
  readonly height: number;
  /** advance of a space, pixels (narrower than a letter) */
  readonly space: number;
}

export const FONT_METRICS: Readonly<Record<LogoFont, GlyphSet>> = {
  small: { width: 3, height: 5, space: 2 },
  large: { width: 5, height: 7, space: 3 },
};

type Rows = readonly string[];

/** 3 x 5 bodies */
const SMALL: Readonly<Record<string, Rows>> = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  Ə: ['##.', '..#', '###', '#.#', '.#.'],
  F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['#', '#', '#', '#', '#'],
  J: ['..#', '..#', '..#', '#.#', '.#.'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#.#', '###', '###', '#.#', '#.#'],
  N: ['##.', '#.#', '#.#', '#.#', '#.#'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  Q: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  W: ['#.#', '#.#', '###', '###', '#.#'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  Z: ['###', '..#', '.#.', '#..', '###'],
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['##.', '..#', '.#.', '#..', '###'],
  '3': ['##.', '..#', '.#.', '..#', '##.'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '##.', '..#', '##.'],
  '6': ['.##', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '##.'],
  '.': ['...', '...', '...', '...', '.#.'],
  '-': ['..', '..', '##', '..', '..'],
  '!': ['.#.', '.#.', '.#.', '...', '.#.'],
};

/** 5 x 7 bodies */
const LARGE: Readonly<Record<string, Rows>> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  Ə: ['####.', '....#', '....#', '#####', '#...#', '#...#', '.###.'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
};

/** Letters drawn as a base letter plus a mark above or below. */
const MARKED: Readonly<Record<string, { base: string; above?: true; kind: Mark }>> = {
  Ç: { base: 'C', kind: 'cedilla' },
  Ş: { base: 'S', kind: 'cedilla' },
  Ö: { base: 'O', kind: 'dots', above: true },
  Ü: { base: 'U', kind: 'dots', above: true },
  İ: { base: 'I', kind: 'dot', above: true },
  Ğ: { base: 'G', kind: 'breve', above: true },
};

type Mark = 'cedilla' | 'dots' | 'dot' | 'breve';

const MARK_ROWS: Readonly<Record<LogoFont, Readonly<Record<Mark, string>>>> = {
  small: { cedilla: '.#.', dots: '#.#', dot: '.#.', breve: '###' },
  large: { cedilla: '..#..', dots: '.#.#.', dot: '..#..', breve: '.###.' },
};

export interface Glyph {
  /** body rows, top first */
  readonly body: Rows;
  /** the row just above the body, if the letter has a mark there */
  readonly above?: string;
  /** the row just below the body, if the letter has a mark there */
  readonly below?: string;
}

const SETS: Readonly<Record<LogoFont, Readonly<Record<string, Rows>>>> = {
  small: SMALL,
  large: LARGE,
};

/** Rows below the body of plain letters: the small Q is an O whose tail hangs below, so it never reads as Ə. */
const TAILS: Readonly<Record<LogoFont, Readonly<Record<string, string>>>> = {
  small: { Q: '..#' },
  large: {},
};

/** The glyph for one character, or undefined for a space and characters the font does not have. */
export function glyphOf(ch: string, font: LogoFont): Glyph | undefined {
  const set = SETS[font];
  const plain = set[ch];
  if (plain) {
    const tail = TAILS[font][ch];
    return tail === undefined ? { body: plain } : { body: plain, below: tail };
  }
  const marked = MARKED[ch];
  if (!marked) return undefined;
  const body = set[marked.base];
  if (!body) return undefined;
  const row = MARK_ROWS[font][marked.kind];
  return marked.above ? { body, above: row } : { body, below: row };
}

/** Whether every character of `text` can be drawn in `font` (spaces included). */
export const canWrite = (text: string, font: LogoFont): boolean =>
  [...text].every((ch) => ch === ' ' || glyphOf(ch, font) !== undefined);

/** Width in pixels of one glyph's body (I is narrower in the small font), 0 if it has none. */
export function glyphWidth(ch: string, font: LogoFont): number {
  return glyphOf(ch, font)?.body[0]?.length ?? 0;
}

/** Width in pixels of a line of text: glyphs with one empty column between them, spaces narrower. */
export function lineWidth(text: string, font: LogoFont): number {
  const m = FONT_METRICS[font];
  const chars = [...text];
  if (chars.length === 0) return 0;
  let w = 0;
  for (const ch of chars) w += (ch === ' ' ? m.space : glyphWidth(ch, font)) + 1;
  return w - 1;
}
