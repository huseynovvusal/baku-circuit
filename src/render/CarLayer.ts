import { angDiff } from '@/core/math';
import { FLAP_AT, FRONT_LEFT_AT, FRONT_RIGHT_AT, REAR_AXLE_AT } from '@/models/car/rig';
import type { Car } from '@/sim/Car';
import { SIM_DT } from '@/sim/Simulation';
import { VoxelModel } from '@/voxel/VoxelModel';
import { CarAnim, steerAngle } from './car/CarAnim';
import { drawCarLights } from './car/CarLights';
import { placePart, type CarRig } from './car/CarRig';
import type { FollowCamera } from './FollowCamera';
import { LiveStack, type StackPart, type StackPose } from './LiveStack';
import { SQUASH } from './projection';
import type { SceneItem, SceneLayer, ScreenBox } from './Scene';

/** Where a car is drawn: a blend of two simulation steps. Metres and radians. */
export interface CarPose {
  x: number;
  y: number;
  heading: number;
  roll: number;
  pitch: number;
  lapDistance: number;
}

/** A car that moved further than this between two steps was put somewhere: do not slide it there. */
const TELEPORT_M = 6;
/** A lap distance that changed by more than this between two steps wrapped round the finish line. */
const LAP_WRAP_M = 100;

export function poseOf(car: Readonly<CarPose>, out: CarPose): CarPose {
  out.x = car.x;
  out.y = car.y;
  out.heading = car.heading;
  out.roll = car.roll;
  out.pitch = car.pitch;
  out.lapDistance = car.lapDistance;
  return out;
}

export function emptyPose(): CarPose {
  return { x: 0, y: 0, heading: 0, roll: 0, pitch: 0, lapDistance: 0 };
}

/**
 * The pose `alpha` (0..1) of the way from `prev` to `cur`. Pure. A jump (a reset, a teleport) is not
 * blended: the car is shown where it now is.
 */
export function blendPose(
  prev: Readonly<CarPose>,
  cur: Readonly<CarPose>,
  alpha: number,
  out: CarPose,
): CarPose {
  const dx = cur.x - prev.x;
  const dy = cur.y - prev.y;
  if (alpha >= 1 || dx * dx + dy * dy > TELEPORT_M * TELEPORT_M) return poseOf(cur, out);
  const t = Math.max(0, alpha);
  out.x = prev.x + dx * t;
  out.y = prev.y + dy * t;
  out.heading = prev.heading + angDiff(cur.heading, prev.heading) * t;
  out.roll = prev.roll + (cur.roll - prev.roll) * t;
  out.pitch = prev.pitch + (cur.pitch - prev.pitch) * t;
  const dd = cur.lapDistance - prev.lapDistance;
  out.lapDistance = Math.abs(dd) > LAP_WRAP_M ? cur.lapDistance : prev.lapDistance + dd * t;
  return out;
}

/** Body lean as drawn, from the simulation's: squat under power is small in the numbers, so it is made a little bigger. */
const DIVE_GAIN = 1.1;
const SQUAT_GAIN = 2.2;
const ROLL_GAIN = 1.15;

/**
 * Only this many cars, the ones nearest the middle of the screen, are drawn with their wheels and flap as
 * separate pieces (five models stacked together instead of one). The rest are drawn whole: still wheels, or
 * smeared ones when they are fast.
 */
const DETAILED_CARS = 2;

/** What a car is drawn with: one still model, or a rig whose wheels, flap and lights move. */
export type CarLook = VoxelModel | CarRig;

function partOf(model: VoxelModel, sprung: boolean): StackPart {
  return { model, du: 0, dv: 0, z0: 0, yaw: 0, sprung };
}

/** One car on screen: its simulation state plus the model to draw it with. */
class CarSprite implements SceneItem {
  depth = 0;
  /** set by the layer's collect: only cars on screen get a ghost */
  visible = false;
  /** set by the scene: something drawn later may hide part of this car */
  covered: boolean | undefined = false;
  readonly box: ScreenBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  /** the car as it was before the latest simulation step */
  private readonly prev: CarPose;
  /** what is drawn this frame */
  readonly shown: CarPose;
  /** the still model: the whole car, also used for the shadow */
  private readonly model: VoxelModel;
  private readonly rig: CarRig | null;
  readonly anim = new CarAnim();
  /** set by the layer's collect: this car is drawn with its moving pieces */
  detailed = false;
  /** screen distance from the middle, set by collect to pick the detailed cars */
  focus = 0;
  /** the model drawn this frame (the body when the pieces are drawn with it) */
  private drawn: VoxelModel;
  private readonly parts: StackPart[] = [];
  private readonly stackPose: StackPose = { roll: 0, pitch: 0, outline: true };

  constructor(
    readonly car: Car,
    look: CarLook,
    private readonly stack: LiveStack,
  ) {
    this.prev = poseOf(car, emptyPose());
    this.shown = poseOf(car, emptyPose());
    this.drawn = look instanceof VoxelModel ? look : look.whole;
    if (look instanceof VoxelModel) {
      this.model = look;
      this.rig = null;
    } else {
      this.model = look.whole;
      this.rig = look;
      const w = look.wheels;
      this.parts.push(
        partOf(w.rear[0] ?? look.body, false),
        partOf(w.frontLeft[0] ?? look.body, false),
        partOf(w.frontRight[0] ?? look.body, false),
        partOf(look.flap[0], true),
      );
    }
  }

  capture(): void {
    poseOf(this.car, this.prev);
    // the moving parts follow the car step by step, as it was before the step about to run
    if (this.rig) this.anim.step(this.car, SIM_DT);
  }

  blend(alpha: number): void {
    blendPose(this.prev, this.car, alpha, this.shown);
  }

  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    const sx = this.sx(cam);
    const sy = this.sy(cam);
    const angle = this.shown.heading + cam.phi;
    const pose = this.pose(true);
    this.stack.draw(ctx, this.drawn, sx, sy, angle, pose);
    if (this.rig) drawCarLights(ctx, this.anim, sx, sy, angle, pose.roll ?? 0, pose.pitch ?? 0);
  }

  drawShadow(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    this.stack.drawShadow(
      ctx,
      this.model,
      this.sx(cam),
      this.sy(cam),
      this.shown.heading + cam.phi,
      0,
    );
  }

  /** A faint copy on top of everything, so a car behind a building or a tree can still be followed. */
  drawGhost(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    ctx.globalAlpha = 0.3;
    // no outline here: the outline is four dark copies, which would dim the car underneath
    this.stack.draw(
      ctx,
      this.drawn,
      this.sx(cam),
      this.sy(cam),
      this.shown.heading + cam.phi,
      this.pose(false),
    );
    ctx.globalAlpha = 1;
  }

  /** Screen area the car covers at (sx, sy) facing `angle` on screen, with a pixel or two to spare. */
  fitBox(sx: number, sy: number, angle: number): void {
    const { sw, sh, n } = this.model;
    const c = Math.abs(Math.cos(angle));
    const s = Math.abs(Math.sin(angle));
    // lean and steered wheels reach a few pixels past the still model
    const ex = (c * sw + s * sh) / 2 + 4;
    const ey = ((s * sw + c * sh) / 2) * SQUASH + 4;
    const b = this.box;
    b.x0 = sx - ex;
    b.x1 = sx + ex;
    b.y0 = sy - ey - n;
    b.y1 = sy + ey;
  }

  sx(cam: FollowCamera): number {
    return cam.screenX(this.shown.x, this.shown.y);
  }

  sy(cam: FollowCamera): number {
    return cam.screenY(this.shown.x, this.shown.y);
  }

  private pose(outline: boolean): StackPose {
    const p = this.stackPose;
    const pitch = this.shown.pitch;
    p.roll = this.shown.roll * ROLL_GAIN;
    p.pitch = pitch * (pitch < 0 ? SQUAT_GAIN : DIVE_GAIN);
    p.outline = outline;
    const rig = this.rig;
    p.parts = undefined;
    p.partsKey = undefined;
    this.drawn = this.model;
    if (rig) {
      const a = this.anim;
      const steer = steerAngle(this.car.steer);
      const smeared = a.frontBlur && a.rearBlur;
      // the sidewall band of the set on the car (the livery's own until a set is fitted)
      const tyres = this.car.tyres;
      const look = tyres.sets > 0 ? rig.withTyres(tyres.compound) : rig;
      // pieces only where they show: a detailed car that steers or rolls slowly enough to see its wheels
      if (!this.detailed || (smeared && steer === 0)) {
        this.drawn = smeared ? look.fast[a.flapOpen ? 1 : 0] : look.whole;
        return p;
      }
      this.drawn = rig.body;
      const [rear, left, right, flap] = this.parts;
      const w = look.wheels;
      const rp = a.rearPattern();
      const fp = a.frontPattern();
      if (rear) placePart(rear, REAR_AXLE_AT, w.rear[rp] ?? rig.body, 0);
      if (left) placePart(left, FRONT_LEFT_AT, w.frontLeft[fp] ?? rig.body, steer);
      if (right) placePart(right, FRONT_RIGHT_AT, w.frontRight[fp] ?? rig.body, steer);
      if (flap) placePart(flap, FLAP_AT, rig.flap[a.flapOpen ? 1 : 0], 0);
      p.parts = this.parts;
      p.partsKey = a.key(steer);
    }
    return p;
  }
}

/**
 * Draws the cars of a race into the scene. The simulation moves in fixed steps that do not line up with
 * screen frames, so every car is drawn between its last two steps (see `capture` and `blend`).
 */
export class CarLayer implements SceneLayer {
  private readonly sprites: CarSprite[] = [];
  private readonly onScreen: CarSprite[] = [];

  /** @param maxRadius half the diagonal of the largest car model, in pixels */
  constructor(
    private readonly maxRadius: number,
    private readonly maxSlices: number,
  ) {}

  /**
   * Add a car. With a rig (buildCarRig) its wheels steer and turn, the rear wing flap opens and the brake
   * lights and discs glow; with a plain model it is drawn still.
   */
  add(car: Car, look: CarLook): void {
    // a stack per car: it keeps the car's last picture and reuses it while the car does not turn
    this.sprites.push(new CarSprite(car, look, new LiveStack(this.maxRadius, this.maxSlices)));
  }

  /** Call right before every simulation step: remembers where each car was. */
  capture(): void {
    for (const s of this.sprites) s.capture();
  }

  /** Call once per frame after the steps: `alpha` 0 shows the previous step, 1 the latest. */
  blend(alpha: number): void {
    for (const s of this.sprites) s.blend(alpha);
  }

  /** Where a car is drawn this frame, or its simulation state if it is not in this layer. */
  shownPose(car: Car): Readonly<CarPose> {
    return this.sprites.find((s) => s.car === car)?.shown ?? car;
  }

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    const near = this.onScreen;
    near.length = 0;
    for (const s of this.sprites) {
      const sx = s.sx(cam);
      const sy = s.sy(cam);
      s.visible = !(sx < -120 || sx > width + 120 || sy < -120 || sy > height + 120);
      s.detailed = false;
      if (!s.visible) continue;
      s.focus = Math.abs(sx - width / 2) + Math.abs(sy - height / 2);
      near.push(s);
      s.depth = sy;
      s.covered = false;
      s.fitBox(sx, sy, s.shown.heading + cam.phi);
      out.push(s);
    }
    near.sort((a, b) => a.focus - b.focus);
    for (let i = 0; i < near.length && i < DETAILED_CARS; i++) {
      const s = near[i];
      if (s) s.detailed = true;
    }
  }

  drawGhosts(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    // only where something was drawn over the car: elsewhere the ghost would land on the car itself
    for (const s of this.sprites) if (s.visible && s.covered === true) s.drawGhost(ctx, cam);
  }
}
