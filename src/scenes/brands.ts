import { css } from '@/core/color';
import { SPONSORS, type Sponsor } from '@/brands/brands';
import { LOGO_SIZES, logoCanvas, logoPixels } from '@/brands/logo';

/**
 * Sponsor sheet, a development view opened with ?scene=brands: every invented sponsor with its large board
 * logo (2 screen px per logo px), its small banner logo at 2x and 1:1, name, tagline, category and the idea
 * behind the brand. All of them are original brands made for the game.
 */

const BG = '#26282e';
const CARD = '#1b1d22';
const TEXT = '#eeeae0';
const DIM = '#a3a096';
const COLS = 4;
const PAD = 8;
const TITLE = 24;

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
  const L = LOGO_SIZES.large;
  const S = LOGO_SIZES.small;
  const lx = x + 6;
  ctx.drawImage(logoCanvas(logoPixels(s, 'large')), lx, y + 5, L.width * 2, L.height * 2);
  const sy = y + 5 + L.height * 2 + 5;
  const smallCanvas = logoCanvas(logoPixels(s, 'small'));
  ctx.drawImage(smallCanvas, lx, sy, S.width * 2, S.height * 2);
  ctx.drawImage(smallCanvas, lx + S.width * 2 + 4, sy + S.height, S.width, S.height);
  [s.field, s.ink, s.mark].forEach((c, i) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(lx + S.width * 2 + 4 + i * 12, sy, 10, 10);
  });
  const tx = lx + S.width * 3 + 10;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = TEXT;
  ctx.font = 'bold 12px system-ui, sans-serif';
  const title = `${s.name} ${s.descriptor}`;
  ctx.fillText(title, tx, sy + 10);
  ctx.fillStyle = TEXT;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(s.tagline, tx, sy + 23);
  ctx.fillStyle = DIM;
  ctx.font = 'italic 10px system-ui, sans-serif';
  ctx.fillText(`${s.category}: ${s.nod}`, tx, sy + 35);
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
  ctx.textBaseline = 'middle';
  ctx.fillStyle = TEXT;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(`Sponsors (${String(SPONSORS.length)}), original brands`, PAD, TITLE / 2 + 1);
  ctx.fillStyle = DIM;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(
    'board 128x32 at 2x  |  banner 36x14 at 2x and 1:1  |  field, ink, mark',
    250,
    TITLE / 2 + 1,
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
