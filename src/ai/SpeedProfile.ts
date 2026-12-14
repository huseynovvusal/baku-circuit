import { Car } from '@/sim/Car';
import { CarPhysics } from '@/sim/CarPhysics';
import type { CarSpec } from '@/sim/CarSpec';
import type { Track } from '@/world/track';

/**
 * The fastest speed a car can carry at every point of the lap: limited by grip in the corners, then by
 * braking distance into them (backward pass) and by acceleration out of them (forward pass).
 */
export class SpeedProfile {
  /** m/s at every track sample */
  readonly speeds: Float64Array;

  /** @param margin share of the available grip to use, 1 = the very limit */
  constructor(
    private readonly track: Track,
    spec: CarSpec,
    margin = 0.85,
  ) {
    const n = track.points.length;
    const ds = track.step;
    const probe = new Car(-1, spec);
    const top = Math.cbrt(spec.powerToWeight / spec.dragCoef);
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++)
      v[i] = SpeedProfile.cornerSpeed(spec, SpeedProfile.smoothCurvature(track, i), top, margin);
    // two laps of each pass so the limits wrap across the start line
    for (let k = 2 * n - 1; k >= 0; k--) {
      const i = k % n;
      const next = v[(i + 1) % n] ?? top;
      const brake =
        CarPhysics.gripAt(probe, next, spec.gripBraking) * margin + spec.dragCoef * next * next;
      v[i] = Math.min(v[i] ?? top, Math.sqrt(next * next + 2 * brake * ds));
    }
    for (let k = 0; k < 2 * n; k++) {
      const i = k % n;
      const prev = v[(i + n - 1) % n] ?? top;
      const accel = Math.min(
        CarPhysics.gripAt(probe, prev, spec.gripTraction),
        spec.powerToWeight / Math.max(prev, 6),
      );
      const gain = Math.max(0.1, accel - spec.dragCoef * prev * prev);
      v[i] = Math.min(v[i] ?? top, Math.sqrt(prev * prev + 2 * gain * ds));
    }
    this.speeds = v;
  }

  at(lapDistance: number): number {
    const n = this.speeds.length;
    return this.speeds[Math.round(this.track.wrap(lapDistance) / this.track.step) % n] ?? 0;
  }

  /** Solve v^2 * k = grip(v) for v. With downforce the grip grows with v^2, so gentle bends have no limit. */
  private static cornerSpeed(s: CarSpec, curvature: number, top: number, margin: number): number {
    const k = Math.abs(curvature);
    const g = 9.81 * margin;
    const aero = (g * s.aeroGrip) / s.aeroRefSpeed ** 2;
    if (k <= aero + 1e-6) return top;
    return Math.min(top, Math.sqrt((g * s.gripLateral) / (k - aero)));
  }

  /**
   * The curvature to plan for at a sample: the mean over 20 m, but never less than most of the sharpest
   * point close by. A plain mean lets a short kink between walls (the castle slalom) be taken too fast.
   */
  private static smoothCurvature(track: Track, i: number): number {
    const n = track.curvature.length;
    let sum = 0;
    let peak = 0;
    for (let k = -2; k <= 2; k++) {
      const c = track.curvature[(i + k + n) % n] ?? 0;
      sum += c;
      if (Math.abs(k) <= 1) peak = Math.max(peak, Math.abs(c));
    }
    const mean = sum / 5;
    return Math.max(Math.abs(mean), 0.8 * peak);
  }
}

/** Metres up the road a car starting on the move must be able to handle at its starting speed. */
const ROLLING_LOOKAHEAD = 150;

/**
 * Speed for a car that starts on the move at a lap distance: the profile's lowest over the next
 * ROLLING_LOOKAHEAD metres, so a car placed just before a bend does not start too fast for it.
 */
export function rollingSpeed(profile: SpeedProfile, lapDistance: number): number {
  let v = Infinity;
  for (let s = 0; s <= ROLLING_LOOKAHEAD; s += 5) v = Math.min(v, profile.at(lapDistance + s));
  return v;
}
