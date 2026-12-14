import { attachPanZoom } from '@/core/input';
import { Camera } from '@/render/camera';
import { drawMap } from '@/render/mapView';
import { bakuTrack, bakuWorld } from '@/world/baku';

function required<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`Missing ${what}`);
  return value;
}

const canvas = required(document.querySelector<HTMLCanvasElement>('#game'), '#game');
const hud = required(document.querySelector<HTMLDivElement>('#hud'), '#hud');
const ctx = required(canvas.getContext('2d'), '2D context');

const cam = new Camera();
let dirty = true;
const dpr = (): number => window.devicePixelRatio || 1;

function resize(): void {
  canvas.width = Math.round(innerWidth * dpr());
  canvas.height = Math.round(innerHeight * dpr());
  dirty = true;
}

attachPanZoom(
  canvas,
  (dx, dy) => {
    cam.pan(dx * dpr(), dy * dpr());
    dirty = true;
  },
  (f) => {
    cam.zoomAt(f);
    dirty = true;
  },
);

hud.textContent = `Baku City Circuit · ${Math.round(bakuTrack.length)} m · ${bakuTrack.corners.length} döngü · sürüklə, təkərlə zoom`;

function frame(): void {
  if (dirty) {
    drawMap(ctx, cam, bakuWorld, bakuTrack);
    dirty = false;
  }
  requestAnimationFrame(frame);
}

addEventListener('resize', resize);
resize();
frame();
