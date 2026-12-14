import { clamp } from '@/core/math';
import type { Driver } from '@/drivers/Driver';
import type { LimitsZone } from '@/race/TrackLimits';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { Track } from '@/world/track';
import type { SpeedProfile } from './SpeedProfile';
import { brakeModel, envelope, pedals } from './speedPlan';
import { steerAlong } from './steering';

/** Share of the speed profile: quick, with room to run wide without hitting the barrier. */
const PACE = 0.9;
/** Metres from the barrier side of the asphalt edge to the car centre at the widest. */
const EDGE_GAP = 1.15;
/** The line moves out over this many metres at either end of a zone. */
const TAPER = 25;

/**
 * Test driver for track limits (?wide=1): follows the centre line but runs wide onto the painted run-off at
 * every marked corner, all four wheels over the white line. For screenshots and tests only.
 */
export class WideDriver implements Driver {
  private readonly brakes;

  constructor(
    private readonly track: Track,
    private readonly profile: SpeedProfile,
    private readonly zones: readonly LimitsZone[],
    spec: Car['spec'],
  ) {
    this.brakes = brakeModel(spec, 0.6);
  }

  /** The line wanted at a lap distance: out to the run-off inside a zone, the centre elsewhere. */
  lineAt(d: number): number {
    const L = this.track.length;
    for (const z of this.zones) {
      const mid = (z.from + z.to) / 2;
      let u = (((d - mid) % L) + L) % L;
      if (u > L / 2) u -= L;
      u += mid;
      const t = Math.min((u - z.from) / TAPER, (z.to - u) / TAPER);
      if (t > 0) return z.side * (this.track.widthAt(d) / 2 - EDGE_GAP) * clamp(t, 0, 1);
    }
    return 0;
  }

  control(car: Car): CarInput {
    const d = car.lapDistance;
    const v = car.speed;
    const steer = steerAlong(this.track, car, this.lineAt(d + 5 + v * 0.3));
    const own = (s: number): number => PACE * this.profile.at(d + s);
    const target = envelope(own, this.brakes, 220, 4);
    const ahead = envelope((s) => own(s + v * 0.25), this.brakes, 220, 4);
    const p = pedals({
      v,
      target,
      targetAhead: ahead,
      steer: car.steer,
      urgent: false,
      spec: car.spec,
    });
    return { steer, throttle: p.throttle, brake: p.brake };
  }
}
