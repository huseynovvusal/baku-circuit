import { css } from '@/core/color';
import { SPONSORS, type Sponsor } from '@/brands/brands';
import { LOGO_LAYOUTS, logoCanvas, logoPixels } from '@/brands/logo';

/**
 * Sponsor sheet, a development view opened with ?scene=brands: every invented sponsor with its large logo
 * (3 screen px per logo px), its small banner logo at 2x and 1:1, name, category, tagline and gloss.
 */

const BG = '#2a2c33';
const CARD = '#1d1f25';
const TEXT = '#eeeae0';
const DIM = '#a9a69c';
const COLS = 6;
const PAD = 8;
const TITLE = 26;
const BIG = 3;

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line === '' ? word : `${line} ${word}`;
    if (line !== '' && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line !== '') lines.push(line);
  return lines;
}

function card(
  ctx: CanvasRenderingContext2D,
  s: Sponsor,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.fillStyle = CARD;
  ctx.fillRect(x, y, w, h);
  const large = LOGO_LAYOUTS.large;
  const small = LOGO_LAYOUTS.small;
  const lx = x + Math.floor((w - large.width * BIG) / 2);
  ctx.drawImage(
    logoCanvas(logoPixels(s, 'large')),
    lx,
    y + 6,
    large.width * BIG,
    large.height * BIG,
  );
  const sy = y + 6 + large.height * BIG + 6;
  const smallCanvas = logoCanvas(logoPixels(s, 'small'));
  ctx.drawImage(smallCanvas, lx, sy, small.width * 2, small.height * 2);
  ctx.drawImage(
    smallCanvas,
    lx + small.width * 2 + 6,
    sy + small.height / 2,
    small.width,
    small.height,
  );
  // colour chips
  [s.field, s.ink, s.mark].forEach((c, i) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(lx + large.width * BIG - 3 * 12 + i * 12, sy + 8, 10, 10);
  });
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  ctx.strokeRect(lx + large.width * BIG - 36 - 0.5, sy + 7.5, 36, 12);

  let ty = sy + small.height * 2 + 14;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = TEXT;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(s.name, lx, ty);
  const nameW = ctx.measureText(s.name).width;
  ctx.fillStyle = DIM;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(s.category, lx + nameW + 6, ty);
  ctx.fillStyle = TEXT;
  ctx.font = '11px system-ui, sans-serif';
  for (const line of wrap(ctx, s.tagline, w - 2 * (lx - x))) {
    ty += 13;
    ctx.fillText(line, lx, ty);
  }
  ctx.fillStyle = DIM;
  ctx.font = 'italic 11px system-ui, sans-serif';
  for (const line of wrap(ctx, s.gloss, w - 2 * (lx - x))) {
    ty += 13;
    ctx.fillText(line, lx, ty);
  }
}

export function runBrands(canvas: HTMLCanvasElement): void {
  // no map data on this sheet, so the OSM credit would only cover the last card
  document.getElementById('credit')?.remove();
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  ctx.scale(dpr, dpr);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = TEXT;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Sponsors (${String(SPONSORS.length)}), all invented`, PAD, TITLE / 2 + 2);
  ctx.fillStyle = DIM;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(
    'large 64x28 at 3x  |  small 36x14 at 2x and 1:1  |  field, ink, mark',
    250,
    TITLE / 2 + 2,
  );
  const rows = Math.ceil(SPONSORS.length / COLS);
  const cw = (W - PAD * (COLS + 1)) / COLS;
  const ch = (H - TITLE - PAD * rows) / rows;
  SPONSORS.forEach((s, i) => {
    const cx = PAD + (i % COLS) * (cw + PAD);
    const cy = TITLE + Math.floor(i / COLS) * (ch + PAD);
    card(ctx, s, Math.round(cx), Math.round(cy), Math.floor(cw), Math.floor(ch));
  });
}
