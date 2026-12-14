import { attachPanZoom } from '@/core/input';
import { boundsOf, Camera } from '@/render/camera';
import { drawMap } from '@/render/mapView';
import { parseView } from '@/render/viewQuery';
import { bakuTrack, bakuWorld } from '@/world/baku';

/** Flat debug map of the track and the city data. Opened with ?scene=map. */
export function runMapScene(
  canvas: HTMLCanvasElement,
  hud: HTMLElement,
  onFrame: () => void,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  const cam = new Camera();
  const view = parseView(location.search);
  const trackBounds = boundsOf(bakuTrack.points);
  let dirty = true;
  let userMoved = false;
  const dpr = (): number => window.devicePixelRatio || 1;

  /** Default view frames the whole lap. URL parameters (x, y, zoom) override it. */
  const applyView = (): void => {
    cam.fit(trackBounds, canvas.width, canvas.height);
    if (view.x !== undefined) cam.x = view.x;
    if (view.y !== undefined) cam.y = view.y;
    if (view.zoom !== undefined) cam.setZoom(view.zoom * dpr());
  };
  const resize = (): void => {
    canvas.width = Math.round(innerWidth * dpr());
    canvas.height = Math.round(innerHeight * dpr());
    if (!userMoved) applyView();
    dirty = true;
  };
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
  hud.textContent = `Baku City Circuit · ${String(Math.round(bakuTrack.length))} m · ${String(bakuTrack.corners.length)} döngü · sürüklə, təkərlə zoom`;
  const frame = (): void => {
    if (dirty) {
      drawMap(ctx, cam, bakuWorld, bakuTrack, dpr());
      dirty = false;
      onFrame();
    }
    requestAnimationFrame(frame);
  };
  addEventListener('resize', resize);
  resize();
  frame();
}
