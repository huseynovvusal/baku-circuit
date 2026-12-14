/** 3 x 5 block digits for paint on the ground (grid numbers). Rows top to bottom, '#' = painted. */
const DIGITS: readonly string[] = [
  '###|#.#|#.#|#.#|###',
  '.#.|##.|.#.|.#.|###',
  '###|..#|###|#..|###',
  '###|..#|###|..#|###',
  '#.#|#.#|###|..#|..#',
  '###|#..|###|..#|###',
  '###|#..|###|#.#|###',
  '###|..#|..#|..#|..#',
  '###|#.#|###|#.#|###',
  '###|#.#|###|..#|###',
];

/** One painted cell of a glyph: column from the left, row from the top. */
export interface GlyphCell {
  readonly col: number;
  readonly row: number;
}

/** Painted cells of a whole number written left to right, one empty column between digits. */
export function numberCells(value: number): GlyphCell[] {
  const cells: GlyphCell[] = [];
  const text = String(Math.max(0, Math.floor(value)));
  for (let k = 0; k < text.length; k++) {
    const rows = (DIGITS[Number(text[k])] ?? '').split('|');
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++)
        if (row[c] === '#') cells.push({ col: k * 4 + c, row: r });
    });
  }
  return cells;
}

/** Width of a number in glyph columns. */
export const numberColumns = (value: number): number =>
  String(Math.max(0, Math.floor(value))).length * 4 - 1;
