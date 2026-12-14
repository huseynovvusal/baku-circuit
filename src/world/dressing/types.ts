/**
 * What kind of thing stands somewhere. The renderer decides which model each kind uses; for the kinds that
 * carry a sponsor (`adBarrier`, `tecpro`, `bannerGantry`) the placement's variant is the sponsor index.
 */
export type DressingKind =
  // barriers: concrete block with debris fence and a sponsor banner, a block without fence (an opening),
  // a plain fenced block, TecPro absorbers in front of the wall
  | 'adBarrier'
  | 'barrierOpen'
  | 'fence'
  | 'tecpro'
  // spectators
  | 'grandstand'
  | 'grandstandRoof'
  | 'crowdStand'
  | 'crowd'
  | 'bigScreen'
  // officials
  | 'marshalPost'
  | 'marshal'
  | 'flagMarshal'
  | 'photographer'
  // signs and structures over the track
  | 'board150'
  | 'board100'
  | 'board50'
  | 'startLights'
  | 'bannerGantry'
  // pit and paddock
  | 'pitBuilding'
  | 'tent'
  | 'parasol'
  // street furniture and plants
  | 'lamp'
  | 'palm'
  | 'plane'
  | 'pine'
  | 'cypress'
  | 'olive'
  | 'bush';

export interface Placement {
  readonly kind: DressingKind;
  /** metres */
  readonly x: number;
  readonly y: number;
  /**
   * radians, the direction the object's long axis (model x) points in. The front of the object (model +y)
   * looks to the right of that direction.
   */
  readonly angle: number;
  /** picks one of the model's variants, or the sponsor for the kinds that carry one; any integer >= 0 */
  readonly variant: number;
}

/**
 * Invented sponsors, one banner colour each. Index = a placement's variant for sponsored kinds. The renderer
 * maps them to the banner models of the same colour.
 */
export const SPONSORS = ['yellow', 'green', 'navy', 'maroon', 'red', 'white'] as const;
export type Sponsor = (typeof SPONSORS)[number];

/** Footprints of the models the dressing places, metres (length along the long axis, depth across). */
export const SIZE = {
  block: { length: 4, depth: 0.625 },
  tecpro: { length: 3, depth: 0.625 },
  grandstand: { length: 20, depth: 10 },
  crowdStand: { length: 8, depth: 12 },
  crowd: { length: 2.9, depth: 1.125 },
  bigScreen: { length: 9.25, depth: 2 },
  marshalPost: { length: 1.75, depth: 2 },
  person: { length: 0.7, depth: 0.5 },
  board: { length: 1.875, depth: 0.25 },
  gantry: { length: 19.25, depth: 1 },
  pitBuilding: { length: 8, depth: 12 },
  tent: { length: 5, depth: 5 },
  parasol: { length: 3, depth: 3 },
  lamp: { length: 4.5, depth: 0.5 },
} as const;
