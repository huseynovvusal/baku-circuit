import { M_PER_PX } from '@/core/units';
import type { Vox } from '@/voxel/Vox';
import type { OutlineStyle } from '@/voxel/VoxelModel';
import {
  BLOCK_HEIGHT_M,
  BLOCK_WIDTH_M,
  buildConcreteBarrier,
  buildPlasticBarrier,
  FENCE_TOP_M,
  PLASTIC_HEIGHT_M,
  PLASTIC_WIDTH_M,
} from './barriers';
import { buildMaidenTower, MAIDEN_TOWER } from './maidenTower';
import {
  BASTION_LENGTH_M,
  BASTION_RADIUS_M,
  buildBastion,
  buildCityWall,
  WALL_THICKNESS_M,
} from './oldCityWall';
import {
  AD_BOARD_HEIGHT_M,
  AD_BOARD_LENGTH_M,
  AD_BRANDS,
  BRAKE_BOARD_HEIGHT_M,
  BRAKE_BOARD_WIDTH_M,
  buildAdBoard,
  buildBrakeBoard,
  buildGrandstand,
  buildMarshalPost,
  buildStartGantry,
  buildStreetLamp,
  GANTRY_DEPTH_M,
  GANTRY_HEIGHT_M,
  GRANDSTAND_DEPTH_M,
  GRANDSTAND_LENGTH_M,
  LAMP_HEIGHT_M,
  MARSHAL_POST_DEPTH_M,
  MARSHAL_POST_HEIGHT_M,
  MARSHAL_POST_WIDTH_M,
  type AdBrand,
} from './streetFurniture';
import {
  buildBush,
  buildCypress,
  buildDatePalm,
  buildHedge,
  buildPlaneTree,
  HEDGE_HEIGHT_M,
  HEDGE_WIDTH_M,
} from './trees';

export const PROP_IDS = [
  'maidenTower',
  'cityWall',
  'cityWallShort',
  'cityWallTower',
  'palm0',
  'palm1',
  'palm2',
  'plane0',
  'plane1',
  'plane2',
  'cypress0',
  'cypress1',
  'cypress2',
  'bush0',
  'bush1',
  'bush2',
  'hedge',
  'concreteBarrier',
  'concreteBarrierShort',
  'fenceBarrier',
  'fenceBarrierShort',
  'plasticBarrier',
  'plasticBarrierShort',
  'streetLamp',
  'brakeBoard150',
  'brakeBoard100',
  'brakeBoard50',
  'marshalPost',
  'marshalPostGreen',
  'marshalPostYellow',
  'marshalPostRed',
  'startGantry0',
  'startGantry1',
  'startGantry2',
  'startGantry3',
  'startGantry4',
  'startGantry5',
  'adBoard0',
  'adBoard1',
  'adBoard2',
  'grandstand',
  'grandstandRoof',
] as const;

export type PropId = (typeof PROP_IDS)[number];

/** What the front (+y side) of a prop should look at when it is placed. */
export type PropFacing = 'track' | 'oncoming' | 'none';

/** What the code that places props needs to know about one. Lengths in metres. */
export interface PropInfo {
  /** size of the object along model x; for pieces that tile this is exactly the spacing between two pieces */
  readonly length: number;
  /** size across on the ground, along model y (a fence that leans over the track is not counted) */
  readonly width: number;
  readonly height: number;
  /**
   * true: the angle matters (barriers, walls, signs). Model x is the long side, the front is +y.
   * false: a round thing (a tree, a lamp pole), any angle will do.
   */
  readonly aligned: boolean;
  /** pieces of this prop can be laid end to end along x, one every `length` metres */
  readonly tiles: boolean;
  readonly faces: PropFacing;
  /**
   * The point of the object that placement refers to, relative to the model centre (which is where the
   * sprite is drawn from), metres along model x and y. Zero for everything but the Maiden Tower, whose
   * reference point is the centre of its cylinder.
   */
  readonly origin: { readonly x: number; readonly y: number };
}

export interface PropSpec extends PropInfo {
  readonly build: () => Vox;
  /** number of pre-rendered view angles */
  readonly angles: number;
  readonly outline: OutlineStyle;
  readonly shadow: boolean;
  /** random brightness per voxel, 0..1 */
  readonly grain: number;
}

const CENTRE = { x: 0, y: 0 } as const;

/** A round prop: `across` is the widest the crown gets. */
function round(
  height: number,
  across: number,
  build: () => Vox,
  more: Partial<PropSpec> = {},
): PropSpec {
  return {
    length: across,
    width: across,
    height,
    aligned: false,
    tiles: false,
    faces: 'none',
    origin: CENTRE,
    build,
    angles: 16,
    outline: 'hard',
    shadow: true,
    grain: 0.06,
    ...more,
  };
}

function aligned(
  size: { length: number; width: number; height: number },
  faces: PropFacing,
  build: () => Vox,
  more: Partial<PropSpec> = {},
): PropSpec {
  return {
    ...size,
    aligned: true,
    tiles: false,
    faces,
    origin: CENTRE,
    build,
    angles: 64,
    outline: 'hard',
    shadow: true,
    grain: 0,
    ...more,
  };
}

const concrete = (lengthM: number, fence: boolean): PropSpec =>
  aligned(
    { length: lengthM, width: BLOCK_WIDTH_M, height: fence ? FENCE_TOP_M : BLOCK_HEIGHT_M },
    'track',
    () => buildConcreteBarrier({ lengthM, fence }),
    { tiles: true, grain: 0.03, outline: fence ? 'none' : 'hard' },
  );

const plastic = (lengthM: number): PropSpec =>
  aligned(
    { length: lengthM, width: PLASTIC_WIDTH_M, height: PLASTIC_HEIGHT_M },
    'track',
    () => buildPlasticBarrier(lengthM),
    { tiles: true },
  );

const wall = (lengthM: number): PropSpec =>
  aligned(
    { length: lengthM, width: WALL_THICKNESS_M + 0.25, height: 9.625 },
    'track',
    () => buildCityWall(lengthM),
    { tiles: true, grain: 0.04 },
  );

const brakeBoard = (distance: 50 | 100 | 150): PropSpec =>
  aligned(
    { length: BRAKE_BOARD_WIDTH_M, width: 0.25, height: BRAKE_BOARD_HEIGHT_M },
    'oncoming',
    () => buildBrakeBoard(distance),
    { angles: 32 },
  );

const marshalPost = (signal: Parameters<typeof buildMarshalPost>[0]): PropSpec =>
  aligned(
    { length: MARSHAL_POST_WIDTH_M, width: MARSHAL_POST_DEPTH_M, height: MARSHAL_POST_HEIGHT_M },
    'oncoming',
    () => buildMarshalPost(signal),
    { angles: 32 },
  );

const GANTRY_SPAN_M = 18;
const startGantry = (lit: number): PropSpec =>
  aligned(
    { length: GANTRY_SPAN_M + 1.25, width: GANTRY_DEPTH_M, height: GANTRY_HEIGHT_M },
    'oncoming',
    () => buildStartGantry({ spanM: GANTRY_SPAN_M, lit }),
    { outline: 'soft' },
  );

const adBoard = (brand: AdBrand | undefined): PropSpec =>
  aligned(
    { length: AD_BOARD_LENGTH_M, width: 0.5, height: AD_BOARD_HEIGHT_M },
    'track',
    () => buildAdBoard(brand ?? { text: '', ink: 0, field: 0xf2f0e6, stripe: 0x1b1b20 }),
    { tiles: true },
  );

const grandstand = (roof: boolean): PropSpec =>
  aligned(
    { length: GRANDSTAND_LENGTH_M, width: GRANDSTAND_DEPTH_M, height: roof ? 10 : 6.625 },
    'track',
    () => buildGrandstand({ roof }),
    { tiles: true, angles: 32, outline: 'soft' },
  );

/** Every track-side prop: how to build it, how to bake it and how big it is. */
export const PROP_SPECS: Readonly<Record<PropId, PropSpec>> = {
  maidenTower: aligned(
    { length: 26.625, width: 2 * MAIDEN_TOWER.radius, height: MAIDEN_TOWER.height },
    'none',
    buildMaidenTower,
    { angles: 16, grain: 0.05, origin: MAIDEN_TOWER.cylinderOffset },
  ),
  cityWall: wall(8),
  cityWallShort: wall(4),
  cityWallTower: aligned(
    {
      length: BASTION_LENGTH_M,
      width: WALL_THICKNESS_M + 0.125 + BASTION_RADIUS_M,
      height: 11.625,
    },
    'track',
    buildBastion,
    { tiles: true, grain: 0.04 },
  ),
  palm0: round(9.5, 6.5, () => buildDatePalm(0)),
  palm1: round(9.25, 7, () => buildDatePalm(1)),
  palm2: round(9.5, 6.75, () => buildDatePalm(2)),
  plane0: round(11.75, 8.375, () => buildPlaneTree(0)),
  plane1: round(10.875, 9.25, () => buildPlaneTree(1)),
  plane2: round(11.375, 9.125, () => buildPlaneTree(2)),
  cypress0: round(9, 1.75, () => buildCypress(0)),
  cypress1: round(8.75, 2, () => buildCypress(1)),
  cypress2: round(10.875, 2, () => buildCypress(2)),
  bush0: round(1.125, 1.25, () => buildBush(0), { angles: 8 }),
  bush1: round(1.125, 1.5, () => buildBush(1), { angles: 8 }),
  bush2: round(0.75, 1.25, () => buildBush(2), { angles: 8 }),
  hedge: aligned({ length: 2, width: HEDGE_WIDTH_M, height: HEDGE_HEIGHT_M }, 'none', buildHedge, {
    tiles: true,
    grain: 0.06,
  }),
  concreteBarrier: concrete(4, false),
  concreteBarrierShort: concrete(2, false),
  fenceBarrier: concrete(4, true),
  fenceBarrierShort: concrete(2, true),
  plasticBarrier: plastic(4),
  plasticBarrierShort: plastic(2),
  streetLamp: aligned(
    { length: 4.5, width: 0.5, height: LAMP_HEIGHT_M + 0.25 },
    'none',
    buildStreetLamp,
    {
      angles: 32,
    },
  ),
  brakeBoard150: brakeBoard(150),
  brakeBoard100: brakeBoard(100),
  brakeBoard50: brakeBoard(50),
  marshalPost: marshalPost('off'),
  marshalPostGreen: marshalPost('green'),
  marshalPostYellow: marshalPost('yellow'),
  marshalPostRed: marshalPost('red'),
  startGantry0: startGantry(0),
  startGantry1: startGantry(1),
  startGantry2: startGantry(2),
  startGantry3: startGantry(3),
  startGantry4: startGantry(4),
  startGantry5: startGantry(5),
  adBoard0: adBoard(AD_BRANDS[0]),
  adBoard1: adBoard(AD_BRANDS[1]),
  adBoard2: adBoard(AD_BRANDS[2]),
  grandstand: grandstand(false),
  grandstandRoof: grandstand(true),
};

export function isPropId(value: string): value is PropId {
  return (PROP_IDS as readonly string[]).includes(value);
}

/** Size of a built volume in metres, for checking a spec against its model. */
export function voxSizeMetres(v: Vox): { length: number; width: number; height: number } {
  return { length: v.sx * M_PER_PX, width: v.sy * M_PER_PX, height: v.filledHeight() * M_PER_PX };
}
