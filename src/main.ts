import { attachPanZoom } from '@/core/input';
import { runGallery } from '@/game/gallery';
import { boundsOf, Camera } from '@/render/camera';
import { drawMap } from '@/render/mapView';
import { parseView } from '@/render/viewQuery';
import { bakuTrack, bakuWorld } from '@/world/baku';

function required<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`Missing ${what}`);
  return value;
}

const canvas = required(document.querySelector<HTMLCanvasElement>('#game'), '#game');
const hud = required(document.querySelector<HTMLDivElement>('#hud'), '#hud');
const ctx = required(canvas.getContext('2d'), '2D context');

const scene = new URLSearchParams(location.search).get('scene');

const cam = new Camera();
const view = parseView(location.search);
const trackBounds = boundsOf(bakuTrack.points);
let dirty = true;
let userMoved = false;
const dpr = (): number => window.devicePixelRatio || 1;

/** Default view frames the whole lap. URL parameters (x, y, zoom) override it. */
function applyView(): void {
  cam.fit(trackBounds, canvas.width, canvas.height);
  if (view.x !== undefined) cam.x = view.x;
  if (view.y !== undefined) cam.y = view.y;
  if (view.zoom !== undefined) cam.setZoom(view.zoom * dpr());
}

function resize(): void {
  canvas.width = Math.round(innerWidth * dpr());
  canvas.height = Math.round(innerHeight * dpr());
  if (!userMoved) applyView();
  dirty = true;
}

attachPanZoom(
  canvas,
  (dx, dy) => {
    cam.pan(dx * dpr(), dy * dpr());
    userMoved = true;
    dirty = true;
  },
  (f) => {
    cam.zoomAt(f);
    userMoved = true;
    dirty = true;
  },
);

hud.textContent = `Baku City Circuit · ${Math.round(bakuTrack.length)} m · ${bakuTrack.corners.length} döngü · sürüklə, təkərlə zoom`;

function frame(): void {
  if (dirty) {
    drawMap(ctx, cam, bakuWorld, bakuTrack, dpr());
    dirty = false;
    // lets the screenshot tool know a frame is on screen
    document.documentElement.dataset.ready = '1';
  }
  requestAnimationFrame(frame);
}

if (scene === 'gallery') {
  runGallery(canvas, 4);
  document.documentElement.dataset.ready = '1';
} else {
  addEventListener('resize', resize);
  resize();
  frame();
}
