import type { Rgb } from '@/core/color';
import { TAU } from '@/core/math';
import type { Rng } from '@/core/rng';
import { M_PER_VOX, PX_PER_M } from '@/core/units';
import { BRAKE_DUST, CRASH_SMOKE, SMOKE } from './palette';
import { ParticleKind } from './ParticleKind';
import type { ParticleSystem } from './ParticleSystem';

/**
 * The recipes: how big, how fast and how long-lived each kind of particle starts out.
 * Every random choice comes from the generator handed in, so a seed gives the same show every time.
 */
export class ParticleEmitter {
  constructor(
    private readonly particles: ParticleSystem,
    private readonly rng: Rng,
  ) {}

  /** Uniform in [lo, hi). */
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.rng();
  }

  chance(p: number): boolean {
    return this.rng() < p;
  }

  pick<T>(list: readonly T[], fallback: T): T {
    return list[Math.floor(this.rng() * list.length)] ?? fallback;
  }

  /**
   * A puff of tyre smoke at road level. (vx, vy) is the drift it starts with.
   * @param strength 0..1: a wisp from a brief lock-up up to the cloud of a full slide
   */
  tyreSmoke(x: number, y: number, vx: number, vy: number, strength: number): void {
    const a = this.rng() * TAU;
    const spread = this.range(0, 1.4);
    this.particles.spawn(
      ParticleKind.Smoke,
      x + this.range(-0.3, 0.3),
      y + this.range(-0.3, 0.3),
      this.range(0.15, 0.4),
      vx + Math.cos(a) * spread,
      vy + Math.sin(a) * spread,
      this.range(0.5, 1.4),
      this.range(0.4, 0.65) + 0.55 * strength,
      this.range(0.14, 0.24) + 0.14 * strength,
      this.range(0.9, 1.4) + 0.5 * strength,
      this.pick(SMOKE, 0xdcdcd8),
      this.byte(),
    );
  }

  /** The grey burst of dust and smoke where a car meets a barrier. */
  crashSmoke(x: number, y: number, vx: number, vy: number, strength: number): void {
    const a = this.rng() * TAU;
    const spread = this.range(0.5, 2.5 + 3 * strength);
    this.particles.spawn(
      ParticleKind.Smoke,
      x,
      y,
      this.range(0.2, 0.9),
      vx + Math.cos(a) * spread,
      vy + Math.sin(a) * spread,
      this.range(0.6, 2.2),
      this.range(0.6, 1.0) + 0.5 * strength,
      this.range(0.3, 0.5),
      this.range(0.8, 1.3) + 0.8 * strength,
      this.pick(CRASH_SMOKE, 0x9d9a94),
      this.byte(),
    );
  }

  spark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life = this.range(0.16, 0.45),
  ): void {
    this.particles.spawn(ParticleKind.Spark, x, y, z, vx, vy, vz, life, M_PER_VOX, 0, 0, 0);
  }

  /**
   * A piece of bodywork.
   * @param sizePx edge in game pixels, 1 for a splinter up to 4 for a piece of wing
   */
  chip(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colour: Rgb,
    sizePx: number,
  ): void {
    this.particles.spawn(
      ParticleKind.Chip,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      this.range(4.5, 7.5) + sizePx * 0.6,
      sizePx * M_PER_VOX,
      0,
      colour,
      this.byte(),
    );
  }

  /** A speck thrown up by a tyre: rubber crumbs or grit, in one of the given colours. Low and short-lived. */
  dust(x: number, y: number, vx: number, vy: number, colours: readonly Rgb[]): void {
    this.particles.spawn(
      ParticleKind.Dust,
      x,
      y,
      0.05,
      vx + this.range(-1.5, 1.5),
      vy + this.range(-1.5, 1.5),
      this.range(1, 3.2),
      this.range(0.3, 0.6),
      M_PER_VOX,
      0,
      this.pick(colours, 0x8c8679),
      0,
    );
  }

  /**
   * A tongue of exhaust flame at (x, y, z), moving at (vx, vy). `blue`: the hot blue of a rich pop rather
   * than the usual yellow.
   */
  flame(x: number, y: number, z: number, vx: number, vy: number, blue: boolean): void {
    this.particles.spawn(
      ParticleKind.Flame,
      x,
      y,
      z,
      vx,
      vy,
      this.range(-0.2, 0.3),
      this.range(0.05, 0.12),
      this.range(1.5, 2.6) / PX_PER_M,
      0,
      0,
      (this.byte() & 0xfe) | (blue ? 1 : 0),
    );
  }

  /** A fleck of hot air behind the exhaust, drifting with the car. */
  haze(x: number, y: number, z: number, vx: number, vy: number): void {
    this.particles.spawn(
      ParticleKind.Haze,
      x + this.range(-0.15, 0.15),
      y + this.range(-0.15, 0.15),
      z,
      vx,
      vy,
      this.range(0.1, 0.35),
      this.range(0.12, 0.26),
      M_PER_VOX,
      0,
      0,
      this.byte(),
    );
  }

  /** A small dark puff of brake dust from a wheel under a very hard stop. */
  brakeDust(x: number, y: number, vx: number, vy: number): void {
    const a = this.rng() * TAU;
    const spread = this.range(0.2, 1);
    this.particles.spawn(
      ParticleKind.Smoke,
      x,
      y,
      this.range(0.2, 0.45),
      vx + Math.cos(a) * spread,
      vy + Math.sin(a) * spread,
      this.range(0.1, 0.4),
      this.range(0.3, 0.55),
      this.range(0.07, 0.12),
      this.range(0.35, 0.6),
      this.pick(BRAKE_DUST, 0x57524c),
      this.byte(),
    );
  }

  private byte(): number {
    return Math.floor(this.rng() * 256);
  }
}
