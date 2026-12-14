import type { Rng } from '@/core/rng';

/**
 * Turns the camera's shake level (0..1) into this frame's offset in game pixels, for
 * `FollowCamera.update(anchorX, anchorY, jitter.x, jitter.y)`. Small shakes barely move the picture,
 * the offset grows with the square of the level.
 */
export class ShakeJitter {
  x = 0;
  y = 0;

  constructor(
    private readonly rng: Rng,
    /** offset at full shake, game pixels either way */
    private readonly reach = 6,
  ) {}

  roll(shake: number): void {
    const amount = shake * shake * this.reach * 2;
    this.x = Math.round((this.rng() - 0.5) * amount);
    this.y = Math.round((this.rng() - 0.5) * amount);
  }
}
