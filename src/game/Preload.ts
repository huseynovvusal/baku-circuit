import type { PropId } from '@/models/PropCatalog';
import { rigOf } from '@/render/car/CarRig';
import { COMPOUNDS, type Compound } from '@/sim/Tyres';
import type { Track } from '@/world/track';
import { LoadingScreen } from '@/ui/LoadingScreen';
import type { Game } from './Game';
import { modelFor, type Scenery } from './Scenery';

/**
 * Ground tiles are kept this far round every point of the route, metres: half the diagonal of the widest
 * view (1282 x 722 game pixels at 16 per metre, 0.72 squash: 51 m) plus the camera's lead.
 */
const GROUND_REACH = 56;
/** Route points are this far apart, metres (one ground tile). */
const ROUTE_STEP = 8;
/** The route reaches this far ahead of a standing car, metres, and grows by `AHEAD_SECONDS` of speed. */
const AHEAD_MIN = 60;
const AHEAD_SECONDS = 2.2;
/** How far behind the start the loading route begins: the grid stands behind the player, metres. */
const BEHIND = 80;
/**
 * Length of lap prepared while loading, metres, unless the page asks for more (warm=<metres>). With BEHIND
 * it is about 500 tiles, which fit in the ground cache next to what the first frames want.
 */
const LOAD_METRES = 150;
/**
 * Above this speed (m/s) the camera may pull back to its far view (Director, FAR_IN is 60): the ground and
 * the buildings are then prepared for that wider view, half its diagonal plus FAR_MARGIN round the route.
 */
const FAR_PREPARE = 45;
/** Metres added to the far view's half diagonal: the camera's lead. */
const FAR_MARGIN = 6;
/** Square metres of one ground tile (ROUTE_STEP on a side). */
const TILE_AREA = ROUTE_STEP * ROUTE_STEP;
/** Buildings are painted this far round the route (plus their own size and height), metres. */
const BUILDING_REACH = 60;
/** Milliseconds per frame for painting buildings along the route while racing. */
const BUILDING_MS = 1;
/** Work per slice of the loading phase before the page gets a frame to show progress, milliseconds. */
const SLICE_MS = 40;
/** A tyre look model (some milliseconds each) is made in idle time only while more than this is left, ms. */
const IDLE_MIN_MS = 12;
/** Frames between two checks for tyre looks to make, while the last check found nothing. */
const LOOKS_EVERY = 30;

/** What loading took, for the page and the tools. */
export interface LoadReport {
  readonly ms: number;
  readonly props: number;
  readonly buildingsMs: number;
  readonly groundTiles: number;
  /** buildings painted during loading; painting one later, in view, is a stall (`lateBuildings`) */
  readonly buildings: number;
}

/**
 * Points along the lap (metres, x y pairs) from `from` to `to` lap metres, every ROUTE_STEP metres.
 */
export function lapRoute(track: Track, from: number, to: number, out: number[] = []): number[] {
  out.length = 0;
  for (let d = from; d <= to; d += ROUTE_STEP) {
    const [x, y] = track.pointAt(d);
    out.push(x, y);
  }
  return out;
}

/** How far ahead of the player the ground is painted at this speed, metres. */
export function aheadMetres(speed: number): number {
  return AHEAD_MIN + Math.max(0, speed) * AHEAD_SECONDS;
}

/**
 * Tyre looks made ahead of time (CarRig.withTyres builds three car models the first time a car shows a new
 * sidewall band, tens of milliseconds): the set on every car while loading, then in idle time the set each car
 * gets at its next stop, and every compound for the player, who picks one at the stop.
 */
class TyreLooks {
  /** the car to look at first next time: the one that still had work */
  private from = 0;

  constructor(private readonly game: Game) {}

  /** Make one model of a look a car needs (`next`: the set after the next stop too). False when none is left. */
  step(next: boolean): boolean {
    const entries = this.game.entries;
    const n = entries.length;
    for (let k = 0; k < n; k++) {
      const i = (this.from + k) % n;
      const entry = entries[i];
      const rig = entry ? rigOf(entry.livery) : undefined;
      if (!entry || !rig || entry.car.tyres.sets === 0) continue;
      for (const c of this.wanted(entry.car.id, entry.car.tyres.compound, i === 0, next))
        if (!rig.prepare(c)) {
          this.from = i;
          return true;
        }
    }
    return false;
  }

  private wanted(id: number, now: Compound, player: boolean, next: boolean): readonly Compound[] {
    if (!next) return [now];
    if (player) return [now, ...COMPOUNDS];
    // a plain read of the strategy's plan: the simulation does not notice
    return [now, this.game.strategy.nextCompound(id)];
  }
}

/** Run `work` in the page's idle time; where the browser has no idle callbacks, at the next frame. */
function whenIdle(work: (msLeft: () => number) => void): void {
  if (typeof requestIdleCallback === 'function')
    requestIdleCallback((deadline) => {
      work(() => deadline.timeRemaining());
    });
  else
    requestAnimationFrame(() => {
      // no clock to ask: room for one model
      let room = true;
      work(() => {
        const ms = room ? IDLE_MIN_MS + 1 : 0;
        room = false;
        return ms;
      });
    });
}

const nextSlice = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * Prepare the map before the race starts, behind a loading screen: bake every prop model the dressing uses,
 * paint the buildings and the ground along the first part of the lap. Then start the game and keep the
 * ground painted along the lap ahead of the player. Frozen screenshots (t=) start at once: their single
 * frame builds what it needs. `warmMetres` prepares a longer stretch of lap (recordings).
 */
export function startWhenLoaded(
  game: Game,
  scenery: Scenery,
  track: Track,
  options: { readonly frozen: boolean; readonly warmMetres: number | null },
  onFrame: () => void,
): void {
  if (options.frozen) {
    game.start(onFrame);
    return;
  }
  const player = game.entries[0]?.car;
  const screen = new LoadingScreen();
  void preload(game, scenery, track, options.warmMetres ?? LOAD_METRES, screen).then((report) => {
    document.documentElement.dataset.load = JSON.stringify(report);
    screen.close();
    const route: number[] = [];
    let frames = 0;
    let topSpeed = 0;
    let routeAt = NaN;
    /** metres of ground prepared round the route: wider for the far view */
    let reach = GROUND_REACH;
    const baseCapacity = game.ground.capacity;
    const looks = new TyreLooks(game);
    /** an idle callback is waiting; `looksBusy`: the last one still found work */
    let looksPending = false;
    let looksBusy = true;
    game.start(() => {
      if (!looksPending && (looksBusy || frames % LOOKS_EVERY === 0)) {
        looksPending = true;
        whenIdle((msLeft) => {
          looksPending = false;
          while (msLeft() > IDLE_MIN_MS) {
            looksBusy = looks.step(true);
            if (!looksBusy) break;
          }
        });
      }
      if (player) {
        const d = player.lapDistance;
        topSpeed = Math.max(topSpeed, player.speed);
        // the route moves on once the car has covered half a step
        if (!(Math.abs(d - routeAt) < ROUTE_STEP / 2)) {
          routeAt = d;
          lapRoute(track, d - ROUTE_STEP, d + aheadMetres(player.speed), route);
          const wide = player.speed > FAR_PREPARE && game.cam.director.farLevel < 1;
          reach = wide ? Math.max(GROUND_REACH, game.view.farRadius + FAR_MARGIN) : GROUND_REACH;
          game.ground.want(route, reach);
          // the wider view's route is more tiles than the base cache holds: grow it while needed
          const tiles = Math.ceil(
            (((aheadMetres(player.speed) + 2 * reach) * 2 * reach) / TILE_AREA) * 1.25,
          );
          game.ground.capacity = Math.max(baseCapacity, tiles);
        }
        scenery.buildings.paintAlong(route, BUILDING_REACH + reach - GROUND_REACH, BUILDING_MS);
      }
      if (++frames % 30 === 0)
        document.documentElement.dataset.mapStats = JSON.stringify({
          ...game.ground.stats,
          lateBuildings: scenery.buildings.lateBakes - report.buildings,
          propsWaiting: scenery.catalog.waiting,
          tiles: game.ground.cacheSize.tiles,
          lap: player ? Math.round(player.lapDistance) : 0,
          topKmh: Math.round(topSpeed * 3.6),
        });
      onFrame();
    });
  });
}

async function preload(
  game: Game,
  scenery: Scenery,
  track: Track,
  metres: number,
  screen: LoadingScreen,
): Promise<LoadReport> {
  const t0 = performance.now();
  const start = game.entries[0]?.car.lapDistance ?? 0;
  // 1. every prop model the dressing uses (the slow part: tens of voxel models)
  const catalog = scenery.catalog;
  const ids = new Set<PropId>(scenery.dressing.placements.map(modelFor));
  catalog.warm(ids, 0);
  const props = catalog.waiting;
  while (!catalog.warm([], SLICE_MS)) {
    screen.set(0.6 * (1 - catalog.waiting / Math.max(1, props)), 'modellər');
    await nextSlice();
  }
  // 2. building walls and roofs along the first part of the lap
  const tb = performance.now();
  const route = lapRoute(track, start - BEHIND, start + metres);
  while (!scenery.buildings.paintAlong(route, BUILDING_REACH, SLICE_MS)) {
    screen.set(0.65, 'binalar');
    await nextSlice();
  }
  const buildingsMs = performance.now() - tb;
  // 3. the tyre look of the set on every car (its sidewall band), drawn from the first frame
  const looks = new TyreLooks(game);
  for (let t = performance.now(); looks.step(false);)
    if (performance.now() - t > SLICE_MS) {
      screen.set(0.7, 'maşınlar');
      await nextSlice();
      t = performance.now();
    }
  // 4. ground tiles along the same stretch (workers help)
  const ground = game.ground;
  ground.want(route, GROUND_REACH);
  const total = Math.max(1, ground.routeMissing);
  // a longer warm-up (recordings) keeps all of it: that can take 100 MB of tiles or more
  if (metres > LOAD_METRES) ground.capacity = Math.max(ground.capacity, total + 400);
  for (;;) {
    const left = ground.pump(SLICE_MS);
    screen.set(0.75 + 0.25 * (1 - left / total), 'yol');
    if (left === 0) break;
    await nextSlice();
  }
  return {
    ms: Math.round(performance.now() - t0),
    props,
    buildingsMs: Math.round(buildingsMs),
    buildings: scenery.buildings.lateBakes,
    groundTiles: total,
  };
}
