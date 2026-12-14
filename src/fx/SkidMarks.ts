import { M_PER_VOX } from '@/core/units';
import type { Car } from '@/sim/Car';
import { MarkTrail, type StampFn } from './MarkTrail';
import { RUBBER_MARK } from './palette';
import type { TyreSignals } from './TyreSignals';
import { FORMULA_WHEELS, Wheel, WHEELS, type WheelLayout } from './WheelLayout';

/** One stamp per game pixel of travel: the marks join up into lines at any speed. */
const SPACING = M_PER_VOX;
/** Signal levels below which a tyre leaves nothing. */
const SLIDE_MARKS = 0.08;
const LOCK_MARKS = 0.2;
const SPIN_MARKS = 0.15;

/**
 * Rubber left on the road. Each wheel of each car has a pen that follows the tyre's contact patch; the tyre
 * signals decide which pens are down and how dark they draw.
 */
export class SkidMarks {
  /** pens[carId * 4 + wheel] */
  private readonly pens: MarkTrail[] = [];
  /** stamps made since construction, for tests and tuning */
  stamped = 0;

  constructor(
    private readonly stamp: StampFn,
    private readonly layout: WheelLayout = FORMULA_WHEELS,
  ) {}

  /** Move the four pens of a car to where its wheels are now, marking the road on the way. */
  update(car: Car, tyres: Readonly<TyreSignals>): void {
    for (let w = 0; w < WHEELS; w++) {
      const wheel = w as Wheel;
      const level = SkidMarks.level(wheel, car, tyres);
      this.stamped += this.pen(car.id, wheel).moveTo(
        this.layout.worldX(wheel, car.x, car.heading),
        this.layout.worldY(wheel, car.y, car.heading),
        this.layout.markPx[wheel] ?? 2,
        level > 0 ? (RUBBER_MARK[level - 1] ?? null) : null,
        this.stamp,
      );
    }
  }

  /** The car was moved by hand (reset, pit teleport): do not join its old marks to its new place. */
  lift(carId: number): void {
    for (let w = 0; w < WHEELS; w++) this.pens[carId * WHEELS + w]?.lift();
  }

  /**
   * How dark a wheel marks: 0 nothing, 1 light, 2 medium, 3 heavy.
   * A slide marks all four tyres, wheelspin the rears, a lock-up the fronts (the inside one when turning).
   */
  static level(wheel: Wheel, car: Car, tyres: Readonly<TyreSignals>): number {
    const rear = wheel === Wheel.RearLeft || wheel === Wheel.RearRight;
    let strength = 0;
    if (tyres.slide > SLIDE_MARKS) strength = (rear ? 0.45 : 0.3) + 0.55 * tyres.slide;
    if (rear && tyres.spin > SPIN_MARKS) strength = Math.max(strength, 0.3 + 0.7 * tyres.spin);
    if (!rear && tyres.lock > LOCK_MARKS) {
      const right = wheel === Wheel.FrontRight;
      // steer > 0 turns right, which makes the right front the inside wheel
      const outside = Math.abs(car.steer) > 0.2 && car.steer > 0 !== right;
      strength = Math.max(strength, (outside ? 0.25 : 0.45) + 0.55 * tyres.lock);
    }
    return strength <= 0 ? 0 : strength < 0.5 ? 1 : strength < 0.8 ? 2 : 3;
  }

  private pen(carId: number, wheel: Wheel): MarkTrail {
    const i = carId * WHEELS + wheel;
    let pen = this.pens[i];
    if (!pen) {
      // pens are made the first time a car is seen, never after that
      for (let k = this.pens.length; k <= i; k++) this.pens[k] = new MarkTrail(SPACING);
      pen = this.pens[i] ?? new MarkTrail(SPACING);
    }
    return pen;
  }
}
