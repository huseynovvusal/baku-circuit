import { runCityPreview } from '@/scenes/cityPreview';
import { runGallery } from '@/scenes/gallery';
import { runMapScene } from '@/scenes/mapScene';

function required<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`Missing ${what}`);
  return value;
}

const canvas = required(document.querySelector<HTMLCanvasElement>('#game'), '#game');
const hud = required(document.querySelector<HTMLDivElement>('#hud'), '#hud');

/** Lets the screenshot tool know a frame is on screen. */
const ready = (): void => {
  document.documentElement.dataset.ready = '1';
};

const scene = new URLSearchParams(location.search).get('scene') ?? 'map';
document.documentElement.dataset.scene = scene;
switch (scene) {
  case 'gallery':
    runGallery(canvas, 3);
    ready();
    break;
  case 'city':
    runCityPreview(canvas, ready);
    break;
  default:
    runMapScene(canvas, hud, ready);
}
