import { TAU } from '@/core/math';
import { buildFormulaCar, LIVERIES } from '@/models/formulaCar';
import { makeSurface } from '@/render/canvas';
import { LiveStack } from '@/render/LiveStack';
import { VoxelModel } from '@/voxel/VoxelModel';

/** Model sheet: every model at several angles on a plain ground. A development view, opened with ?scene=gallery. */
export function runGallery(canvas: HTMLCanvasElement, scale: number): void {
  const W = Math.ceil(canvas.clientWidth / scale);
  const H = Math.ceil(canvas.clientHeight / scale);
  const { canvas: low, ctx } = makeSurface(W, H, true);
  ctx.fillStyle = '#4a4a52';
  ctx.fillRect(0, 0, W, H);
  const cars = LIVERIES.map((l) => VoxelModel.fromVox(buildFormulaCar(l)));
  const live = new LiveStack(26, 10);
  const shadow = makeSurface(W, H);
  cars.forEach((m, row) => {
    for (let i = 0; i < 8; i++)
      live.drawShadow(shadow.ctx, m, 34 + i * 52, 28 + row * 38, (i / 8) * TAU + 0.2);
  });
  ctx.globalAlpha = 0.3;
  ctx.drawImage(shadow.canvas, 0, 0);
  ctx.globalAlpha = 1;
  cars.forEach((m, row) => {
    for (let i = 0; i < 8; i++) live.draw(ctx, m, 34 + i * 52, 28 + row * 38, (i / 8) * TAU + 0.2);
  });
  canvas.width = W * scale;
  canvas.height = H * scale;
  const out = canvas.getContext('2d');
  if (!out) throw new Error('2D canvas is not available');
  out.imageSmoothingEnabled = false;
  out.drawImage(low, 0, 0, W * scale, H * scale);
}
