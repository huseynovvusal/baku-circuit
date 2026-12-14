import { compoundParam } from '@/race/TyreSetup';
import type { ForcedIncident, Response } from '@/race/Neutralisation';
import type { Compound } from '@/sim/Tyres';
import { exposeCapture, FrameCapture } from '@/audio/capture';
import { GameSound } from '@/audio/GameSound';
import { castleSpan, SoundscapeMap } from '@/audio/soundscape';
import { KerbMap } from '@/audio/surfaces';
import { CarEffects } from '@/fx/CarEffects';
import { Game, type GameOptions } from '@/game/Game';
import { startWhenLoaded } from '@/game/Preload';
import { Scenery } from '@/game/Scenery';
import { raceLaps } from '@/race/raceDistance';
import { bakuCorners, bakuPitLane, bakuTrack, bakuWorld } from '@/world/baku';
import type { Replay } from '@/race/replay/Replay';
import { entryScreen } from './flow';
import { raceExtras } from './raceExtras';
import { Shell } from './shell';
import { readChoice } from './weekend';
import { weekendSetup } from './weekendScene';

/** Where the Maiden Tower stands, metres. The default drive starts a little before it. */
const MAIDEN_TOWER = [-491, 317] as const;

/**
 * The game itself. URL parameters: demo=1 (autopilot), at=<lap distance in metres>, cars=<cars on track, 1..20>, t=<seconds> (simulate
 * that long, draw one frame and stop), h=<screen height in game pixels>, px/py/pa=<fixed camera: metres and
 * degrees, pa is the world direction that points up the screen>, rec=<seconds> (recording mode: a tool steps
 * the frames and takes the sound, see audio/capture.ts and tools/perf/recordAv.mjs), formation=1 (a formation
 * lap before the start lights; puts the grid at at=0), ff=1 or ff=<n> (the formation lap runs 8 or n times
 * faster), wide=1 with demo=1 (the autopilot runs wide at the marked corners: track-limits test), box=<laps>
 * (every car boxes at the end of those laps), tyres=0 (no tyre model), tyrerule=0 (no two-compound rule),
 * incident=<lap metres>@<race seconds> with type=yellow|vsc|sc|red (a forced incident, default sc).
 * A bare URL opens the title screen and then the main menu (as `session=menu`), the autopilot racing behind.
 */
export function runGame(
  canvas: HTMLCanvasElement,
  overlay: HTMLElement,
  onFrame: () => void,
  /** play this replay back instead of racing (scene=replay, see replayScene.ts) */
  replay: Replay | null = null,
): Game {
  const q = new URLSearchParams(location.search);
  const num = (key: string): number | null => {
    const raw = q.get(key);
    const v = raw === null ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  };
  const rec = num('rec');
  // before the game asks for its first frame: in recording mode the tool owns the frame clock
  const capture = rec !== null && rec > 0 ? new FrameCapture(window, rec) : null;
  const nearTower = bakuTrack.locate(MAIDEN_TOWER[0], MAIDEN_TOWER[1]).d;
  const formation = q.get('formation') === '1';
  // a formation lap starts from the real grid
  const at = num('at') ?? (formation ? 0 : null);
  const ff = num('ff');
  // a bare URL is the title, then the main menu: the menu page's race runs behind it
  const entry = entryScreen(q);
  const sessionQuery = entry === 'title' ? new URLSearchParams('session=menu') : q;
  // session=menu|practice|quali|race (see weekendScene.ts): its options replace the plain game's
  const weekend = weekendSetup(sessionQuery, bakuTrack, bakuPitLane);
  // replays and broadcast cards on race pages (raceExtras.ts); a replay's own options win over the URL's
  const extras = raceExtras(q, entry === 'title' ? null : readChoice(q), replay);
  const options: GameOptions = {
    demo: q.get('demo') === '1',
    startAt: at ?? nearTower - 320,
    opponents: Math.max(0, Math.min(19, Math.round(num('cars') ?? 10) - 1)),
    freezeAt: num('t'),
    photo: photoView(num('px'), num('py'), num('pa')),
    viewHeight: num('h'),
    // start lights only on the real grid (at=0); lights=0 skips them, seed=<n> fixes the hold
    startSeed:
      at === 0 && num('lights') !== 0
        ? (num('seed') ?? (num('t') === null ? Date.now() % 100000 : 1))
        : null,
    // race distance: laps=<n> or dist=10|25|50|100 (percent of the 51-lap Grand Prix)
    laps: raceLaps(num('laps'), num('dist')),
    formation,
    fastForward: ff === null ? 1 : ff === 1 ? 8 : ff,
    wide: q.get('wide') === '1',
    // box=<lap>[,<lap>...]: every car (the demo car too) boxes at the end of these laps (pit stop tests)
    boxLaps: q
      .get('box')
      ?.split(',')
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0),
    // tyres: tyre=s|m|h the player's starting set, wear=<x> wear multiplier, tyrerule=0 no two-compound
    // rule, tyres=0 no tyre model at all (grip 1, no tyre stops: the old behaviour for pictures and tests)
    ...tyreOptions(q.get('tyre'), num('wear'), q.get('tyrerule'), q.get('tyres')),
    // incident=<lap metres>@<race seconds>&type=yellow|vsc|sc|red: race control's response, forced
    ...incidentOption(q.get('incident'), q.get('type')),
    ...weekend.options,
    ...extras.options,
  };
  const game = new Game(canvas, overlay, bakuWorld, bakuTrack, options);
  const scenery = new Scenery(bakuTrack, game.walls, bakuWorld, game.sim.cars, {
    corners: bakuCorners,
    pitLane: bakuPitLane,
  });
  for (const layer of scenery.layers) game.addLayer(layer);
  // the gantry over the start line shows the race's lights: green for the formation lap, then the reds
  scenery.showLamps(() => game.race.lamps(game.sim.tick));
  // the marshal posts start the marshal sectors; the marshals show their sector's flag
  const flags = game.race.flags;
  if (flags) {
    flags.setPosts(scenery.posts);
    scenery.showFlags((d) => flags.sectorFlag(flags.sectorAt(d)));
  }
  const effects = new CarEffects({
    seed: 1,
    stamp: (x, y, size, colour) => {
      game.ground.stamp(x, y, size, colour);
    },
    track: bakuTrack,
  });
  for (const { car, livery } of game.entries) effects.setLivery(car.id, livery.body, livery.accent);
  // sound starts on the first key or click (or with a recording); never in frozen screenshot mode (t=)
  const sound =
    num('t') === null
      ? new GameSound(
          window,
          {
            playerId: game.entries[0]?.car.id ?? 0,
            kerbs: KerbMap.forTrack(bakuTrack),
            soundscape: SoundscapeMap.building(bakuTrack, bakuWorld, {
              stands: scenery.dressing.zones,
              stone: castleSpan(bakuCorners),
            }),
            autoRev: true,
          },
          capture,
        )
      : null;
  if (capture && sound) exposeCapture(window, capture, sound);
  // title, menus, pause, settings, the way on after a session (UI only)
  const shell = new Shell({
    game,
    sound,
    entry,
    choice: entry === 'title' ? null : readChoice(q),
    title: { points: bakuTrack.points, length: bakuTrack.length, corners: bakuCorners.length },
    frozen: num('t') !== null,
    human: !(weekend.options.demo ?? q.get('demo') === '1') && rec === null && replay === null,
    timed: weekend.options.rules !== undefined,
    replay: replay !== null,
    ...(extras.watchReplay ? { watchReplay: extras.watchReplay } : {}),
    demoSeason: q.get('season') === 'demo',
  });
  let lightsTick = -1;
  game.setEffects({
    update: (cars, inputs, events, dt) => {
      effects.update(cars, inputs, events, dt);
      const lights = game.startLights;
      if (sound && lights) {
        const tick = game.sim.tick;
        if (lightsTick < 0 && lights.holding(tick)) sound.cue({ type: 'grid' });
        for (const e of lights.eventsIn(lightsTick, tick))
          sound.cue(e.type === 'lightOn' ? { type: 'lightOn', index: e.light } : e);
        lightsTick = tick;
      }
      sound?.update(cars, inputs, events, dt);
    },
    draw: (ctx, cam) => {
      effects.draw(ctx, cam);
    },
  });
  // a loading screen prepares the map first (not for frozen screenshots); warm=<metres> prepares more lap
  startWhenLoaded(
    game,
    scenery,
    bakuTrack,
    { frozen: num('t') !== null, warmMetres: num('warm') },
    shell.wrap(extras.attach(game, options, weekend.attach(game, onFrame))),
  );
  return game;
}

function photoView(x: number | null, y: number | null, angle: number | null): GameOptions['photo'] {
  if (x === null || y === null) return null;
  return { x, y, angle: ((angle ?? -90) * Math.PI) / 180 };
}

/** Tyre options from the URL; only those given. */
function tyreOptions(
  tyre: string | null,
  wear: number | null,
  rule: string | null,
  tyres: string | null,
): { startTyre?: Compound; tyreWear?: number; compoundRule?: boolean; tyres?: boolean } {
  const startTyre = compoundParam(tyre);
  return {
    ...(startTyre ? { startTyre } : {}),
    ...(wear !== null && wear >= 0 ? { tyreWear: wear } : {}),
    ...(rule === '0' ? { compoundRule: false } : rule === '1' ? { compoundRule: true } : {}),
    ...(tyres === '0' ? { tyres: false } : {}),
  };
}

/** A forced incident from the URL (`incident=2600@150`, `type=sc`); none when malformed. */
export function incidentOption(
  at: string | null,
  type: string | null,
): { incident?: ForcedIncident } {
  const m = at === null ? null : /^(-?[\d.]+)@([\d.]+)$/.exec(at);
  if (!m) return {};
  const d = Number(m[1]);
  const time = Number(m[2]);
  const kind: Response = type === 'yellow' || type === 'vsc' || type === 'red' ? type : 'sc';
  return Number.isFinite(d) && Number.isFinite(time)
    ? { incident: { at: d, time, type: kind } }
    : {};
}
