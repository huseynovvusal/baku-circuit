import { angDiff, clamp, sign } from '@/core/math';
import { PX_PER_M } from '@/core/units';
import type { Track } from '@/world/track';
import { Director } from './camera/Director';
import { GForce, Sway } from './camera/GForce';
import { SQUASH } from './projection';

const DEAD_ZONE = 0.24;
const MAX_TURN = 1.25;
const MAX_OFF = 1.4;
/**
 * A car pointing (stopped) or going (moving) further than this from the road ahead, radians, is turned round:
 * the view looks where the car points or goes. Normal driving stays under about 1.45 (82 degrees at the
 * castle hairpins plus the car's slip), and a car parked in its garage, nose to the lane, is at 1.57.
 */
const AGAINST_ROAD = 2;
const LEAD_SECONDS = 0.24;
/** The lead stops growing here, metres, so a fast car does not slide off the bottom of the screen. */
const LEAD_MAX = 6.5;
/**
 * More lead at racing speed, metres at the base view: it grows from LEAD_FAST_FROM to LEAD_FAST_FULL m/s and
 * puts a car at full speed lower on the screen (about 0.88 of the height), so more of the road ahead shows.
 */
const LEAD_FAST = 5;
const LEAD_FAST_FROM = 30;
const LEAD_FAST_FULL = 80;
/**
 * Most the look point may sit from the car, metres at the base view, lead and G-feel together: the full lead
 * (11.5 m) puts the car at about 88 % of the screen height, and the car must stay on screen with a margin.
 */
const OFFSET_MAX = 12.5;
/** The camera also aims at the road this many seconds ahead, so it looks into a corner, not past it. */
const AIM_SECONDS = 0.9;
const AIM_MIN = 10;
const AIM_MAX = 45;
/** How far the view shifts toward that point, metres at the widest view, at a right-angle bend. */
const AIM_REACH = 5;
/** How fast the look point follows its target, per second: the view trails a change of direction a little. */
const LOOK_RATE = 2.2;
/** Shake (0..1) a car gets on a kerb at speed: about one game pixel of jig. */
const KERB_RUMBLE = 0.42;
const KERB_FULL_SPEED = 40;
/** Wall hits: the shake never goes past this level (about 4.5 game pixels), and the view gets a kick. */
const JOLT_SHAKE_MAX = 0.8;
const JOLT_PER_IMPACT = 0.6;

/** What the camera follows: a car, or the blended pose a car is drawn at. */
export interface CameraSubject {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly heading: number;
  readonly speed: number;
  readonly forwardSpeed: number;
  readonly lapDistance: number;
}

/**
 * Chase camera. It turns with the run of the road ahead, not with the steering wheel: small bends leave it
 * alone and a real corner swings it round. Maps world metres to game pixels.
 */
export class FollowCamera {
  /** what the camera looks at, world metres */
  x = 0;
  y = 0;
  /** world direction that points up the screen, radians */
  angle = -Math.PI / 2;
  /** 0..1, decays; set by impacts */
  shake = 0;
  /** 0..1, set every frame from how much of the car is on a kerb; does not decay */
  rumble = 0;
  readonly director = new Director();
  /** the followed car's acceleration, from its velocity frame to frame */
  readonly g = new GForce();
  /** weight shift of the view: the car is thrown forward under braking, outward in a bend */
  readonly sway = new Sway();
  /** the followed point (the car), world metres; the look point is this plus the lead */
  private baseX = 0;
  private baseY = 0;
  /** lead from the car to the look point, metres at the widest view */
  private lookX = 0;
  private lookY = 0;
  /** metres of ground from the look point up to the top of the screen at the base view; set by update() */
  private aheadOfAnchor = 44;
  // world metres -> pixels: sx = a*x + c*y + e, sy = b*x + d*y + f
  private a = 1;
  private b = 0;
  private c = 0;
  private d = 1;
  private e = 0;
  private f = 0;
  /** rotation applied to world angles to get screen angles */
  phi = 0;
  /** fractions of a pixel left over after rounding, for smooth scrolling */
  subX = 0;
  subY = 0;

  /**
   * Same behaviour and constants as the Dustline Rally chase camera, in metres: the view turns towards the
   * mean direction of the road over the next screen or so, ignores bends under 0.24 rad, turns at 1.25 rad/s
   * at most, never looks more than 1.4 rad away from the direction of travel, and leads the car by 0.24 s.
   * On top of that the director picks the zoom from the road ahead, and the lead bends toward where the road
   * goes. The lead is divided by the zoom, so the car stays at the same place on screen while the view zooms.
   * Unlike the original, a stopped or crawling car is still followed (it used to freeze the view at whatever
   * angle it had, e.g. side-on after a spin), and a car turned against the road is followed from behind.
   */
  follow(car: CameraSubject, track: Track, dt: number, snap = false): void {
    const v = car.speed;
    const moving = v > 4 && car.forwardSpeed > 0;
    const travel = moving ? Math.atan2(car.vy, car.vx) : car.heading;
    // a formula car covers a screen in under a second, so the stretch looked at grows with speed
    const span = Math.max(70, v);
    let sx = 0;
    let sy = 0;
    for (let s = 3; s <= span; s += 5) {
      const h = track.headingAt(car.lapDistance + s);
      sx += Math.cos(h);
      sy += Math.sin(h);
    }
    // the road ahead, also for a stopped or crawling car: a view left sideways (after a spin) comes back
    let target = Math.atan2(sy, sx);
    // a car turned round (a spin, the wrong way) is followed from behind, not held side-on to the road
    if (Math.abs(angDiff(target, travel)) > AGAINST_ROAD) target = travel;
    const rate = 1.15 + clamp(v / 40, 0, 0.6);
    if (snap) this.angle = target;
    else {
      let err = angDiff(target, this.angle);
      err = sign(err) * Math.max(0, Math.abs(err) - DEAD_ZONE);
      this.angle += clamp(err * Math.min(1, dt * rate), -MAX_TURN * dt, MAX_TURN * dt);
      if (moving) {
        const off = angDiff(this.angle, travel);
        if (Math.abs(off) > MAX_OFF)
          this.angle =
            travel + sign(off) * (MAX_OFF + (Math.abs(off) - MAX_OFF) * Math.max(0, 1 - dt * 5));
      }
    }
    // what the player sees ahead of the car: anchor to the top of the screen plus the lead below the anchor
    this.director.update(
      track,
      car,
      dt,
      snap,
      this.aheadOfAnchor + Math.hypot(this.lookX, this.lookY),
    );
    const k = snap ? 1 : Math.min(1, dt * LOOK_RATE);
    const fast = clamp((v - LEAD_FAST_FROM) / (LEAD_FAST_FULL - LEAD_FAST_FROM), 0, 1) * LEAD_FAST;
    const lead = v > 1e-6 ? (Math.min(v * LEAD_SECONDS, LEAD_MAX) + fast) / v : LEAD_SECONDS;
    let tx = car.vx * lead;
    let ty = car.vy * lead;
    if (moving) {
      // bend the lead toward the road ahead: in a corner the view slides to the inside and shows the exit
      const [ax, ay] = track.pointAt(car.lapDistance + clamp(v * AIM_SECONDS, AIM_MIN, AIM_MAX));
      const dx = ax - car.x;
      const dy = ay - car.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        tx += (dx / dist - car.vx / v) * AIM_REACH;
        ty += (dy / dist - car.vy / v) * AIM_REACH;
      }
    }
    this.lookX += (tx - this.lookX) * k;
    this.lookY += (ty - this.lookY) * k;
    if (snap) {
      this.g.reset();
      this.sway.reset();
    }
    this.g.observe(car, dt);
    this.sway.update(this.g.ax, this.g.ay, dt);
    this.baseX = car.x;
    this.baseY = car.y;
    this.place();
    this.shake = Math.max(0, this.shake - dt * 3.2);
  }

  /**
   * The look point: the lead is measured at the widest view and scaled down as the view closes in, so the car
   * stays where it is on screen while the zoom changes.
   */
  private place(): void {
    let ox = this.lookX + this.sway.x;
    let oy = this.lookY + this.sway.y;
    // lead and G-feel together never push the car past OFFSET_MAX from the anchor (off the screen's bottom)
    const off = Math.hypot(ox, oy);
    if (off > OFFSET_MAX) {
      ox *= OFFSET_MAX / off;
      oy *= OFFSET_MAX / off;
    }
    this.x = this.baseX + ox / this.zoom;
    this.y = this.baseY + oy / this.zoom;
  }

  /**
   * A wall hit: a short shake and a jolt of the view. (nx, ny) is the wall normal (onto the track), `impact`
   * the closing speed, m/s. The car jumps along the normal on screen, a little more for a harder hit.
   */
  hit(nx: number, ny: number, impact: number): void {
    this.shake = Math.max(this.shake, Math.min(JOLT_SHAKE_MAX, impact / 14));
    this.sway.kick(-nx, -ny, impact * JOLT_PER_IMPACT);
  }

  /** Kerb rumble from how much of the car rides a kerb (0..1) and its speed, m/s. */
  setKerb(amount: number, speed: number): void {
    this.rumble = KERB_RUMBLE * clamp(amount, 0, 1) * clamp(speed / KERB_FULL_SPEED, 0, 1);
  }

  /** Shake level for this frame, 0..1: the bigger of an impact and kerb rumble. */
  get shakeLevel(): number {
    return Math.max(this.shake, this.rumble);
  }

  /** Free placement, for photo views. */
  lookAt(x: number, y: number, angle: number): void {
    this.x = this.baseX = x;
    this.y = this.baseY = y;
    this.angle = angle;
    this.lookX = this.lookY = 0;
    this.director.reset();
    this.sway.reset();
    this.g.reset();
  }

  /** Magnification of the canvas, 1 = widest view; picked by the director, a crisp level at rest. */
  get zoom(): number {
    return this.director.zoom;
  }

  /**
   * Recompute the matrix for a screen of the given size. (anchorX, anchorY) is where the looked-at point lands.
   * Everything is drawn on whole pixels; the leftover fraction is kept in subX/subY so the canvas can slide.
   * `reach` is the smallest zoom the canvas covers (GameView.reach), 1 when it holds the base view.
   */
  update(anchorX: number, anchorY: number, jitterX = 0, jitterY = 0, reach = 1): void {
    // the canvas may hold more than the base view (reach < 1): the anchor's height there is in smaller units
    this.aheadOfAnchor = (anchorY * reach) / (PX_PER_M * SQUASH);
    this.place();
    this.phi = -Math.PI / 2 - this.angle;
    const cs = Math.cos(this.phi);
    const sn = Math.sin(this.phi);
    this.a = cs * PX_PER_M;
    this.c = -sn * PX_PER_M;
    this.b = sn * SQUASH * PX_PER_M;
    this.d = cs * SQUASH * PX_PER_M;
    const e = anchorX + jitterX - (this.a * this.x + this.c * this.y);
    const f = anchorY + jitterY - (this.b * this.x + this.d * this.y);
    this.e = Math.round(e);
    this.f = Math.round(f);
    this.subX = e - this.e;
    this.subY = f - this.f;
  }

  screenX(wx: number, wy: number): number {
    return this.a * wx + this.c * wy + this.e;
  }

  screenY(wx: number, wy: number): number {
    return this.b * wx + this.d * wy + this.f;
  }

  /** Screen position back to world metres (ground level). */
  toWorld(sx: number, sy: number): [number, number] {
    const det = this.a * this.d - this.b * this.c;
    const px = sx - this.e;
    const py = sy - this.f;
    return [(this.d * px - this.c * py) / det, (-this.b * px + this.a * py) / det];
  }

  /**
   * Canvas transform for drawing things laid out flat on the ground on a grid of `unitsPerMetre`
   * (the ground tiles use the coarse grid).
   */
  applyGroundTransform(ctx: CanvasRenderingContext2D, unitsPerMetre: number): void {
    ctx.setTransform(
      this.a / unitsPerMetre,
      this.b / unitsPerMetre,
      this.c / unitsPerMetre,
      this.d / unitsPerMetre,
      this.e,
      this.f,
    );
  }
}
