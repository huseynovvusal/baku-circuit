import { FollowCamera } from '@/render/FollowCamera';
import { GameView } from '@/render/GameView';
import { GroundRenderer } from '@/render/GroundRenderer';
import { BuildingRenderer, type RevealPoint } from '@/render/buildings';
import { Scene } from '@/render/Scene';
import { bakuTrack, bakuWorld } from '@/world/baku';
import { GroundPlan } from '@/world/GroundPlan';

/**
 * Free camera over the city with no cars: ?scene=city&x=&y=&angle= (metres, degrees; angle is the compass-like
 * world direction that points up the screen, 0 = east, 90 = south). A development and photo view.
 * reveal=x,y;x,y marks points the buildings must not hide (as the cars do in the game). perf=N draws N frames
 * and writes the mean time of one frame in milliseconds to <html data-perf>.
 */
export function runCityPreview(canvas: HTMLCanvasElement, onFrame: () => void): void {
  const q = new URLSearchParams(location.search);
  const num = (key: string, fallback: number): number => {
    const v = Number(q.get(key) ?? NaN);
    return Number.isFinite(v) ? v : fallback;
  };
  const view = new GameView(canvas, num('h', 600));
  const cam = new FollowCamera();
  const ground = new GroundRenderer(new GroundPlan(bakuWorld, bakuTrack));
  const buildings = new BuildingRenderer(bakuWorld.buildings);
  const scene = new Scene().add(buildings);
  const reveal: RevealPoint[] = (q.get('reveal') ?? '')
    .split(';')
    .map((pair) => pair.split(',').map(Number))
    .filter((pair) => pair.length === 2 && pair.every(Number.isFinite))
    .map(([x, y]) => ({ x: x ?? 0, y: y ?? 0 }));
  cam.lookAt(num('x', -490), num('y', 316), (num('angle', -90) * Math.PI) / 180);
  const frame = (): void => {
    view.resize(innerWidth, innerHeight, window.devicePixelRatio || 1);
    cam.update(view.anchorX, view.anchorY);
    view.ctx.fillStyle = '#cbc2ad';
    view.ctx.fillRect(0, 0, view.width, view.height);
    ground.draw(view.ctx, cam, view.width, view.height, 10000);
    buildings.setReveal(reveal);
    scene.draw(view.ctx, view.shadows.ctx, cam, view.width, view.height);
    onFrame();
  };
  addEventListener('resize', frame);
  frame();
  const runs = num('perf', 0);
  if (runs > 0) {
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) frame();
    const perFrame = (performance.now() - t0) / runs;
    document.documentElement.dataset.perf = JSON.stringify({
      ms: Number(perFrame.toFixed(3)),
      buildings: buildings.visible,
      width: view.width,
      height: view.height,
    });
  }
}
