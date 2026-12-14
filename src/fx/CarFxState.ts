import type { Rgb } from '@/core/color';
import { M_PER_VOX } from '@/core/units';
import { MarkTrail } from './MarkTrail';
import type { TyreSignals } from './TyreSignals';

/** Bare carbon, until the game says what colours a car wears. */
const UNPAINTED: Rgb = 0x34343e;

/**
 * What the effects remember about one car between frames. Nothing in here feeds back into the simulation.
 * The `...Due` fields carry the fraction of a particle that is owed: a rate of 30 per second at 144 fps adds
 * 0.2 per frame and emits one particle every fifth frame.
 */
export class CarFxState {
  /** false until the car has been through one update, so the first frame has no movement to work with */
  seen = false;
  /** where the car was at the previous update, and how far it has moved since */
  prevX = 0;
  prevY = 0;
  moveX = 0;
  moveY = 0;
  readonly tyres: TyreSignals = { slide: 0, lock: 0, spin: 0 };

  slideSmokeDue = 0;
  spinSmokeDue = 0;
  lockSmokeDue = 0;
  crumbsDue = 0;
  edgeDustDue = 0;
  /** 0..1, rises while a wheel stays locked: a dab of the brakes does not smoke */
  lockHeat = 0;

  /** the stretch of track last checked for a bump, and the seconds of floor sparks still to come */
  bumpCell = -1;
  bottomingLeft = 0;
  floorSparksDue = 0;
  lastBrake = 0;

  /** the exhaust: gear and throttle at the previous update, and the seconds of flame pops still to come */
  seenGear = false;
  gear = 0;
  lastThrottle = 0;
  popLeft = 0;
  flamesDue = 0;
  brakeDustDue = 0;

  /**
   * The stretch of barrier the car last hit, as a point on it and its normal (pointing onto the track).
   * While the car stays against that line it is taken to be grinding along the barrier.
   */
  wallKnown = false;
  wallX = 0;
  wallY = 0;
  wallNx = 0;
  wallNy = 0;
  scrapeSparksDue = 0;
  scrapeChipsDue = 0;
  readonly scrapePen = new MarkTrail(M_PER_VOX);

  /** camera shake asked for by impacts and not yet collected, 0..1 */
  shake = 0;
  body: Rgb = UNPAINTED;
  accent: Rgb = UNPAINTED;
}
