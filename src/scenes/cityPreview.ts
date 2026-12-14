import { FollowCamera } from '@/render/FollowCamera';
import { GameView } from '@/render/GameView';
import { GroundRenderer } from '@/render/GroundRenderer';
import { Scene } from '@/render/Scene';
import { bakuTrack, bakuWorld } from '@/world/baku';
import { GroundPlan } from '@/world/GroundPlan';

/**
 * Free camera over the city with no cars: ?scene=city&x=&y=&angle= (metres, degrees; angle is the compass-like
 * world direction that points up the screen, 0 = east, 90 = south). A development and photo view.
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
  const scene = new Scene();
  cam.lookAt(num('x', -490), num('y', 316), (num('angle', -90) * Math.PI) / 180);
  const frame = (): void => {
    view.resize(innerWidth, innerHeight, window.devicePixelRatio || 1);
    cam.update(view.anchorX, view.anchorY);
    view.ctx.fillStyle = '#cbc2ad';
    view.ctx.fillRect(0, 0, view.width, view.height);
    ground.draw(view.ctx, cam, view.width, view.height, 10000);
    scene.draw(view.ctx, view.shadows.ctx, cam, view.width, view.height);
    onFrame();
  };
  addEventListener('resize', frame);
  frame();
}
