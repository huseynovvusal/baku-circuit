import { angDiff, clamp } from '@/core/math';
import type { Car } from '@/sim/Car';
import type { Track } from '@/world/track';

/** Gain from the angle to the aim point (radians) to steering. */
const AIM_GAIN = 3.5;
/** Share of the bend's own yaw rate given as steering up front, before the aim point asks for it. */
const FEED_FORWARD = 0.6;
/** Speed from which the feed-forward is given in full, m/s. */
const FF_FULL_SPEED = 40;

/**
 * The yaw rate full steering gives at a speed: the same limit the car model applies (steering fades at
 * walking pace, and never asks much more than the grip can give).
 */
export function yawAuthority(car: Car, speed: number): number {
  const s = car.spec;
  const grip = 9.81 * (s.gripLateral + s.aeroGrip * (speed / s.aeroRefSpeed) ** 2);
  return Math.min(
    s.maxYawRate * clamp(speed / s.steerFadeSpeed, 0, 1),
    (1.1 * grip) / Math.max(speed, 4),
  );
}

/**
 * Steering to follow a line `offset` metres right of the centre: aim at a point up the road on that line,
 * plus part of the steering the bend needs, so a fast car does not drift wide in a long curve before the
 * aim point catches up.
 */
export function steerAlong(track: Track, car: Car, offset: number): number {
  const v = car.speed;
  const ahead = car.lapDistance + 5 + v * 0.3;
  const [tx, ty] = track.pointBeside(ahead, offset);
  const aim = angDiff(Math.atan2(ty - car.y, tx - car.x), car.heading) * AIM_GAIN;
  const at = car.lapDistance + v * 0.15;
  const k = (track.curvatureAt(at - 4) + track.curvatureAt(at) + track.curvatureAt(at + 4)) / 3;
  // the line beside the centre bends tighter on the inside of the curve
  const path = k / Math.max(0.5, 1 - k * offset);
  const authority = yawAuthority(car, v);
  // slow corners are tight: there the aim point alone tracks well, and more would cut the inside
  const share = FEED_FORWARD * clamp(v / FF_FULL_SPEED, 0, 1);
  const ff = authority > 0.05 ? (share * path * v) / authority : 0;
  return clamp(aim + ff, -1, 1);
}
