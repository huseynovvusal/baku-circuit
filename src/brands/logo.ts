import type { Rgb } from '@/core/color';
import { makeSurface } from '@/render/canvas';
import type { Sponsor } from './brands';
import { EMBLEMS, PICTOGRAMS, rasterize, type EmblemSpec, type Paint } from './emblems';
import { FONT_METRICS, glyphOf, glyphWidth, type LogoFont } from './glyphs';

/**
 * Sponsor logos as flat pixel grids in three colours (field, ink, mark). logoPixels is pure: the grid can
 * become a canvas (logoCanvas), voxels on a banner model or a texture.
 *   small  36 x 14 px   a 2.25 x 0.9 m banner at 16 px per metre
 *   large 128 x 32 px   an 8 x 2 m trackside board or big-screen slide
 */
export type LogoSize = 'small' | 'large';

export const LOGO_SIZES: Readonly<
  Record<LogoSize, { readonly width: number; readonly height: number }>
> = {
  small: { width: 36, height: 14 },
  large: { width: 128, height: 32 },
};

export interface LogoImage {
  readonly width: number;
  readonly height: number;
  /** row-major colours, top row first */
  readonly pixels: readonly Rgb[];
}

export interface TextStyle {
  readonly font: LogoFont;
  /** pixels per glyph pixel across, and down (scaleY, default the same) */
  readonly scale: number;
  readonly scaleY?: number;
  /** strokes one pixel wider to the right */
  readonly bold?: boolean;
  /** slanted one pixel right every SLANT rows */
  readonly italic?: boolean;
  /** empty columns between letters */
  readonly tracking: number;
}

const SLANT = 3;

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
  fill(x0: number, y0: number, w: number, h: number, c: Rgb): void {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c);
  }
}

const textHeight = (st: TextStyle): number =>
  FONT_METRICS[st.font].height * (st.scaleY ?? st.scale);
const slantOf = (st: TextStyle): number =>
  st.italic ? Math.floor((textHeight(st) - 1) / SLANT) : 0;

/** Width of a line of text in pixels, slant included. */
export function textWidth(text: string, st: TextStyle): number {
  const m = FONT_METRICS[st.font];
  const chars = [...text];
  if (chars.length === 0) return 0;
  let w = 0;
  for (const ch of chars)
    w +=
      (ch === ' ' ? m.space * st.scale : glyphWidth(ch, st.font) * st.scale + (st.bold ? 1 : 0)) +
      st.tracking;
  return w - st.tracking + slantOf(st);
}

/** Draw text with the top of its letter bodies at y; with `alt`, every second letter takes that colour. */
function drawText(
  g: Grid,
  text: string,
  st: TextStyle,
  x: number,
  y: number,
  c: Rgb,
  alt?: Rgb,
): void {
  const m = FONT_METRICS[st.font];
  const sx = st.scale;
  const sy = st.scaleY ?? st.scale;
  const h = textHeight(st);
  let colour = c;
  const plot = (px: number, row: number): void => {
    const shift = st.italic ? Math.floor((h - 1 - row) / SLANT) : 0;
    g.set(px + shift, y + row, colour);
  };
  const rows = (r: string, gx: number, top: number): void => {
    for (let i = 0; i < r.length; i++) {
      if (r[i] !== '#') continue;
      for (let b = 0; b < sy; b++)
        for (let a = 0; a < sx + (st.bold ? 1 : 0); a++) plot(gx + i * sx + a, top + b);
    }
  };
  let cx = x;
  let letter = 0;
  for (const ch of text) {
    if (ch === ' ') {
      cx += m.space * sx + st.tracking;
      continue;
    }
    colour = alt !== undefined && letter++ % 2 === 1 ? alt : c;
    const glyph = glyphOf(ch, st.font);
    const bw = glyphWidth(ch, st.font);
    if (glyph) {
      glyph.body.forEach((r, j) => rows(r, cx, j * sy));
      // accents centred on the body, which may be narrower than they are
      const at = (r: string): number => cx + Math.floor((bw - r.length) / 2) * sx;
      if (glyph.above) rows(glyph.above, at(glyph.above), -sy - 1);
      if (glyph.below) rows(glyph.below, at(glyph.below), h + 1);
    }
    cx += bw * sx + (st.bold ? 1 : 0) + st.tracking;
  }
}

const colourOf = (s: Sponsor, p: Paint): Rgb =>
  p === 'mark' ? s.mark : p === 'ink' ? s.ink : s.field;

/** Rasterise an emblem into a w x h box at (x, y), its monogram (if any) centred on it. */
function drawEmblem(
  g: Grid,
  spec: EmblemSpec,
  s: Sponsor,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  rasterize(spec, w, h).forEach((p, i) => {
    if (p) g.set(x + (i % w), y + Math.floor(i / w), colourOf(s, p));
  });
  if (!spec.monogram) return;
  const st: TextStyle = { font: 'large', scale: h >= 20 ? 2 : 1, bold: h >= 20, tracking: 0 };
  const mw = textWidth(spec.monogram.ch, st);
  const mh = textHeight(st);
  drawText(
    g,
    spec.monogram.ch,
    st,
    x + Math.floor((w - mw) / 2),
    y + Math.floor((h - mh) / 2),
    colourOf(s, spec.monogram.paint),
  );
}

/** The first style whose text fits `room`, else the last one. */
function fitting(text: string, room: number, styles: readonly TextStyle[]): TextStyle {
  const last = styles[styles.length - 1];
  if (!last) throw new Error('no styles');
  return styles.find((st) => textWidth(text, st) <= room) ?? last;
}

const DESC: TextStyle = { font: 'small', scale: 1, tracking: 2 };

function large(g: Grid, s: Sponsor): void {
  const W = g.width;
  switch (s.layout) {
    case 'mark': {
      const E = 24;
      const name = fitting(s.name, W - E - 14, [
        { font: 'large', scale: 2, bold: true, italic: s.italic, tracking: 2 },
        { font: 'large', scale: 2, bold: false, italic: s.italic, tracking: 2 },
        { font: 'large', scale: 2, bold: false, italic: s.italic, tracking: 1 },
      ]);
      const desc = DESC;
      const textW = Math.max(textWidth(s.name, name), textWidth(s.descriptor, desc));
      const x0 = Math.floor((W - (E + 7 + textW)) / 2);
      const spec = EMBLEMS[s.id];
      if (spec) drawEmblem(g, spec, s, x0, 4, E, E);
      drawText(g, s.name, name, x0 + E + 7, 5, s.ink);
      drawText(g, s.descriptor, desc, x0 + E + 7, 23, s.mark);
      return;
    }
    case 'speed': {
      const name = fitting(s.name, W - 4 - 17, [
        { font: 'large', scale: 3, bold: true, italic: true, tracking: 2 },
        { font: 'large', scale: 3, bold: true, italic: true, tracking: 1 },
        { font: 'large', scale: 2, scaleY: 3, bold: true, italic: true, tracking: 2 },
      ]);
      const nw = textWidth(s.name, name);
      const lead = 17;
      const x0 = Math.floor((W - (lead + nw)) / 2);
      const top = 2;
      const h = textHeight(name);
      const shift = (row: number): number => Math.floor((h - 1 - row) / SLANT);
      // three speed bars, longest on top, ending a gap before the name
      [14, 10, 6].forEach((len, k) => {
        for (let r = k * 8; r < k * 8 + 5; r++)
          for (let x = 0; x < len; x++) g.set(x0 + 14 - len + x + shift(r), top + r, s.mark);
      });
      drawText(g, s.name, name, x0 + lead, top, s.ink);
      const dw = textWidth(s.descriptor, DESC);
      drawText(g, s.descriptor, DESC, x0 + lead + nw - dw - 2, 26, s.mark);
      return;
    }
    case 'block': {
      const band = 30;
      g.fill(0, 0, band, g.height, s.mark);
      const pic = PICTOGRAMS[s.id];
      if (pic) drawEmblem(g, pic, s, 4, 5, band - 8, 22);
      const name: TextStyle = { font: 'large', scale: 2, scaleY: 3, bold: true, tracking: 2 };
      const nw = textWidth(s.name, name);
      const dw = textWidth(s.descriptor, DESC);
      const room = W - band;
      const x0 = band + Math.floor((room - Math.max(nw, dw)) / 2);
      drawText(g, s.name, name, x0, 2, s.ink);
      drawText(g, s.descriptor, DESC, x0, 26, s.mark);
      return;
    }
    case 'wide': {
      const name = fitting(s.name, W - 8, [
        { font: 'large', scale: 2, tracking: 6 },
        { font: 'large', scale: 2, tracking: 4 },
      ]);
      const nw = textWidth(s.name, name);
      const x0 = Math.floor((W - nw) / 2);
      drawText(g, s.name, name, x0, 4, s.ink);
      const ruleY = 21;
      const mid = x0 + Math.floor(nw / 2);
      for (let x = x0; x < x0 + nw; x++) g.set(x, ruleY, s.mark);
      {
        // a lozenge sitting on the rule
        for (let d = -3; d <= 3; d++)
          for (let x = -2; x <= 2; x++) g.set(mid + x, ruleY + d, s.field);
        for (let d = -3; d <= 3; d++) {
          const half = 3 - Math.abs(d);
          g.set(mid - half, ruleY + d, s.mark);
          g.set(mid + half, ruleY + d, s.mark);
        }
      }
      const desc: TextStyle = { ...DESC, tracking: 4 };
      const dw = textWidth(s.descriptor, desc);
      drawText(g, s.descriptor, desc, Math.floor((W - dw) / 2), 25, s.mark);
      return;
    }
    case 'word': {
      const bold = !s.alternate;
      const name = fitting(s.name, W - 8, [
        { font: 'large', scale: 3, bold, italic: s.italic, tracking: 2 },
        { font: 'large', scale: 2, scaleY: 3, bold, italic: s.italic, tracking: 2 },
        { font: 'large', scale: 2, scaleY: 3, italic: s.italic, tracking: 2 },
        { font: 'large', scale: 2, scaleY: 3, italic: s.italic, tracking: 1 },
      ]);
      const nw = textWidth(s.name, name);
      const x0 = Math.floor((W - nw) / 2);
      const alt = s.alternate ? s.mark : undefined;
      drawText(g, s.name, name, x0, 4, s.ink, alt);
      // descriptor flush right under the name, a rule running into it
      const dw = textWidth(s.descriptor, DESC);
      const dx = x0 + nw - dw;
      drawText(g, s.descriptor, DESC, dx, 26, s.mark);
      for (let x = x0; x < dx - 3; x++) g.set(x, 28, s.mark);
      return;
    }
  }
}

function small(g: Grid, s: Sponsor): void {
  const W = g.width;
  const H = g.height;
  switch (s.layout) {
    case 'mark': {
      // the 3 x 5 font stays upright: slanted, it turns to mush
      const name: TextStyle = { font: 'small', scale: 1, tracking: 1 };
      const nw = textWidth(s.name, name);
      const spec = EMBLEMS[s.id];
      const E = [10, 9, 8].find((e) => 1 + e + 2 + nw + 1 <= W);
      if (spec && E !== undefined) {
        const x0 = Math.floor((W - (E + 2 + nw)) / 2);
        drawEmblem(g, spec, s, x0, Math.floor((H - E) / 2), E, E);
        drawText(g, s.name, name, x0 + E + 2, 5, s.ink);
      } else {
        const big = fitting(s.name, W - 2, [
          { font: 'large', scale: 1, italic: s.italic, tracking: 1 },
          name,
        ]);
        const bw = textWidth(s.name, big);
        drawText(g, s.name, big, Math.floor((W - bw) / 2), big.font === 'large' ? 3 : 5, s.ink);
        for (let x = 0; x < bw; x++) g.set(Math.floor((W - bw) / 2) + x, 12, s.mark);
      }
      return;
    }
    case 'speed': {
      const name = fitting(s.name, W - 2 - 4, [
        { font: 'large', scale: 1, italic: true, tracking: 1 },
        { font: 'small', scale: 1, tracking: 1 },
      ]);
      const nw = textWidth(s.name, name);
      const x0 = Math.floor((W - (nw + 4)) / 2);
      const top = 3;
      for (let r = 0; r < 7; r++) {
        const sh = Math.floor((6 - r) / SLANT);
        if (r % 3 !== 2)
          for (let x = r < 3 ? 0 : r < 6 ? 1 : 2; x < 3; x++) g.set(x0 + x + sh, top + r, s.mark);
      }
      drawText(g, s.name, name, x0 + 4, name.font === 'large' ? top : top + 2, s.ink);
      for (let x = 0; x < nw - 2; x++) g.set(x0 + 4 + x, 11, s.mark);
      return;
    }
    case 'block': {
      const band = 5;
      g.fill(0, 0, band, H, s.mark);
      const name = fitting(s.name, W - band - 2, [
        { font: 'large', scale: 1, scaleY: 1, bold: true, tracking: 1 },
        { font: 'large', scale: 1, tracking: 1 },
        { font: 'small', scale: 1, tracking: 1 },
      ]);
      const nw = textWidth(s.name, name);
      const y = name.font === 'large' ? 3 : 5;
      drawText(g, s.name, name, band + Math.floor((W - band - nw) / 2), y, s.ink);
      for (let x = 0; x < nw; x++) g.set(band + Math.floor((W - band - nw) / 2) + x, 11, s.mark);
      return;
    }
    case 'wide': {
      const name = fitting(s.name, W - 2, [
        { font: 'small', scale: 1, tracking: 2 },
        { font: 'small', scale: 1, tracking: 1 },
      ]);
      const nw = textWidth(s.name, name);
      const x0 = Math.floor((W - nw) / 2);
      drawText(g, s.name, name, x0, 5, s.ink);
      for (let x = x0; x < x0 + nw; x++) {
        g.set(x, 2, s.mark);
        g.set(x, 12, s.mark);
      }
      return;
    }
    case 'word': {
      const bold = !s.alternate;
      const name = fitting(s.name, W - 2, [
        { font: 'large', scale: 1, bold, italic: s.italic, tracking: 1 },
        { font: 'large', scale: 1, italic: s.italic, tracking: 1 },
        { font: 'small', scale: 1, tracking: 1 },
      ]);
      const nw = textWidth(s.name, name);
      const x0 = Math.floor((W - nw) / 2);
      drawText(
        g,
        s.name,
        name,
        x0,
        name.font === 'large' ? 3 : 5,
        s.ink,
        s.alternate ? s.mark : undefined,
      );
      if (!s.alternate) for (let x = x0; x < x0 + nw; x++) g.set(x, 12, s.mark);
      return;
    }
  }
}

export function logoPixels(s: Sponsor, size: LogoSize): LogoImage {
  const { width, height } = LOGO_SIZES[size];
  const g = new Grid(width, height, s.field);
  if (size === 'large') large(g, s);
  else small(g, s);
  return { width, height, pixels: g.pixels };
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
