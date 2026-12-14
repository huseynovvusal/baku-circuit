import type { Rgb } from '@/core/color';
import type { FollowCamera } from '@/render/FollowCamera';
import { ParticleKind } from './ParticleKind';
import { ParticlePainter, type ParticleLayer } from './ParticlePainter';

/** Stronger than the real 9.81 so pieces drop back quickly at this scale. */
const GRAVITY = 16;
const SMOKE_DRAG = 2.4;
const SMOKE_LIFT_DRAG = 1.1;
const SPARK_DRAG = 1.2;
const DUST_DRAG = 2.5;
const CHIP_AIR_DRAG = 0.4;
/** flames and hot air are slowed hard by the air they burst into */
const FLAME_DRAG = 7;
const SPARK_BOUNCE = 0.45;
const CHIP_BOUNCE = 0.38;
/** share of the ground speed a piece keeps through a bounce */
const BOUNCE_GRIP = 0.55;
/** a chip that comes off a bounce slower than this (m/s upward) stays down */
const REST_SPEED = 0.9;
const GROUND_FRICTION = 7;
/** update() splits a long frame into steps no longer than this, so 30 and 144 fps fall the same way */
const MAX_STEP = 1 / 90;

/**
 * A fixed pool of particles in flat arrays. Positions are world metres with a height z above the road,
 * speeds in m/s, sizes in metres. Nothing is allocated after construction: a dead particle's slot is
 * reused, and when the pool is full a new particle replaces the one closest to the end of its life.
 */
export class ParticleSystem {
  readonly capacity: number;
  /** number of live particles; they occupy indices 0..count-1 in no particular order */
  count = 0;
  /** particles added since construction */
  spawned = 0;
  /** how many times a live particle had to make room for a new one */
  recycled = 0;

  readonly kind: Uint8Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly z: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly vz: Float32Array;
  /** seconds left, and the life it started with */
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  /** smoke: radius; everything else: edge length */
  readonly size: Float32Array;
  /** radius gained per second (smoke) */
  readonly grow: Float32Array;
  readonly colour: Uint32Array;
  readonly bounces: Uint8Array;
  /** 1 once a chip lies still on the road */
  readonly resting: Uint8Array;
  /** a random byte per particle, for looks only (dither phase, tumbling) */
  readonly variant: Uint8Array;

  private painter: ParticlePainter | null = null;

  constructor(capacity = 1024) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('Pool needs a capacity');
    this.capacity = capacity;
    this.kind = new Uint8Array(capacity);
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    this.z = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);
    this.colour = new Uint32Array(capacity);
    this.bounces = new Uint8Array(capacity);
    this.resting = new Uint8Array(capacity);
    this.variant = new Uint8Array(capacity);
  }

  /** Add a particle and return its slot. `life` in seconds; a life of zero or less adds nothing (-1). */
  spawn(
    kind: ParticleKind,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    grow: number,
    colour: Rgb,
    variant = 0,
  ): number {
    if (!(life > 0)) return -1;
    this.spawned++;
    let i = this.count;
    if (i < this.capacity) this.count++;
    else {
      i = this.nearestToDeath();
      this.recycled++;
    }
    this.kind[i] = kind;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = Math.max(0, z);
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
    this.colour[i] = colour;
    this.bounces[i] = 0;
    this.resting[i] = 0;
    this.variant[i] = variant & 255;
    return i;
  }

  /** Advance every particle by dt seconds and drop the ones whose life ran out. */
  update(dt: number): void {
    if (!(dt > 0)) return;
    const steps = Math.ceil(dt / MAX_STEP - 1e-9);
    const h = dt / steps;
    for (let s = 0; s < steps; s++) this.step(h);
  }

  countOf(kind: ParticleKind): number {
    let n = 0;
    for (let i = 0; i < this.count; i++) if (this.kind[i] === kind) n++;
    return n;
  }

  clear(): void {
    this.count = 0;
  }

  /** Draw with hard pixels. `ground` is what lies on the road (goes under the cars), `air` is the rest. */
  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera, layer: ParticleLayer = 'all'): void {
    this.painter ??= new ParticlePainter();
    this.painter.draw(ctx, cam, this, layer);
  }

  private step(dt: number): void {
    const smokeDrag = Math.exp(-SMOKE_DRAG * dt);
    const liftDrag = Math.exp(-SMOKE_LIFT_DRAG * dt);
    const sparkDrag = Math.exp(-SPARK_DRAG * dt);
    const dustDrag = Math.exp(-DUST_DRAG * dt);
    const chipDrag = Math.exp(-CHIP_AIR_DRAG * dt);
    const friction = Math.exp(-GROUND_FRICTION * dt);
    const flameDrag = Math.exp(-FLAME_DRAG * dt);
    for (let i = 0; i < this.count; i++) {
      const life = (this.life[i] ?? 0) - dt;
      if (life <= 0) {
        this.remove(i);
        i--;
        continue;
      }
      this.life[i] = life;
      if (this.resting[i] === 1) continue;
      let vx = this.vx[i] ?? 0;
      let vy = this.vy[i] ?? 0;
      let vz = this.vz[i] ?? 0;
      let z = this.z[i] ?? 0;
      const kind = this.kind[i] as ParticleKind;
      if (kind === ParticleKind.Flame || kind === ParticleKind.Haze) {
        vx *= flameDrag;
        vy *= flameDrag;
        z = Math.max(0, z + vz * dt);
      } else if (kind === ParticleKind.Smoke) {
        vx *= smokeDrag;
        vy *= smokeDrag;
        vz *= liftDrag;
        z += vz * dt;
        this.size[i] = (this.size[i] ?? 0) + (this.grow[i] ?? 0) * dt;
      } else {
        const drag =
          kind === ParticleKind.Spark
            ? sparkDrag
            : kind === ParticleKind.Dust
              ? dustDrag
              : chipDrag;
        vx *= drag;
        vy *= drag;
        const airborne = z > 0 || vz > 0;
        if (airborne) {
          vz -= GRAVITY * dt;
          z += vz * dt;
        } else {
          // sliding along the road
          vx *= friction;
          vy *= friction;
          if (vx * vx + vy * vy < 0.01) this.resting[i] = 1;
        }
        if (airborne && z <= 0) {
          z = 0;
          const touches = (this.bounces[i] ?? 0) + 1;
          this.bounces[i] = Math.min(255, touches);
          if (kind === ParticleKind.Dust || (kind === ParticleKind.Spark && touches > 1)) {
            this.remove(i);
            i--;
            continue;
          }
          vz *= -(kind === ParticleKind.Spark ? SPARK_BOUNCE : CHIP_BOUNCE);
          vx *= BOUNCE_GRIP;
          vy *= BOUNCE_GRIP;
          if (kind === ParticleKind.Chip && vz < REST_SPEED) vz = 0;
        }
      }
      this.x[i] = (this.x[i] ?? 0) + vx * dt;
      this.y[i] = (this.y[i] ?? 0) + vy * dt;
      this.z[i] = z;
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.vz[i] = vz;
    }
  }

  /** Move the last live particle into slot i. */
  private remove(i: number): void {
    const l = --this.count;
    if (i === l) return;
    this.kind[i] = this.kind[l] ?? 0;
    this.x[i] = this.x[l] ?? 0;
    this.y[i] = this.y[l] ?? 0;
    this.z[i] = this.z[l] ?? 0;
    this.vx[i] = this.vx[l] ?? 0;
    this.vy[i] = this.vy[l] ?? 0;
    this.vz[i] = this.vz[l] ?? 0;
    this.life[i] = this.life[l] ?? 0;
    this.maxLife[i] = this.maxLife[l] ?? 0;
    this.size[i] = this.size[l] ?? 0;
    this.grow[i] = this.grow[l] ?? 0;
    this.colour[i] = this.colour[l] ?? 0;
    this.bounces[i] = this.bounces[l] ?? 0;
    this.resting[i] = this.resting[l] ?? 0;
    this.variant[i] = this.variant[l] ?? 0;
  }

  private nearestToDeath(): number {
    let best = 0;
    let bestLeft = Infinity;
    for (let i = 0; i < this.count; i++) {
      const left = (this.life[i] ?? 0) / (this.maxLife[i] ?? 1);
      if (left < bestLeft) {
        bestLeft = left;
        best = i;
      }
    }
    return best;
  }
}
