import type { Track } from '@/world/track';
import type { Pt, WorldFile } from '@/world/types';
import type { Camera } from './camera';

const C = {
  ground: '#dcd2bc',
  sea: '#5c94b8',
  park: '#9cbb80',
  road: '#f2eee4',
  building: '#b9a888',
  buildingTall: '#7d6e58',
  tree: '#2f6a34',
  asphalt: '#4a4a52',
  barrier: '#16161b',
  pit: '#f39a1a',
  corner: '#d9261a',
};

/** Top-down debug view of the real-world data. Replaced by the voxel renderer later. */
export function drawMap(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  world: WorldFile,
  track: Track,
  /** device pixels per CSS pixel, keeps labels readable on dense screens */
  uiScale = 1,
): void {
  const { width: w, height: h } = ctx.canvas;
  const P = (p: Pt) => cam.toScreen(p[0], p[1], w, h);

  const path = (pts: readonly Pt[], close: boolean) => {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = P(p);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    if (close) ctx.closePath();
  };

  ctx.fillStyle = C.ground;
  ctx.fillRect(0, 0, w, h);

  for (const poly of world.sea) {
    path(poly, true);
    ctx.fillStyle = C.sea;
    ctx.fill();
  }
  for (const poly of world.water) {
    path(poly, true);
    ctx.fillStyle = C.sea;
    ctx.fill();
  }
  for (const poly of world.parks) {
    path(poly, true);
    ctx.fillStyle = C.park;
    ctx.fill();
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const r of world.roads) {
    path(r.pts, false);
    ctx.strokeStyle = C.road;
    ctx.lineWidth = Math.max(1, (r.kind === 'trunk' || r.kind === 'primary' ? 12 : 5) * cam.zoom);
    ctx.stroke();
  }
  for (const b of world.buildings) {
    path(b.poly, true);
    ctx.fillStyle = (b.h ?? 0) > 30 ? C.buildingTall : C.building;
    ctx.fill();
  }
  ctx.fillStyle = C.tree;
  const tr = Math.max(1.5, 2.5 * cam.zoom);
  for (const t of world.trees) {
    const [x, y] = P(t.p);
    ctx.fillRect(x - tr, y - tr, tr * 2, tr * 2);
  }

  // track: barrier edge, then asphalt
  path(track.points, true);
  ctx.strokeStyle = C.barrier;
  ctx.lineWidth = Math.max(3, 15 * cam.zoom);
  ctx.stroke();
  ctx.strokeStyle = C.asphalt;
  ctx.lineWidth = Math.max(2, 11 * cam.zoom);
  ctx.stroke();

  path(track.pitLane, false);
  ctx.strokeStyle = C.pit;
  ctx.lineWidth = Math.max(1.5, 5 * cam.zoom);
  ctx.stroke();

  ctx.font = `bold ${String(12 * uiScale)}px system-ui`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of track.corners) {
    const [x, y] = P(track.pointAt(c.at));
    ctx.beginPath();
    ctx.arc(x, y, 9 * uiScale, 0, Math.PI * 2);
    ctx.fillStyle = C.corner;
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(String(c.number), x, y + 0.5 * uiScale);
  }

  // start/finish
  const [sx, sy] = P(track.pointAt(0));
  ctx.fillStyle = '#fff';
  ctx.fillRect(sx - 4 * uiScale, sy - 4 * uiScale, 8 * uiScale, 8 * uiScale);
}
