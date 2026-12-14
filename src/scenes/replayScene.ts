import { loadLastReplay } from '@/ui/replayStore';
import { button, card, layer } from '@/ui/MenuList';
import { runGame } from './gameScene';

/**
 * `?scene=replay`: the last race kept (ui/replayStore.ts), played back through the same game with the
 * replay controls. Without one, a short note and the way back to the menu.
 */
export async function runReplay(
  canvas: HTMLCanvasElement,
  overlay: HTMLElement,
  onFrame: () => void,
): Promise<void> {
  const replay = await loadLastReplay();
  if (replay && replay.header.track === 'baku') {
    runGame(canvas, overlay, onFrame, replay);
    return;
  }
  const text = document.createElement('div');
  text.className = 'pg-section';
  text.textContent = replay ? 'BU TRASSIN TƏKRARI OYNADILA BİLMİR' : 'SAXLANMIŞ TƏKRAR YOXDUR';
  const menu = button(
    'MENYU ▸',
    () => {
      location.search = '?session=menu';
    },
    'go',
  );
  document.body.append(layer('pg-shade', card('TƏKRAR', 'SON YARIŞ', text, ['', menu])));
  onFrame();
}
