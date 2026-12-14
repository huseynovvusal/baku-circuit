import { angDiff, clamp } from '@/core/math';
import type { Driver } from '@/drivers/Driver';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { Track } from '@/world/track';
import type { SpeedProfile } from './SpeedProfile';

/**
 * Follows the centre line: steers at a point ahead on the track and holds the speed profile.
 * Used for demos and screenshots now, and as the base of the AI opponents later.
 */
export class AutoDriver implements Driver {
  constructor(
    private readonly track: Track,
    private readonly profile: SpeedProfile,
    /** metres right of the centre line to drive on */
    private readonly lateralOffset = 0,
  ) {}

  control(car: Car): CarInput {
    const v = car.speed;
    const [tx, ty] = this.track.pointBeside(car.lapDistance + 5 + v * 0.3, this.lateralOffset);
    const want = Math.atan2(ty - car.y, tx - car.x);
    const steer = clamp(angDiff(want, car.heading) * 3.5, -1, 1);
    // brake for the lowest limit over the next moments, not just the limit right here
    const target = Math.min(
      this.profile.at(car.lapDistance),
      this.profile.at(car.lapDistance + v * 0.15),
    );
    const err = target - v;
    return {
      steer,
      throttle: err > 0 ? clamp(err * 0.6, 0.15, 1) : 0,
      brake: err < -0.5 ? clamp(-err * 0.35, 0, 1) : 0,
    };
  }
}
