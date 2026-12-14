import { GameSound } from '@/audio/GameSound';
import { castleSpan, SoundscapeMap } from '@/audio/soundscape';
import { KerbMap } from '@/audio/surfaces';
import { CarEffects } from '@/fx/CarEffects';
import { Game, type GameOptions } from '@/game/Game';
import { Scenery } from '@/game/Scenery';
import { bakuCorners, bakuPitLane, bakuTrack, bakuWorld } from '@/world/baku';

/** Where the Maiden Tower stands, metres. The default drive starts a little before it. */
const MAIDEN_TOWER = [-491, 317] as const;

/**
 * The game itself. URL parameters: demo=1 (autopilot), at=<lap distance in metres>, cars=<cars on track, 1..20>, t=<seconds> (simulate
 * that long, draw one frame and stop), h=<screen height in game pixels>, px/py/pa=<fixed camera: metres and
 * degrees, pa is the world direction that points up the screen>.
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
    opponents: Math.max(0, Math.min(19, Math.round(num('cars') ?? 10) - 1)),
    freezeAt: num('t'),
    photo: photoView(num('px'), num('py'), num('pa')),
    viewHeight: num('h'),
  });
  const scenery = new Scenery(bakuTrack, game.walls, bakuWorld, game.sim.cars, {
    corners: bakuCorners,
    pitLane: bakuPitLane,
  });
  for (const layer of scenery.layers) game.addLayer(layer);
  const effects = new CarEffects({
    seed: 1,
    stamp: (x, y, size, colour) => {
      game.ground.stamp(x, y, size, colour);
    },
    track: bakuTrack,
  });
  for (const { car, livery } of game.entries) effects.setLivery(car.id, livery.body, livery.accent);
  // sound starts on the first key or click; never in frozen screenshot mode (t=)
  const playerId = game.entries[0]?.car.id ?? 0;
  const sound =
    num('t') === null
      ? new GameSound(window, () => ({
          playerId,
          kerbs: KerbMap.forTrack(bakuTrack),
          soundscape: SoundscapeMap.build(bakuTrack, bakuWorld, {
            stands: scenery.dressing.zones,
            stone: castleSpan(bakuCorners),
          }),
        }))
      : null;
  game.setEffects({
    update: (cars, inputs, events, dt) => {
      effects.update(cars, inputs, events, dt);
      sound?.update(cars, inputs, events, dt);
    },
    draw: (ctx, cam) => {
      effects.draw(ctx, cam);
    },
  });
  game.start(onFrame);
  return game;
}

function photoView(x: number | null, y: number | null, angle: number | null): GameOptions['photo'] {
  if (x === null || y === null) return null;
  return { x, y, angle: ((angle ?? -90) * Math.PI) / 180 };
}
