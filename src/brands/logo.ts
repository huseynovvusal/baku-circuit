import type { Rgb } from '@/core/color';
import { makeSurface } from '@/render/canvas';
import type { Sponsor } from './brands';
import { EMBLEM_SIZE, EMBLEMS } from './emblems';
import { FONT_METRICS, glyphOf, lineWidth, type LogoFont } from './glyphs';

/**
 * Sponsor logos as flat pixel grids: emblem on the left, wordmark on the right, three colours (field, ink,
 * mark). Pure: the grid can become a canvas (logoCanvas.ts), voxels on a banner model or a texture.
 *   small  36 x 14 px  a 2.25 x 0.9 m banner at 16 px per metre: emblem 1:1 and the name
 *   large  64 x 28 px  a 4 x 1.75 m board: emblem 2:1, the name, a rule and the line under it
 */
export type LogoSize = 'small' | 'large';

export interface LogoImage {
  readonly width: number;
  readonly height: number;
  /** row-major colours, top row first */
  readonly pixels: readonly Rgb[];
}

interface Layout {
  readonly width: number;
  readonly height: number;
  /** emblem pixel size and top-left corner */
  readonly emblemScale: number;
  readonly emblemX: number;
  readonly emblemY: number;
  /** the wordmark is centred between these columns (end exclusive) */
  readonly textX0: number;
  readonly textX1: number;
  readonly nameFont: LogoFont;
  /** top row of the name's letter bodies */
  readonly nameY: number;
  /** rule under the name, and the line under that; absent on the small logo */
  readonly ruleY?: number;
  readonly lineY?: number;
}

export const LOGO_LAYOUTS: Readonly<Record<LogoSize, Layout>> = {
  small: {
    width: 36,
    height: 14,
    emblemScale: 1,
    emblemX: 1,
    emblemY: 2,
    textX0: 12,
    textX1: 35,
    nameFont: 'small',
    nameY: 4,
  },
  large: {
    width: 64,
    height: 28,
    emblemScale: 2,
    emblemX: 3,
    emblemY: 5,
    textX0: 24,
    textX1: 62,
    nameFont: 'large',
    nameY: 6,
    ruleY: 15,
    lineY: 18,
  },
};

/** Room the wordmark has on a logo of this size, pixels. */
export const nameRoom = (size: LogoSize): number =>
  LOGO_LAYOUTS[size].textX1 - LOGO_LAYOUTS[size].textX0;

/** Room the line under the wordmark has on the large logo, pixels. */
export const lineRoom = (): number => nameRoom('large');

class Grid {
  readonly pixels: Rgb[];
  constructor(
    readonly width: number,
    readonly height: number,
    fill: Rgb,
  ) {
    this.pixels = new Array<Rgb>(width * height).fill(fill);
  }
  set(x: number, y: number, c: Rgb): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.pixels[y * this.width + x] = c;
  }
}

/** Write one line of text with the top of its letter bodies at `y`, centred between x0 and x1. */
function writeLine(
  g: Grid,
  text: string,
  font: LogoFont,
  x0: number,
  x1: number,
  y: number,
  c: Rgb,
): number {
  const m = FONT_METRICS[font];
  const w = lineWidth(text, font);
  let x = x0 + Math.floor((x1 - x0 - w) / 2);
  const left = x;
  const row = (s: string, gx: number, gy: number): void => {
    for (let i = 0; i < s.length; i++) if (s[i] === '#') g.set(gx + i, gy, c);
  };
  for (const ch of text) {
    if (ch === ' ') {
      x += m.space + 1;
      continue;
    }
    const glyph = glyphOf(ch, font);
    if (glyph) {
      glyph.body.forEach((r, j) => row(r, x, y + j));
      if (glyph.above) row(glyph.above, x, y - 1);
      if (glyph.below) row(glyph.below, x, y + m.height);
    }
    x += m.width + 1;
  }
  return left;
}

export function logoPixels(s: Sponsor, size: LogoSize): LogoImage {
  const L = LOGO_LAYOUTS[size];
  const g = new Grid(L.width, L.height, s.field);
  const emblem = EMBLEMS[s.id] ?? [];
  const k = L.emblemScale;
  emblem.forEach((r, j) => {
    for (let i = 0; i < EMBLEM_SIZE; i++) {
      const ch = r[i];
      const c = ch === '#' ? s.mark : ch === 'o' ? s.ink : undefined;
      if (c === undefined) continue;
      for (let a = 0; a < k; a++)
        for (let b = 0; b < k; b++) g.set(L.emblemX + i * k + a, L.emblemY + j * k + b, c);
    }
  });
  const nameLeft = writeLine(g, s.name, L.nameFont, L.textX0, L.textX1, L.nameY, s.ink);
  if (L.ruleY !== undefined) {
    const w = lineWidth(s.name, L.nameFont);
    for (let x = nameLeft; x < nameLeft + w; x++) g.set(x, L.ruleY, s.mark);
  }
  if (L.lineY !== undefined) writeLine(g, s.line, 'small', L.textX0, L.textX1, L.lineY, s.ink);
  return { width: L.width, height: L.height, pixels: g.pixels };
}

/** The logo on its own canvas, one canvas pixel per logo pixel (scale it up with smoothing off). */
export function logoCanvas(image: LogoImage): HTMLCanvasElement {
  const { canvas, ctx } = makeSurface(image.width, image.height, true);
  const data = ctx.createImageData(image.width, image.height);
  image.pixels.forEach((c, i) => {
    data.data[i * 4] = (c >> 16) & 255;
    data.data[i * 4 + 1] = (c >> 8) & 255;
    data.data[i * 4 + 2] = c & 255;
    data.data[i * 4 + 3] = 255;
  });
  ctx.putImageData(data, 0, 0);
  return canvas;
}
