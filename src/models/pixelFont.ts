import type { Rgb } from '@/core/color';
import { Vox, VoxKind } from '@/voxel/Vox';

/** 3 x 5 pixel glyphs, rows from the top, '#' is ink. Capitals, digits and the Azerbaijani schwa. */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###', '..#', '###', '#..', '###'],
  '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '###'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#.#', '###', '###', '#.#', '#.#'],
  N: ['##.', '#.#', '#.#', '#.#', '#.#'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  Q: ['.#.', '#.#', '#.#', '###', '.##'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  Z: ['###', '..#', '.#.', '#..', '###'],
  Ə: ['##.', '..#', '###', '#.#', '.##'],
  J: ['..#', '..#', '..#', '#.#', '.#.'],
  W: ['#.#', '#.#', '###', '###', '#.#'],
  ' ': ['...', '...', '...', '...', '...'],
};

export const GLYPH_WIDTH = 3;
export const GLYPH_HEIGHT = 5;

/** Width in voxels of a line of text: glyphs with one empty column between them. */
export function textWidth(text: string): number {
  return text.length === 0 ? 0 : text.length * (GLYPH_WIDTH + 1) - 1;
}

export interface TextPlacement {
  /** left end of the text along x, or the right end when mirrored */
  readonly x: number;
  /** the plane the text lies in */
  readonly y: number;
  /** level of the top row of the glyphs */
  readonly zTop: number;
  /** write from high x to low x, so the text reads correctly from the far (-y) side */
  readonly mirrored?: boolean;
  readonly kind?: VoxKind;
}

/** Write text upright on a vertical plane of the model (x across, z up). Unknown characters are skipped. */
export function writeText(v: Vox, text: string, ink: Rgb, at: TextPlacement): void {
  const dir = at.mirrored ? -1 : 1;
  [...text].forEach((ch, i) => {
    const rows = GLYPHS[ch];
    if (!rows) return;
    rows.forEach((row, r) => {
      for (let c = 0; c < GLYPH_WIDTH; c++) {
        if (row[c] !== '#') continue;
        const x = at.x + dir * (i * (GLYPH_WIDTH + 1) + c);
        v.set(x, at.y, at.zTop - r, ink, at.kind ?? VoxKind.Flat);
      }
    });
  });
}
