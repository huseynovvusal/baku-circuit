import { Game } from '@/game/Game';
import { bakuTrack, bakuWorld } from '@/world/baku';

/** Where the Maiden Tower stands, metres. The default drive starts a little before it. */
const MAIDEN_TOWER = [-490, 316] as const;

/**
 * The game itself. URL parameters: demo=1 (autopilot), at=<lap distance in metres>, t=<seconds> (simulate
 * that long, draw one frame and stop), h=<screen height in game pixels>.
 */
export function runGame(
  canvas: HTMLCanvasElement,
  overlay: HTMLElement,
  onFrame: () => void,
): Game {
  const q = new URLSearchParams(location.search);
  const num = (key: string): number | null => {
    const raw = q.get(key);
    const v = raw === null ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  };
  const nearTower = bakuTrack.locate(MAIDEN_TOWER[0], MAIDEN_TOWER[1]).d;
  const game = new Game(canvas, overlay, bakuWorld, bakuTrack, {
    demo: q.get('demo') === '1',
    startAt: num('at') ?? nearTower - 320,
    freezeAt: num('t'),
    viewHeight: num('h'),
  });
  game.start(onFrame);
  return game;
}
