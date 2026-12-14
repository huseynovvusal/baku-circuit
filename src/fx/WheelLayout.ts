/** The four wheels in the order the effects use everywhere. */
export const enum Wheel {
  RearLeft = 0,
  RearRight,
  FrontLeft,
  FrontRight,
}
export const WHEELS = 4;

/**
 * Where the tyres touch the road, measured from the centre of the car body:
 * `along` towards the nose, `side` towards the driver's right. Metres.
 */
export class WheelLayout {
  /** contact patch positions, indexed by Wheel */
  private readonly along: readonly number[];
  private readonly side: readonly number[];
  /** tread width of each tyre in game pixels, indexed by Wheel */
  readonly markPx: readonly number[];

  constructor(
    rearAxle: number,
    frontAxle: number,
    rearHalfTrack: number,
    frontHalfTrack: number,
    rearMarkPx: number,
    frontMarkPx: number,
  ) {
    this.along = [rearAxle, rearAxle, frontAxle, frontAxle];
    this.side = [-rearHalfTrack, rearHalfTrack, -frontHalfTrack, frontHalfTrack];
    this.markPx = [rearMarkPx, rearMarkPx, frontMarkPx, frontMarkPx];
  }

  /** World x of a wheel for a car at (x, y) pointing along `heading` (y is not needed for x, see worldY). */
  worldX(wheel: Wheel, x: number, heading: number): number {
    return (
      x + Math.cos(heading) * (this.along[wheel] ?? 0) - Math.sin(heading) * (this.side[wheel] ?? 0)
    );
  }

  worldY(wheel: Wheel, y: number, heading: number): number {
    return (
      y + Math.sin(heading) * (this.along[wheel] ?? 0) + Math.cos(heading) * (this.side[wheel] ?? 0)
    );
  }
}

/**
 * The formula car model (src/models/formulaCar.ts): 5.6 m long, rear axle 0.75 m from the tail,
 * 3.6 m wheelbase, tyre centres 1.5 m apart at the rear and 1.6 m at the front.
 * Marks are a little narrower than the tyres (0.5 m and 0.375 m) so they read as two lines.
 */
export const FORMULA_WHEELS = new WheelLayout(-2.06, 1.56, 0.75, 0.81, 3, 2);
