import { runBrands } from '@/scenes/brands';
import { runCityPreview } from '@/scenes/cityPreview';
import { runFxPreview } from '@/scenes/fxPreview';
import { runGallery } from '@/scenes/gallery';
import { runGame } from '@/scenes/gameScene';
import { runMapScene } from '@/scenes/mapScene';
import { runReplay } from '@/scenes/replayScene';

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

const scene = new URLSearchParams(location.search).get('scene') ?? 'game';
document.documentElement.dataset.scene = scene;
switch (scene) {
  case 'gallery':
    runGallery(canvas, 3);
    ready();
    break;
  case 'brands':
    runBrands(canvas);
    ready();
    break;
  case 'city':
    runCityPreview(canvas, ready);
    break;
  case 'fx':
    runFxPreview(canvas, ready);
    break;
  case 'map':
    runMapScene(canvas, hud, ready);
    break;
  case 'replay':
    void runReplay(canvas, document.body, ready);
    break;
  default:
    runGame(canvas, document.body, ready);
}
