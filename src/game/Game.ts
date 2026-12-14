import { RaceDriver, type DriverStyle } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { FixedLoop } from '@/core/FixedLoop';
import { KerbMap } from '@/audio/surfaces';
import { mulberry32 } from '@/core/rng';
import { ShakeJitter } from '@/fx/ShakeJitter';
import { crispLevels } from '@/render/camera/Director';
import type { Driver } from '@/drivers/Driver';
import { KeyboardDriver } from '@/drivers/KeyboardDriver';
import {
  CAR_HEIGHT_VOX,
  CAR_LENGTH_VOX,
  CAR_WIDTH_VOX,
  LIVERIES,
  type Livery,
} from '@/models/formulaCar';
import { buildCarRig } from '@/render/car/CarRig';
import { CarLayer } from '@/render/CarLayer';
import { FollowCamera, type CameraSubject } from '@/render/FollowCamera';
import { GameView } from '@/render/GameView';
import { GroundRenderer } from '@/render/GroundRenderer';
import { Scene, type SceneLayer } from '@/render/Scene';
import { LapTimer } from '@/race/LapTimer';
import { RaceControl, type RaceEvent } from '@/race/RaceControl';
import { FULL_RACE_LAPS } from '@/race/raceDistance';
import { RaceOrder } from '@/race/RaceOrder';
import { slotCentre, startGrid, type GridSlot } from '@/race/StartGrid';
import { StartLights } from '@/race/StartLights';
import type { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput, SimEvent } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { Hud } from '@/ui/Hud';
import { GroundPlan } from '@/world/GroundPlan';
import type { Track } from '@/world/track';
import { TrackWalls } from '@/world/TrackWalls';
import type { WorldFile } from '@/world/types';

export interface GameOptions {
  /** the autopilot drives instead of the keyboard */
  readonly demo: boolean;
  /** lap distance the player starts from, metres */
  readonly startAt: number;
  /** how many computer-driven cars share the track */
  readonly opponents: number;
  /** simulate exactly this many seconds, draw one frame and stop: repeatable screenshots */
  readonly freezeAt: number | null;
  /** fixed camera for pictures: looks at (x, y) metres with `angle` radians pointing up the screen */
  readonly photo: { readonly x: number; readonly y: number; readonly angle: number } | null;
  /** height of the game screen in game pixels; null picks the reference camera distance */
  readonly viewHeight: number | null;
  /** seed of the start lights hold; null: no start sequence, cars go at once */
  readonly startSeed: number | null;
  /** race distance in laps; the full Grand Prix when left out */
  readonly laps?: number;
}

/**
 * What every car gets while the start lights hold the grid: no pedals at all (the car is standing, and the
 * brake pedal at a standstill selects reverse in CarPhysics).
 */
const HELD: Readonly<CarInput> = { steer: 0, throttle: 0, brake: 0 };

/** Where the player lines up among the opponents, counted from the front (0 = pole). */
const PLAYER_GRID_PLACE = 4;

/** A car in the race with the colours it wears. */
export interface Entry {
  readonly car: Car;
  readonly livery: Livery;
}

/** Opponents differ a little in pace and in the line they like, by a fixed pattern. */
function styleOf(i: number): DriverStyle {
  return { pace: 0.9 + ((i * 7) % 10) * 0.009, line: ((i * 5) % 7) * 0.5 - 1.5 };
}

/** Something drawn over the finished scene and fed by what happened in the simulation. */
export interface GameEffects {
  update(
    cars: readonly Car[],
    inputs: readonly CarInput[],
    events: readonly SimEvent[],
    dt: number,
  ): void;
  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera): void;
}

/**
 * The composition root: builds the simulation, the drivers and the renderers and runs the frame loop.
 * It owns no game rules itself. Simulation steps are fixed and input-driven; everything here that touches
 * the clock, the keyboard or the canvas stays outside the simulation.
 */
export class Game {
  readonly sim: Simulation;
  readonly scene = new Scene();
  readonly ground: GroundRenderer;
  readonly cam = new FollowCamera();
  readonly walls: TrackWalls;
  readonly view: GameView;
  private readonly cars: CarLayer;
  private readonly drivers: Driver[] = [];
  private readonly inputs: CarInput[] = [];
  private readonly events: SimEvent[] = [];
  private readonly loop = new FixedLoop(SIM_DT);
  private readonly hud: Hud;
  /** the start sequence; read `startLights.stateAt(sim.tick)` / `eventsIn(from, to)` for sound */
  readonly startLights: StartLights | null;
  /** the race rules (phases, laps, flag, penalties, results), stepped with the simulation */
  readonly race: RaceControl;
  /** what race control announced during the latest advance(), for the graphics and the sound */
  readonly raceEvents: RaceEvent[] = [];
  /** camera shake as whole game pixels; 7 px either way at full shake */
  private readonly jitter = new ShakeJitter(mulberry32(7), 7);
  /** where the kerbs are, for the camera's kerb rumble */
  private readonly kerbs: KerbMap;
  /** every car in the race, the player first */
  readonly entries: Entry[] = [];
  private readonly player: Car;
  private readonly timer: LapTimer;
  private readonly order: RaceOrder;
  /** the player as drawn this frame (between two simulation steps), for the camera */
  private readonly playerView = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    heading: 0,
    speed: 0,
    forwardSpeed: 0,
    lapDistance: 0,
  } satisfies CameraSubject;
  /** draw time per frame, milliseconds, smoothed; shown on the page for measurements */
  private drawMs = 0;
  private frames = 0;
  private effects: GameEffects | null = null;
  private last = 0;

  constructor(
    canvas: HTMLCanvasElement,
    overlay: HTMLElement,
    world: WorldFile,
    private readonly track: Track,
    private readonly options: GameOptions,
  ) {
    this.walls = new TrackWalls(track);
    this.kerbs = KerbMap.forTrack(track);
    this.sim = new Simulation(track, new WallCollider(this.walls.segments));
    this.view = new GameView(canvas, options.viewHeight);
    this.ground = new GroundRenderer(new GroundPlan(world, track));
    this.cars = new CarLayer(
      Math.ceil(Math.hypot(CAR_LENGTH_VOX, CAR_WIDTH_VOX) / 2) + 2,
      CAR_HEIGHT_VOX + 4,
    );
    const grid = startGrid(options.opponents + 1);
    const place = Math.min(PLAYER_GRID_PLACE, options.opponents);
    const mine = grid[place] ?? { back: 0, offset: 0 };
    const profile = new SpeedProfile(track, FORMULA_SPEC);
    // every car stands in its painted grid box; startAt moves the whole grid along the lap (0 = the real grid)
    const boxAt = (slot: GridSlot): number =>
      options.startAt + slotCentre(slot, FORMULA_SPEC.length);
    this.player = this.addCar(0, boxAt(mine), mine.offset);
    this.drivers.push(
      options.demo
        ? new RaceDriver(track, profile, this.sim.cars, { pace: 1, line: 0 }, SIM_DT)
        : new KeyboardDriver(window),
    );
    grid.forEach((slot, i) => {
      if (i === place) return;
      // liveries 1, 2, ... in grid order, skipping the player's place: every car wears its own paint
      this.addCar(i < place ? i + 1 : i, boxAt(slot), slot.offset);
      this.drivers.push(new RaceDriver(track, profile, this.sim.cars, styleOf(i), SIM_DT));
    });
    this.order = new RaceOrder(track.length);
    this.order.update(this.sim.cars);
    this.scene.add(this.cars);
    // three equal sectors until the official timing lines are placed
    this.timer = new LapTimer(track.length, [track.length / 3, (2 * track.length) / 3]);
    this.startLights =
      options.startSeed === null ? null : new StartLights(options.startSeed, SIM_DT);
    // the line moves with the grid (startAt), so a race from anywhere is still whole laps
    this.race = new RaceControl(
      {
        laps: options.laps ?? FULL_RACE_LAPS,
        trackLength: track.length,
        lineAt: options.startAt,
        dt: SIM_DT,
        lights: this.startLights,
      },
      this.sim.cars,
      this.sim.tick,
    );
    this.hud = new Hud(
      overlay,
      options.demo ? 'demo' : 'ox düymələri və ya WASD · boşluq: əyləc',
      track,
      this.entries,
      this.player.id,
      this.startLights,
      this.race,
    );
  }

  /** Add scenery (buildings, props) to the sorted scene. */
  addLayer(layer: SceneLayer): this {
    this.scene.add(layer);
    return this;
  }

  setEffects(effects: GameEffects): this {
    this.effects = effects;
    return this;
  }

  start(onFrame: () => void): void {
    // the director must know the screen's levels before the first step (frozen pictures run many at once)
    this.view.resize(innerWidth, innerHeight, window.devicePixelRatio || 1);
    this.cam.director.setLevels(crispLevels(this.view.k, this.view.farZoom));
    this.cam.follow(this.player, this.track, 0, true);
    if (this.options.freezeAt !== null) {
      const frames = Math.round(this.options.freezeAt * 60);
      for (let i = 0; i < frames; i++) this.advance(2, 1 / 60, 1);
      this.render();
      onFrame();
      addEventListener('resize', () => {
        this.render();
      });
      return;
    }
    const frame = (now: number): void => {
      const elapsed = this.last === 0 ? 0 : Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.advance(this.loop.advance(elapsed), elapsed, this.loop.alpha);
      const t0 = performance.now();
      this.render();
      this.measure(performance.now() - t0);
      onFrame();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private addCar(livery: number, lapDistance: number, offset: number): Car {
    const car = this.sim.addCar(FORMULA_SPEC, lapDistance, offset);
    const colours = LIVERIES[livery % LIVERIES.length] ?? LIVERIES[0];
    if (colours) {
      this.cars.add(car, buildCarRig(colours));
      this.entries.push({ car, livery: colours });
    }
    return car;
  }

  /**
   * Run simulation steps, then let the camera and the effects catch up by `dt` seconds. `alpha` (0..1) is
   * how far the display clock is past the latest step: cars are drawn that far between their last two steps.
   */
  private advance(steps: number, dt: number, alpha: number): void {
    this.events.length = 0;
    this.raceEvents.length = 0;
    for (let s = 0; s < steps; s++) {
      this.cars.capture();
      // before lights out the computer cars stand still; the player can jump the start (and is penalised)
      const held = this.race.holding(this.sim.tick);
      this.sim.cars.forEach((car, i) => {
        const input = this.drivers[i]?.control(car);
        if (!input) return;
        const free = car === this.player && !this.options.demo;
        this.inputs[i] = !held ? input : free ? { ...input, brake: 0 } : HELD;
      });
      for (const e of this.sim.step(this.inputs)) this.events.push(e);
      for (const e of this.race.step(this.sim.cars, this.sim.tick)) this.raceEvents.push(e);
      this.timer.update(this.player.lapDistance, this.sim.time);
      this.order.update(this.sim.cars);
    }
    this.hud.observe(this.sim.cars, this.sim.time, this.events, this.raceEvents);
    for (const e of this.events) if (e.carId === this.player.id) this.cam.hit(e.nx, e.ny, e.impact);
    this.cars.blend(alpha);
    const photo = this.options.photo;
    if (photo) this.cam.lookAt(photo.x, photo.y, photo.angle);
    else this.cam.follow(this.viewOfPlayer(), this.track, dt);
    const p = this.player;
    this.cam.setKerb(photo ? 0 : this.kerbs.amount(p.lapDistance, p.trackOffset), p.speed);
    this.effects?.update(this.sim.cars, this.inputs, this.events, dt);
  }

  private viewOfPlayer(): CameraSubject {
    const car = this.player;
    const shown = this.cars.shownPose(car);
    const v = this.playerView;
    v.x = shown.x;
    v.y = shown.y;
    v.heading = shown.heading;
    v.lapDistance = shown.lapDistance;
    v.vx = car.vx;
    v.vy = car.vy;
    v.speed = car.speed;
    v.forwardSpeed = car.forwardSpeed;
    return v;
  }

  /** Keeps a smoothed draw time and puts it on the page every half second (`data-draw-ms`). */
  private measure(ms: number): void {
    this.drawMs += (ms - this.drawMs) * 0.05;
    if (++this.frames % 30 === 0) document.documentElement.dataset.drawMs = this.drawMs.toFixed(2);
  }

  private render(): void {
    const v = this.view;
    const dpr = window.devicePixelRatio || 1;
    const director = this.cam.director;
    v.resize(innerWidth, innerHeight, dpr, director.reach);
    // the director zooms only between crisp levels (a game pixel stays whole device pixels); a view pulled
    // back needs a bigger canvas, so the view is sized for the smallest zoom of the current move
    director.setLevels(crispLevels(v.k, v.farZoom));
    v.resize(innerWidth, innerHeight, dpr, director.reach);
    this.jitter.roll(this.cam.shakeLevel);
    this.cam.update(v.anchorX, v.anchorY, this.jitter.x, this.jitter.y, v.reach);
    v.present(this.cam.subX, this.cam.subY, this.cam.zoom);
    v.ctx.fillStyle = '#cbc2ad';
    v.ctx.fillRect(0, 0, v.width, v.height);
    this.ground.draw(
      v.ctx,
      this.cam,
      v.width,
      v.height,
      this.options.freezeAt === null ? 6 : 10000,
    );
    this.scene.draw(v.ctx, v.shadows.ctx, this.cam, v.width, v.height);
    this.cars.drawGhosts(v.ctx, this.cam);
    this.effects?.draw(v.ctx, this.cam);
    this.hud.update(this.player, this.timer.times, this.sim.time, this.sim.tick);
  }
}
