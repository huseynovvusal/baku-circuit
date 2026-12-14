/** What a driver asks of the car in one tick. The only thing that crosses the network in multiplayer. */
export interface CarInput {
  /** -1 full left .. 1 full right */
  steer: number;
  /** 0..1 */
  throttle: number;
  /** 0..1 */
  brake: number;
  /**
   * Pit lane speed limiter button (see PitLimiter.ts): while on, the engine gives no power above the pit
   * speed limit. Absent = off. The three flags below are the whole of what this input grew by for pit stops
   * and overtaking: three booleans on the wire.
   */
  limiter?: boolean;
  /** "Box this lap": the driver wants to stop at the next pass through the pit lane. Absent = no. */
  pit?: boolean;
  /** Overtake (energy boost) button, held. Read from race phase 4 on. Absent = not pressed. */
  overtake?: boolean;
  /**
   * The tyre set wanted at the next stop: 1 soft, 2 medium, 3 hard (race/PitTypes.ts tyreCode). Read by the
   * pit rules, not by the simulation; recorded so a replay fits the same set. Absent = the pit wall decides.
   */
  tyre?: number;
}

export const NO_INPUT: Readonly<CarInput> = { steer: 0, throttle: 0, brake: 0 };

/** Things that happened during a tick. The renderer and audio react to these; the simulation never calls them. */
export type SimEvent = WallHitEvent | CarHitEvent;

export interface WallHitEvent {
  type: 'wallHit';
  carId: number;
  /** contact point, metres */
  x: number;
  y: number;
  /** wall normal, pointing onto the track */
  nx: number;
  ny: number;
  /** closing speed into the wall, m/s */
  impact: number;
  /** car speed along the wall after the hit, m/s */
  slide: number;
}

export interface CarHitEvent {
  type: 'carHit';
  /** the two cars, lower id first */
  carId: number;
  otherId: number;
  /** contact point, metres */
  x: number;
  y: number;
  /** direction from the other car towards `carId` */
  nx: number;
  ny: number;
  /** closing speed, m/s */
  impact: number;
}
