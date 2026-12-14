import { AutoDriver } from '@/ai/AutoDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { FixedLoop } from '@/core/FixedLoop';
import { mulberry32 } from '@/core/rng';
import { PX_PER_M } from '@/core/units';
import type { Driver } from '@/drivers/Driver';
import { KeyboardDriver } from '@/drivers/KeyboardDriver';
import { CarEffects } from '@/fx/CarEffects';
import { ShakeJitter } from '@/fx/ShakeJitter';
import {
  buildFormulaCar,
  CAR_HEIGHT_VOX,
  CAR_LENGTH_VOX,
  CAR_WIDTH_VOX,
  LIVERIES,
} from '@/models/formulaCar';
import { CarLayer } from '@/render/CarLayer';
import { FollowCamera } from '@/render/FollowCamera';
import { GameView } from '@/render/GameView';
import { GroundRenderer } from '@/render/GroundRenderer';
import { Scene } from '@/render/Scene';
import type { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, SIM_HZ, Simulation } from '@/sim/Simulation';
import type { CarInput, SimEvent } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { VoxelModel } from '@/voxel/VoxelModel';
import { bakuTrack, bakuWorld } from '@/world/baku';
import { GroundPlan } from '@/world/GroundPlan';
import { TrackWalls, type WallSegment } from '@/world/TrackWalls';

/** A scripted moment: where the car starts, how fast, and what the driver does from then on. */
interface Situation {
  /** lap distance, metres; all defaults sit on the long straight */
  readonly d: number;
  /** metres right of the centre line */
  readonly offset: number;
  /** degrees the car is turned to the right of the road */
  readonly angle: number;
  /** km/h */
  readonly speed: number;
  /** live mode starts over after this many seconds */
  readonly loop: number;
  input(t: number, car: Car): CarInput;
}

const drive = (steer: number, throttle: number, brake: number): CarInput => ({
  steer,
  throttle,
  brake,
});

const SITUATIONS: Readonly<Record<string, Situation>> = {
  /** Into the right-hand barrier at an angle. `angle` and `v` in the URL set how hard. */
  crash: { d: 1000, offset: 0, angle: 20, speed: 200, loop: 6, input: () => drive(0, 0.3, 0) },
  /** Leaning on the barrier at speed. */
  scrape: { d: 1000, offset: 3.5, angle: 3, speed: 250, loop: 5, input: () => drive(0.12, 0.7, 0) },
  /** Braking hard with the wheel turned, then power: the tail comes round. */
  spin: {
    d: 1000,
    offset: -2,
    angle: 0,
    speed: 190,
    loop: 6,
    input: (t) => (t < 0.2 ? drive(0, 1, 0) : t < 1.1 ? drive(1, 0, 1) : drive(1, 1, 0)),
  },
  /** Standing start. */
  launch: { d: 1000, offset: 0, angle: 0, speed: 0, loop: 5, input: () => drive(0, 1, 0) },
  /** Standing on the brakes from top speed. */
  lockup: {
    d: 1000,
    offset: 0,
    angle: 0,
    speed: 300,
    loop: 5,
    input: (t) => (t < 0.4 ? drive(0, 1, 0) : drive(0, 0, 1)),
  },
  /** Braking late into a turn: the inside front locks. */
  lockturn: {
    d: 1000,
    offset: 2,
    angle: 0,
    speed: 170,
    loop: 5,
    input: (t) => (t < 0.3 ? drive(0, 1, 0) : t < 1.6 ? drive(-0.45, 0, 1) : drive(0, 0.5, 0)),
  },
  /** Flat out over the bumps of the straight, then a hard stop. */
  sparks: {
    d: 900,
    offset: 0,
    angle: 0,
    speed: 325,
    loop: 6,
    input: (t) => (t < 3 ? drive(0, 1, 0) : drive(0, 0, 1)),
  },
  /** Running wide onto the marbles next to the barrier. */
  dust: { d: 1000, offset: 4.6, angle: 0, speed: 220, loop: 5, input: () => drive(0, 0.6, 0) },
};

/** Plays a situation's script; the clock is the simulation's own. */
class ScriptDriver implements Driver {
  constructor(
    private readonly situation: Situation,
    private readonly clock: () => number,
  ) {}

  control(car: Car): CarInput {
    return this.situation.input(this.clock(), car);
  }
}

interface Stamp {
  x: number;
  y: number;
  size: number;
  colour: string;
}

/** Plain grey barriers along both sides of the track, enough to see what a car hits. */
class PreviewBarriers {
  private static readonly HEIGHT = Math.round(0.9 * PX_PER_M);
  /** metres, away from the track */
  private static readonly THICKNESS = 0.4;

  constructor(private readonly segments: readonly WallSegment[]) {}

  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera, W: number, H: number): void {
    const lift = PreviewBarriers.HEIGHT;
    const t = PreviewBarriers.THICKNESS;
    ctx.lineWidth = 1;
    for (const s of this.segments) {
      const ax = cam.screenX(s.ax, s.ay);
      const ay = cam.screenY(s.ax, s.ay);
      if (ax < -40 || ax > W + 40 || ay < -40 || ay - lift > H + 40) continue;
      const bx = cam.screenX(s.bx, s.by);
      const by = cam.screenY(s.bx, s.by);
      const cx = cam.screenX(s.bx - s.nx * t, s.by - s.ny * t);
      const cy = cam.screenY(s.bx - s.nx * t, s.by - s.ny * t);
      const dx = cam.screenX(s.ax - s.nx * t, s.ay - s.ny * t);
      const dy = cam.screenY(s.ax - s.nx * t, s.ay - s.ny * t);
      // a block: its footprint swept up to its height, then the lit top
      ctx.fillStyle = ctx.strokeStyle = '#8d919b';
      for (let k = 0; k < lift; k++) PreviewBarriers.quad(ctx, ax, ay, bx, by, cx, cy, dx, dy, k);
      ctx.fillStyle = ctx.strokeStyle = '#d9dce2';
      PreviewBarriers.quad(ctx, ax, ay, bx, by, cx, cy, dx, dy, lift);
    }
  }

  private static quad(
    ctx: CanvasRenderingContext2D,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    dx: number,
    dy: number,
    lift: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(Math.round(ax), Math.round(ay) - lift);
    ctx.lineTo(Math.round(bx), Math.round(by) - lift);
    ctx.lineTo(Math.round(cx), Math.round(cy) - lift);
    ctx.lineTo(Math.round(dx), Math.round(dy) - lift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

/**
 * A stage for the effects: one car on the Baku straight, driven by a script.
 *   ?scene=fx&fx=<crash|scrape|spin|launch|lockup|lockturn|sparks|dust|lap|drive>
 *   &t=<seconds>   simulate exactly that long with fixed steps, draw one frame and stop (repeatable screenshots)
 *   &fps=<n>       how often the effects are updated while doing so, default 60 (try 30 and 120: same picture)
 *   &d= &offset= &angle= &v=   override the start: lap distance (m), metres right of centre, degrees, km/h
 *   &h=<game pixels of screen height>  &seed=<n>  &debug=1
 * `lap` lets the autopilot drive from d, `drive` hands the car to the keyboard.
 */
export function runFxPreview(canvas: HTMLCanvasElement, onFrame: () => void): void {
  new FxPreview(canvas).start(onFrame);
}

class FxPreview {
  private readonly q = new URLSearchParams(location.search);
  private readonly name = this.q.get('fx') ?? 'crash';
  private readonly situation: Situation;
  private readonly sim: Simulation;
  private readonly car: Car;
  private readonly driver: Driver;
  private readonly fx: CarEffects;
  private readonly cam = new FollowCamera();
  private readonly view: GameView;
  private readonly ground = new GroundRenderer(new GroundPlan(bakuWorld, bakuTrack));
  private readonly scene = new Scene();
  private readonly barriers: PreviewBarriers;
  private readonly jitter: ShakeJitter;
  private readonly loop = new FixedLoop(SIM_DT);
  private readonly inputs: CarInput[] = [];
  private readonly events: SimEvent[] = [];
  /** marks made before the ground tiles under them exist are kept here and put down later */
  private readonly pending: Stamp[] = [];
  private recording = false;
  /** simulation time at which the running situation started */
  private startedAt = 0;
  private lastImpact = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement) {
    const base = SITUATIONS[this.name] ?? {
      d: 1000,
      offset: 0,
      angle: 0,
      speed: this.name === 'lap' ? 150 : 0,
      loop: Infinity,
      input: () => drive(0, 0, 0),
    };
    this.situation = {
      ...base,
      d: this.num('d') ?? base.d,
      offset: this.num('offset') ?? base.offset,
      angle: this.num('angle') ?? base.angle,
      speed: this.num('v') ?? base.speed,
    };
    const seed = this.num('seed') ?? 1;
    const walls = new TrackWalls(bakuTrack);
    this.sim = new Simulation(bakuTrack, new WallCollider(walls.segments));
    this.barriers = new PreviewBarriers(walls.segments);
    this.car = this.sim.addCar(FORMULA_SPEC, this.situation.d, this.situation.offset);
    this.driver =
      this.name === 'lap'
        ? new AutoDriver(bakuTrack, new SpeedProfile(bakuTrack, FORMULA_SPEC))
        : this.name === 'drive'
          ? new KeyboardDriver(window)
          : new ScriptDriver(this.situation, () => this.sim.time - this.startedAt);
    this.view = new GameView(canvas, this.num('h'));
    this.fx = new CarEffects({
      seed,
      track: bakuTrack,
      stamp: (x, y, size, colour) => {
        if (this.recording) this.pending.push({ x, y, size, colour });
        else this.ground.stamp(x, y, size, colour);
      },
    });
    this.jitter = new ShakeJitter(mulberry32(seed + 1));
    const livery = LIVERIES[(this.num('livery') ?? 1) % LIVERIES.length] ?? LIVERIES[0];
    const cars = new CarLayer(
      Math.ceil(Math.hypot(CAR_LENGTH_VOX, CAR_WIDTH_VOX) / 2) + 2,
      CAR_HEIGHT_VOX + 4,
    );
    if (livery) {
      cars.add(this.car, VoxelModel.fromVox(buildFormulaCar(livery)));
      this.fx.setLivery(this.car.id, livery.body, livery.accent);
    }
    this.scene.add(cars);
    this.placeCar();
  }

  start(onFrame: () => void): void {
    this.cam.follow(this.car, bakuTrack, 0, true);
    const t = this.num('t');
    if (t !== null) {
      this.fastForward(t, this.num('fps') ?? 60);
      onFrame();
      return;
    }
    const frame = (now: number): void => {
      const elapsed = this.last === 0 ? 0 : Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.advance(this.loop.advance(elapsed), elapsed);
      if (this.sim.time - this.startedAt > this.situation.loop) this.placeCar();
      this.render(6);
      onFrame();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** Simulate `seconds` in fixed steps with the effects updated `fps` times a second, then draw once. */
  private fastForward(seconds: number, fps: number): void {
    this.recording = true;
    const steps = Math.round(seconds * SIM_HZ);
    const frames = Math.max(1, Math.round(seconds * fps));
    let done = 0;
    for (let f = 1; f <= frames; f++) {
      const due = Math.round((f * steps) / frames) - done;
      done += due;
      this.advance(due, seconds / frames);
    }
    this.recording = false;
    // build the tiles in view first, then put the recorded marks on them
    this.render(10000);
    for (const s of this.pending) this.ground.stamp(s.x, s.y, s.size, s.colour);
    this.pending.length = 0;
    this.render(10000);
  }

  private advance(steps: number, dt: number): void {
    this.events.length = 0;
    for (let s = 0; s < steps; s++) {
      this.inputs[0] = this.driver.control(this.car);
      for (const e of this.sim.step(this.inputs)) this.events.push(e);
    }
    for (const e of this.events) this.lastImpact = e.impact;
    this.cam.follow(this.car, bakuTrack, dt);
    this.fx.update(this.sim.cars, this.inputs, this.events, dt);
    this.cam.shake = Math.min(1, this.cam.shake + this.fx.takeShake(this.car.id));
  }

  private render(tileBudget: number): void {
    const v = this.view;
    v.resize(innerWidth, innerHeight, window.devicePixelRatio || 1);
    this.jitter.roll(this.cam.shake);
    this.cam.update(v.anchorX, v.anchorY, this.jitter.x, this.jitter.y);
    v.slide(this.cam.subX, this.cam.subY);
    v.ctx.fillStyle = '#cbc2ad';
    v.ctx.fillRect(0, 0, v.width, v.height);
    this.ground.draw(v.ctx, this.cam, v.width, v.height, tileBudget);
    this.barriers.draw(v.ctx, this.cam, v.width, v.height);
    this.fx.draw(v.ctx, this.cam, 'ground');
    this.scene.draw(v.ctx, v.shadows.ctx, this.cam, v.width, v.height);
    this.fx.draw(v.ctx, this.cam, 'air');
    if (this.q.get('debug') === '1') this.drawDebug();
  }

  /** Put the car at the start of the situation, already at speed. */
  private placeCar(): void {
    const s = this.situation;
    const [x, y] = bakuTrack.pointBeside(s.d, s.offset);
    const heading = bakuTrack.headingAt(s.d) + (s.angle * Math.PI) / 180;
    const speed = s.speed / 3.6;
    this.car.place(x, y, heading);
    this.car.vx = Math.cos(heading) * speed;
    this.car.vy = Math.sin(heading) * speed;
    this.car.forwardSpeed = speed;
    this.startedAt = this.sim.time;
    this.fx.teleported(this.car.id);
  }

  private drawDebug(): void {
    const ctx = this.view.ctx;
    const p = this.fx.particles;
    const lines = [
      `${this.name} t=${(this.sim.time - this.startedAt).toFixed(2)} v=${(this.car.speed * 3.6).toFixed(0)} km/h`,
      `particles ${String(p.count)}/${String(p.capacity)} recycled ${String(p.recycled)}`,
      `marks ${String(this.fx.skidMarks.stamped)} last impact ${this.lastImpact.toFixed(1)} m/s`,
    ];
    ctx.font = '8px monospace';
    ctx.textBaseline = 'top';
    lines.forEach((line, i) => {
      ctx.fillStyle = '#000';
      ctx.fillText(line, 5, 5 + i * 9);
      ctx.fillStyle = '#fff';
      ctx.fillText(line, 4, 4 + i * 9);
    });
  }

  private num(key: string): number | null {
    const raw = this.q.get(key);
    const v = raw === null || raw.trim() === '' ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  }
}
