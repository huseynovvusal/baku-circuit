import type { CarSpec } from './CarSpec';
import { AidState } from './DriverAids';
import { TyreState } from './Tyres';

/**
 * The full state of one car. Plain numbers only, so it can be copied, sent over a network or rewound.
 * Position in metres (x east, y south), heading in radians, speeds in m/s.
 */
export class Car {
  x = 0;
  y = 0;
  heading = 0;
  vx = 0;
  vy = 0;
  yawRate = 0;
  /** smoothed steering, -1..1 */
  steer = 0;
  throttle = 0;
  brake = 0;
  /** speed along and across the body */
  forwardSpeed = 0;
  sideSpeed = 0;
  /** 0 = tyres gripping, 1 = fully sliding */
  slide = 0;
  /** brake pressure build-up, 0..1 */
  brakeBite = 0;
  /** body lean for drawing, pixels of shift per slice */
  roll = 0;
  pitch = 0;
  /** seconds until another wall hit may be reported */
  hitCooldown = 0;
  /** lap distance and sample index of the nearest centre line point */
  lapDistance = 0;
  trackIndex = 0;
  /** metres right of the centre line */
  trackOffset = 0;
  /** wake of a car ahead this car sits in, 0..1 (see Slipstream.ts); lowers its drag */
  tow = 0;
  /** compound, wear and temperature of the set on the car (see Tyres.ts); grip 1 while tyres are off */
  readonly tyres = new TyreState();
  /**
   * Share of the spec's power the power unit gives this tick and multiplier on its drag (see DriverAids.ts:
   * battery and MGU-K taper, Straight Mode flaps). 1 while the aids are off.
   */
  powerFactor = 1;
  dragFactor = 1;
  /** battery, Straight Mode flaps and Overtake Mode (see DriverAids.ts) */
  readonly aids = new AidState();

  constructor(
    readonly id: number,
    readonly spec: CarSpec,
  ) {}

  get speed(): number {
    return Math.hypot(this.vx, this.vy);
  }

  place(x: number, y: number, heading: number): void {
    this.x = x;
    this.y = y;
    this.heading = heading;
    this.vx = this.vy = this.yawRate = this.steer = 0;
    this.forwardSpeed = this.sideSpeed = this.slide = this.roll = this.pitch = 0;
  }
}
