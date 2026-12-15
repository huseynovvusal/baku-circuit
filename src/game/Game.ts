import { FormationDriver } from '@/ai/FormationDriver';
import { RaceDriver, type DriverStyle } from '@/ai/RaceDriver';
import { rollingSpeed, SpeedProfile } from '@/ai/SpeedProfile';
import { WideDriver } from '@/ai/WideDriver';
import { FixedLoop } from '@/core/FixedLoop';
import { KerbMap } from '@/audio/surfaces';
import { mulberry32 } from '@/core/rng';
import { ShakeJitter } from '@/fx/ShakeJitter';
import { crispLevels } from '@/render/camera/Director';
import type { Driver } from '@/drivers/Driver';
import { GamepadDriver, KeysAndPad } from '@/drivers/GamepadDriver';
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
import { FORMATION_SPEED, RaceControl, type RaceEvent } from '@/race/RaceControl';
import { FULL_RACE_LAPS } from '@/race/raceDistance';
import { RaceOrder } from '@/race/RaceOrder';
import { raceGridOrder } from '@/race/Session';
import { slotCentre, startGrid, type GridSlot } from '@/race/StartGrid';
import { StartLights } from '@/race/StartLights';
import { TrackLimits } from '@/race/TrackLimits';
import { CompoundRule, compoundRuleApplies } from '@/race/TyreRule';
import { tyreSettings } from '@/race/TyreSetup';
import { startingCompound, Strategy } from '@/ai/Strategy';
import { fitTyres, TYRES_OFF, type Compound } from '@/sim/Tyres';
import type { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { aidsFor } from '@/sim/DriverAids';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput, SimEvent } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { Hud } from '@/ui/Hud';
import { GroundPlan } from '@/world/GroundPlan';
import { overtakeLines } from '@/world/overtakeLines';
import type { Track } from '@/world/track';
import { TrackWalls } from '@/world/TrackWalls';
import type { WorldFile } from '@/world/types';
import type { InputTap } from '@/race/replay/ReplayTap';
import type { RewindState } from '@/race/replay/Rewind';
import type { GameRules } from './GameRules';
import { PitStops } from './PitStops';
import { PitCrewLayer } from '@/render/PitCrewLayer';
import { PitButtons } from '@/drivers/PitButtons';
import type { PitEvent } from '@/race/PitControl';
import { fixedStops } from '@/race/PitTypes';
import { PitLane } from '@/world/PitLane';
import type { ForcedIncident } from '@/race/Neutralisation';
import { buildSafetyCar } from '@/models/safetyCar';
import { VoxelModel } from '@/voxel/VoxelModel';
import { RaceNeutral } from './RaceNeutral';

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
  /** a formation lap before the start lights (needs `startSeed`) */
  readonly formation?: boolean;
  /** the formation lap runs this many times faster than real time (live game only); 1 = real time */
  readonly fastForward?: number;
  /** test driver for track limits: the autopilot runs wide at every marked corner (with `demo`) */
  readonly wide?: boolean;
  /** race grid: seats (car id = livery index) pole first; left out: the standard grid, player 5th */
  readonly grid?: readonly number[];
  /** session rules stepped with the simulation (practice, qualifying) */
  readonly rules?: GameRules;
  /** replays: records the drivers' inputs, or plays recorded ones back (see race/replay) */
  readonly inputs?: InputTap;
  /** points for first, second, ... (a sprint's table); left out: the Grand Prix table */
  readonly points?: readonly number[];
  /** every car (the demo player too) boxes at the end of these laps, instead of the tyre strategy (`?box=`) */
  readonly boxLaps?: readonly number[];
  /** the player's starting compound; left out: the strategy's choice for the grid place (soft in sessions) */
  readonly startTyre?: Compound;
  /** tyre wear multiplier (1 = the real rate per lap, any race length); 0 = no wear; left out: 1 */
  readonly tyreWear?: number;
  /** two dry compounds or +30 s at the flag, in a race with pit stops; left out: on (`?tyrerule=0` off) */
  readonly compoundRule?: boolean;
  /** tyre wear and temperature; false: grip 1 all race and no tyre stops, the old behaviour (`?tyres=0`) */
  readonly tyres?: boolean;
  /** an incident set up in advance (`?incident=<lap metres>@<seconds>&type=yellow|vsc|sc|red`) */
  readonly incident?: ForcedIncident | null;
}

/**
 * What every car gets while the start lights hold the grid: no pedals at all (the car is standing, and the
 * brake pedal at a standstill selects reverse in CarPhysics).
 */
const HELD: Readonly<CarInput> = { steer: 0, throttle: 0, brake: 0 };

/** Where the player lines up among the opponents, counted from the front (0 = pole). */
const PLAYER_GRID_PLACE = 4;
/** Without a grid start the cars start rolling at this share of the speed profile. */
const ROLLING_SHARE = 0.9;
/** On the formation lap the auto-park takes the player's car this far before its box, metres. */
const PARK_ASSIST = 60;
/** Most simulation steps per frame while the formation lap is fast-forwarded. */
const FAST_STEPS = 120;
/** The key that skips the formation lap: it runs to the grid at full speed, the player's car driven for it. */
export const FORMATION_SKIP_KEY = 'KeyF';
/** Simulation steps per frame while a skipped formation lap runs (20 s of race time a frame). */
const SKIP_FORMATION_STEPS = 2400;
/**
 * How many times faster the race runs while the player's car stands in the red-flag queue (the field still
 * on its way to the pit lane can take minutes; the player could only watch a car that does not move).
 */
const RED_WAIT_SPEED = 8;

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
  /** the pit lane as drivable geometry (null on a track without one) */
  readonly pitLane: PitLane | null;
  /** pit stops: the lane rules, the computer cars' pit wall, the player's buttons and auto-park */
  readonly pits: PitStops | null = null;
  /** flags and neutralisation on the game's side: the safety car, the drivers' rules, the red flag */
  readonly neutral: RaceNeutral | null = null;
  /** the cars the computer drivers look at: the simulation's, plus the safety car while it is out */
  private readonly aware: Car[] = [];
  /** what the pit lane announced during the latest advance(), for the graphics and the sound */
  readonly pitEvents: PitEvent[] = [];
  readonly view: GameView;
  private readonly cars: CarLayer;
  private readonly drivers: Driver[] = [];
  private readonly inputs: CarInput[] = [];
  private readonly events: SimEvent[] = [];
  private readonly loop = new FixedLoop(SIM_DT);
  private readonly hud: Hud;
  /** formation-lap drivers, one per car in `sim.cars` order; null without a formation lap */
  private readonly formation: FormationDriver[] | null;
  /** the race rules (phases, laps, flag, penalties, results), stepped with the simulation */
  readonly race: RaceControl;
  /** the computer cars' tyre strategy (when to stop, which set), for the pit stops */
  readonly strategy: Strategy;
  private readonly compoundRule: CompoundRule;
  /** what race control announced during the latest advance(), for the graphics and the sound */
  readonly raceEvents: RaceEvent[] = [];
  /** camera shake as whole game pixels; 7 px either way at full shake */
  private readonly jitter = new ShakeJitter(mulberry32(7), 7);
  /** where the kerbs are, for the camera's kerb rumble */
  private readonly kerbs: KerbMap;
  /** every car in the race, the player first */
  readonly entries: Entry[] = [];
  private readonly player: Car;
  /** lap and sector times of every car, in sim.cars order, timed from the race's line (the HUD's lap box) */
  private readonly timers: LapTimer[] = [];
  /** the player's P and L buttons; null in demo mode and in replays (the recorded inputs carry them) */
  private readonly pitButtons: PitButtons | null;
  private readonly collider: WallCollider;
  /** the chase camera jumps to the followed car at the next frame (after a replay's rewind) */
  private snapNext = false;
  private readonly order: RaceOrder;
  private readonly lineAt: number;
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
  /** the formation lap is being skipped (FORMATION_SKIP_KEY): full speed, the player's car on the formation driver */
  private formationSkip = false;
  /** the UI's pause: no simulation steps, the last frame stays on screen */
  paused = false;
  /** simulation seconds per real second (a replay's 0.5x to 4x); 1 = real time */
  timeScale = 1;
  /** id of the car the camera follows (a replay's choice); null: the player */
  follow: number | null = null;
  /** a free camera (replays): looks at (x, y) metres, `angle` up the screen; null: the chase camera */
  freeCam: { readonly x: number; readonly y: number; readonly angle: number } | null = null;
  /** what the drivers asked this step, before the start hold and the pit lane rules */
  private readonly rawInputs: (CarInput | undefined)[] = [];
  /** the UI's camera preference: which of the director's crisp zoom levels it may use */
  zoomFilter: (levels: number[]) => number[] = (levels) => levels;

  constructor(
    canvas: HTMLCanvasElement,
    overlay: HTMLElement,
    world: WorldFile,
    private readonly track: Track,
    private readonly options: GameOptions,
  ) {
    this.pitLane = track.pitLane.length >= 3 ? new PitLane(track) : null;
    this.walls = new TrackWalls(track, this.pitLane);
    this.kerbs = KerbMap.forTrack(track);
    this.collider = new WallCollider(this.walls.segments);
    this.sim = new Simulation(track, this.collider);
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
    const limits = TrackLimits.forTrack(track);
    this.lineAt = options.startAt;
    /** grid place of each car, in sim.cars order */
    const places: number[] = [place];
    // every car stands in its painted grid box; startAt moves the whole grid along the lap (0 = the real grid)
    const boxAt = (slot: GridSlot): number =>
      options.startAt + slotCentre(slot, FORMULA_SPEC.length);
    if (options.grid) {
      // the grid from qualifying: seat s keeps livery s, driver s and car id s, in the box it qualified for
      const order = raceGridOrder(options.grid, grid.length);
      places.length = 0;
      let player: Car | null = null;
      for (let seat = 0; seat < grid.length; seat++) {
        const p = order.indexOf(seat);
        const slot = grid[p] ?? mine;
        const car = this.addCar(seat, boxAt(slot), slot.offset);
        places.push(p);
        if (seat === 0) {
          player = car;
          this.drivers.push(this.playerDriver(profile, limits));
        } else {
          // the style of the seat's place on the standard grid: a driver races the same way from anywhere
          const style = styleOf(seat <= place ? seat - 1 : seat);
          this.drivers.push(new RaceDriver(track, profile, this.aware, style, SIM_DT));
        }
      }
      if (!player) throw new Error('The grid has no player');
      this.player = player;
    } else {
      this.player = this.addCar(0, boxAt(mine), mine.offset);
      this.drivers.push(this.playerDriver(profile, limits));
      grid.forEach((slot, i) => {
        if (i === place) return;
        // liveries 1, 2, ... in grid order, skipping the player's place: every car wears its own paint
        this.addCar(i < place ? i + 1 : i, boxAt(slot), slot.offset);
        this.drivers.push(new RaceDriver(track, profile, this.aware, styleOf(i), SIM_DT));
        places.push(i);
      });
    }
    const startLights =
      options.startSeed === null ? null : new StartLights(options.startSeed, SIM_DT);
    // without a start sequence the race is on at once: the cars start rolling, not from a standstill
    if (!startLights)
      for (const car of this.sim.cars)
        rollAt(car, ROLLING_SHARE * rollingSpeed(profile, car.lapDistance));
    this.order = new RaceOrder(track.length);
    this.aware.push(...this.sim.cars);
    this.order.update(this.sim.cars);
    this.scene.add(this.cars);
    // three equal sectors until the official timing lines are placed
    for (let i = 0; i < this.sim.cars.length; i++)
      this.timers.push(new LapTimer(track.length, [track.length / 3, (2 * track.length) / 3]));
    this.pitButtons =
      options.demo || options.inputs?.replaying === true || this.pitLane === null || options.rules
        ? null
        : new PitButtons(window);
    // the line moves with the grid (startAt), so a race from anywhere is still whole laps
    this.race = new RaceControl(
      {
        laps: options.laps ?? FULL_RACE_LAPS,
        trackLength: track.length,
        lineAt: options.startAt,
        dt: SIM_DT,
        lights: startLights,
        formation: options.formation === true && startLights !== null,
        limits,
        ...(options.points ? { points: options.points } : {}),
        // flags, VSC, safety car and red flag: races only (sessions have their own rules)
        neutral: options.rules
          ? null
          : {
              track,
              lane: this.pitLane,
              pace: (d) => profile.at(d),
              pitPosition: (id) => this.pits?.control.positionOf(id) ?? null,
              forced: options.incident ?? null,
            },
      },
      this.sim.cars,
      this.sim.tick,
    );
    this.formation = this.race.forming ? this.formationDrivers(profile, grid, places) : null;
    if (this.formation && !options.demo)
      addEventListener('keydown', (e) => {
        if (e.code === FORMATION_SKIP_KEY && !this.paused) this.skipFormation();
      });
    // tyres: wear at the real rate per lap, every car on its starting set (fresh softs in a session)
    const laps = options.laps ?? FULL_RACE_LAPS;
    const tyresOn = options.tyres !== false;
    this.sim.tyres = tyresOn ? tyreSettings(options.tyreWear ?? 1) : TYRES_OFF;
    // 2026 aids: Straight Mode and the battery for everyone; Overtake Mode only in the race
    this.sim.aids = aidsFor(track, overtakeLines(track), !options.rules);
    if (tyresOn)
      this.sim.cars.forEach((car, i) => {
        const own = car === this.player ? options.startTyre : undefined;
        const set = options.rules ? 'soft' : startingCompound(places[i] ?? i, this.sim.cars.length);
        fitTyres(car.tyres, own ?? set);
      });
    // a dry race with pit stops: two compounds or a penalty
    const rule =
      tyresOn &&
      options.compoundRule !== false &&
      !options.rules &&
      this.pitLane !== null &&
      compoundRuleApplies(laps, options.points);
    this.strategy = new Strategy(
      { laps, lapLength: track.length, wearScale: this.sim.tyres.wearScale, twoCompound: rule },
      (i) => this.sim.cars[i]?.tyres,
    );
    this.compoundRule = new CompoundRule(rule);
    // in a session the session rules drive the cars between garage and track themselves
    const racers = this.drivers.filter((d): d is RaceDriver => d instanceof RaceDriver);
    this.pits = this.pitLane && !options.rules ? this.pitStops(this.pitLane, profile) : null;
    if (this.race.flags) {
      const neutral = new RaceNeutral({
        race: this.race,
        track,
        cars: this.sim.cars,
        aware: this.aware,
        pits: this.pits,
        lane: this.pitLane,
        strategy: options.boxLaps ? null : this.strategy,
        dt: SIM_DT,
        aids: () => this.sim.aids,
        human: options.demo ? null : this.player.id,
        profile,
      });
      this.neutral = neutral;
      for (const d of racers) d.rules = neutral.rules;
      // the red flag: every driver (the player's too) is taken into the pit lane and its queue
      this.drivers.forEach((d, i) => (this.drivers[i] = neutral.wrap(d)));
      this.cars.add(neutral.safetyCar, VoxelModel.fromVox(buildSafetyCar()));
    }
    if (this.pitLane) {
      const pits = this.pits;
      this.scene.add(
        new PitCrewLayer(this.pitLane, this.sim.cars, (id) =>
          pits ? pits.control.holdLeft(id, this.sim.tick) : 0,
        ),
      );
    }
    this.hud = new Hud(
      overlay,
      options.demo
        ? 'demo'
        : 'ox düymələri və ya WASD · boşluq: əyləc · O: ötmə · P: pit · L: limiter',
      track,
      this.entries,
      this.player.id,
      options.startAt,
      this.race,
      tyresOn,
      options.points,
    );
    const pitControl = this.pits?.control;
    if (pitControl) this.hud.pitPhase = (id) => pitControl.phaseOf(id);
  }

  /**
   * Skip the rest of the formation lap: it runs at full speed to the grid and the player's car is parked by
   * the formation driver. The same lap as driven, so replays and the race that follows are unchanged.
   */
  skipFormation(): void {
    if (this.formation && this.race.forming) this.formationSkip = true;
  }

  /** The formation lap is being skipped (for the HUD). */
  get skippingFormation(): boolean {
    return this.formationSkip && this.race.forming;
  }

  /** The player's car stands in the red-flag queue and the wait runs faster (for the HUD). */
  get skippingRedFlag(): boolean {
    if (this.options.demo || this.options.inputs?.replaying === true) return false;
    return this.neutral?.waitingInLane(this.player) ?? false;
  }

  /** The red lights as scheduled now (null during a formation lap and without a start sequence), for sound. */
  get startLights(): StartLights | null {
    return this.race.lights;
  }

  /**
   * Pit stops in a race: the computer cars (and the demo car) get a pit wall around their driver that follows
   * the tyre strategy (or `boxLaps`).
   */
  private pitStops(lane: PitLane, profile: SpeedProfile): PitStops {
    const o = this.options;
    const race = this.race;
    const human = o.demo ? null : this.player.id;
    const strategy = o.boxLaps ? fixedStops(o.boxLaps) : this.strategy;
    const pits = new PitStops({
      lane,
      track: this.track,
      profile,
      cars: this.sim.cars,
      dt: SIM_DT,
      race: {
        standingOf: (id) => race.standingOf(id),
        addPenalty: (id, seconds, reason) => {
          race.addPenalty(id, seconds, reason);
        },
        servePenalty: (id, seconds) => race.servePenalty(id, seconds),
        retire: (id) => {
          race.retire(id);
        },
        lapsDone: (id) => race.standingOf(id)?.laps ?? 0,
        raceLaps: race.laps,
      },
      strategy,
      human,
      buttons: human === null ? null : this.pitButtons,
    });
    this.drivers.forEach((d, i) => {
      if (this.sim.cars[i]?.id !== human) this.drivers[i] = pits.wrap(d);
    });
    return pits;
  }

  /** The player's driver: the keyboard, or the autopilot in demo mode. */
  private playerDriver(profile: SpeedProfile, limits: TrackLimits): Driver {
    const o = this.options;
    if (!o.demo) return new KeysAndPad(new KeyboardDriver(window), new GamepadDriver());
    return o.wide
      ? new WideDriver(this.track, profile, limits.zones, FORMULA_SPEC)
      : new RaceDriver(this.track, profile, this.aware, { pace: 1, line: 0 }, SIM_DT);
  }

  /** One formation driver per car: it follows the car one grid place ahead and parks in its own box. */
  private formationDrivers(
    profile: SpeedProfile,
    grid: readonly GridSlot[],
    places: readonly number[],
  ): FormationDriver[] {
    const byPlace = new Map<number, Car>();
    this.sim.cars.forEach((car, i) => byPlace.set(places[i] ?? i, car));
    const remaining = (car: Car): number | null => this.race.formationRemaining(car.id);
    return this.sim.cars.map((car, i) => {
      const p = places[i] ?? i;
      return new FormationDriver(
        this.track,
        profile,
        byPlace.get(p - 1) ?? null,
        { offset: grid[p]?.offset ?? 0, remaining },
        FORMATION_SPEED,
        car.spec,
        this.sim.cars,
      );
    });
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
    this.cam.director.setLevels(this.zoomFilter(crispLevels(this.view.k, this.view.farZoom)));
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
    const ff = Math.max(1, this.options.fastForward ?? 1);
    const frame = (now: number): void => {
      const elapsed = this.last === 0 ? 0 : Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (this.paused) {
        // nothing moves; the frame is drawn again for the overlays and resizes
      } else if (this.formationSkip && this.race.forming)
        this.advance(SKIP_FORMATION_STEPS, elapsed, 1);
      else if (ff > 1 && this.race.forming && !this.race.holding(this.sim.tick))
        this.advance(Math.min(FAST_STEPS, Math.round((elapsed * ff) / SIM_DT)), elapsed, 1);
      else if (this.skippingRedFlag)
        this.advance(Math.round((elapsed * RED_WAIT_SPEED) / SIM_DT), elapsed, 1);
      else this.advance(this.loop.advance(elapsed * this.timeScale), elapsed, this.loop.alpha);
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
    this.pitEvents.length = 0;
    const rules = this.options.rules;
    const tap = this.options.inputs;
    // a session's time skip (or a replay's seek) runs extra steps in this frame
    steps += (rules?.extraSteps() ?? 0) + (tap?.extraSteps?.() ?? 0);
    for (let s = 0; s < steps; s++) {
      this.cars.capture();
      // before lights out the computer cars stand still; the player can jump the start (and is penalised)
      const held = this.race.holding(this.sim.tick);
      const forming = this.formation !== null && this.race.forming && !held;
      const raw = this.rawInputs;
      // a replay gives every car's input itself: the drivers are not asked
      if (!tap?.replaying)
        this.sim.cars.forEach((car, i) => {
          const drive = (): CarInput | undefined => this.drivers[i]?.control(car);
          raw[i] = forming
            ? this.formationInput(car, i)
            : rules
              ? rules.input(car, this.sim.tick, drive)
              : drive();
        });
      // replays: the recorder keeps (and quantises) what the drivers asked, the player puts it back
      // the player's pit buttons go into the recorded input, so a replay boxes where the race did
      const b = this.pitButtons;
      const mine = raw[this.playerIndex];
      if (b && mine && !forming && !held)
        raw[this.playerIndex] = {
          ...mine,
          pit: b.pit,
          limiter: b.limiter || mine.limiter === true,
        };
      tap?.step(this.sim.tick, raw, this.sim.cars);
      this.sim.cars.forEach((car, i) => {
        const input = raw[i];
        if (!input) return;
        const free = car === this.player && !this.options.demo;
        // the pit lane's rules: the box hold, the limiter assist and the player's pit buttons
        const pitted = this.pits && !forming && !held ? this.pits.input(car, input) : input;
        // race control's flags on top: the delta, yellow sectors, the gap to the safety car
        this.inputs[i] = !held
          ? this.race.limit(car, pitted)
          : free
            ? { ...input, brake: 0 }
            : HELD;
      });
      // a lap that sees the VSC, the safety car or the red flag is no best (the state this step ran under)
      const neutralStep = this.race.neutralised;
      const simEvents = this.sim.step(this.inputs);
      for (const e of simEvents) this.events.push(e);
      const stepEvents = this.race.step(this.sim.cars, this.sim.tick, simEvents);
      this.neutral?.afterStep(stepEvents);
      for (const e of stepEvents) {
        this.raceEvents.push(e);
        if (e.type === 'trackLimits') this.timerOf(e.carId)?.deleteLap();
      }
      this.compoundRule.observe(stepEvents, this.sim.cars, this.race);
      tap?.observe?.(stepEvents, this.sim.tick);
      rules?.afterStep(this.sim.cars, this.sim.tick, stepEvents);
      this.pits?.afterStep(this.sim.cars, this.inputs, this.sim.tick, stepEvents);
      for (const e of this.pits?.drain() ?? []) {
        this.pitEvents.push(e);
        // the crew fits the new set during the stop
        const car = this.sim.cars[e.carId];
        if (e.type === 'pitStop' && e.compound && car) fitTyres(car.tyres, e.compound);
      }
      // the formation lap is not timed; laps are timed from the race's line
      if (!this.race.forming)
        this.sim.cars.forEach((car, i) => {
          const timer = this.timers[i];
          if (!timer) return;
          if (neutralStep) timer.neutralise();
          timer.update(this.track.wrap(car.lapDistance - this.lineAt), this.sim.time);
        });
      this.order.update(this.sim.cars);
    }
    this.hud.observe(this.sim.cars, this.sim.time, this.events, this.raceEvents);
    this.hud.observePits(this.pitEvents, this.sim.time);
    for (const e of this.events) if (e.carId === this.player.id) this.cam.hit(e.nx, e.ny, e.impact);
    this.cars.blend(alpha);
    const photo = this.freeCam ?? this.options.photo;
    if (photo) this.cam.lookAt(photo.x, photo.y, photo.angle);
    else {
      const snap = (rules?.takeSnap() ?? false) || this.snapNext;
      this.snapNext = false;
      this.cam.follow(this.viewOfPlayer(), this.track, dt, snap);
    }
    const p = this.followed;
    this.cam.setKerb(photo ? 0 : this.kerbs.amount(p.lapDistance, p.trackOffset), p.speed);
    this.effects?.update(this.sim.cars, this.inputs, this.events, dt);
  }

  /**
   * What a car does on the formation lap: the formation driver for the computer cars (and the demo), the
   * keyboard for the player until the auto-park takes over near the box; race control's cap on top.
   */
  private formationInput(car: Car, i: number): CarInput | undefined {
    const formation = this.formation?.[i];
    if (!formation) return undefined;
    const keyboard = car === this.player && !this.options.demo;
    const remaining = this.race.formationRemaining(car.id) ?? 0;
    const input =
      keyboard && !this.formationSkip && remaining > PARK_ASSIST
        ? this.drivers[i]?.control(car)
        : formation.control(car);
    return input ? this.race.limit(car, input) : undefined;
  }

  /** Index of the player in sim.cars. */
  private get playerIndex(): number {
    return this.sim.cars.indexOf(this.player);
  }

  private timerOf(carId: number): LapTimer | undefined {
    const i = this.sim.cars.findIndex((c) => c.id === carId);
    return this.timers[i];
  }

  /**
   * Everything a replay's rewind must put back (see race/replay/Rewind.ts): the race state the simulation
   * steps (the simulation, race control, pit wall, flags, drivers, the replay player) and the timing the
   * graphics keep; and what to leave alone: the track and other fixed geometry, the renderers, the page.
   */
  rewindState(): RewindState {
    const o = this.options;
    const roots: object[] = [
      this.sim,
      this.race,
      this.aware,
      this.strategy,
      this.compoundRule,
      this.order,
      this.timers,
      this.drivers,
      this.inputs,
      this.rawInputs,
      ...this.hud.rewindRoots(),
    ];
    for (const r of [this.pits, this.neutral, this.formation, o.inputs, o.rules])
      if (r) roots.push(r);
    const skip = new Set<object>([
      this.track,
      this.walls,
      this.walls.segments,
      this.collider,
      this.view,
      this.scene,
      this.ground,
      this.cam,
      this.cars,
      this.hud,
      this.kerbs,
      this.jitter,
      this.loop,
      this.options,
    ]);
    if (this.pitLane) skip.add(this.pitLane);
    if (this.effects) skip.add(this.effects);
    return { roots, skip };
  }

  /** After a rewind: the graphics drop what came later and the camera jumps to the followed car. */
  rewound(): void {
    this.hud.rewound(this.sim.tick, this.race.phase === 'classified');
    this.snapNext = true;
  }

  /** The car the camera follows: `follow` when it names one, the player otherwise. */
  get followed(): Car {
    const id = this.follow;
    return id === null ? this.player : (this.sim.cars.find((c) => c.id === id) ?? this.player);
  }

  private viewOfPlayer(): CameraSubject {
    const car = this.followed;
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
    director.setLevels(this.zoomFilter(crispLevels(v.k, v.farZoom)));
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
    // the pit graphics first: a box call said now is on the radio strip in this very frame
    const tick = this.sim.tick;
    const pit = this.pits?.statusOf(this.player, this.inputs[this.player.id], tick) ?? null;
    this.hud.showPit(pit, this.sim.time, tick);
    const shown = this.followed;
    const times = this.timerOf(shown.id)?.times;
    if (times) this.hud.update(shown, times, this.sim.time, tick);
  }
}

/** Set a car rolling straight ahead at `speed` m/s (a race that starts on the move). */
function rollAt(car: Car, speed: number): void {
  car.vx = Math.cos(car.heading) * speed;
  car.vy = Math.sin(car.heading) * speed;
  car.forwardSpeed = speed;
}
