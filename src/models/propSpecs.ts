import { TEAMS } from './car/liveries';
import { DRIVERS } from '@/race/drivers';
import { PX_PER_M } from '@/core/units';
import type { Vox } from '@/voxel/Vox';
import type { OutlineStyle } from '@/voxel/VoxelModel';
import {
  ABSORBER_HEIGHT_M,
  ABSORBER_LENGTH_M,
  ABSORBER_WIDTH_M,
  BLOCK_HEIGHT_M,
  BLOCK_WIDTH_M,
  buildAbsorberBarrier,
  buildConcreteBarrier,
  buildPitWall,
  buildPlasticBarrier,
  FENCE_TOP_M,
  PLASTIC_HEIGHT_M,
  PLASTIC_WIDTH_M,
} from './barriers';
import type { Sponsor } from '@/brands/brands';
import { TITLE_SPONSOR } from '@/brands/placement';
import { brandOf, sponsor } from './brands';
import {
  buildGrandstand,
  CROWD_STAND_DEPTH_M,
  CROWD_STAND_LENGTH_M,
  GRANDSTAND_DEPTH_M,
  GRANDSTAND_LENGTH_M,
  grandstandHeight,
  type GrandstandOptions,
} from './grandstand';
import {
  buildBigScreen,
  buildParasol,
  buildPitBuilding,
  buildTent,
  PARASOL_DIAMETER_M,
  PARASOL_HEIGHT_M,
  PIT_DEPTH_M,
  PIT_HEIGHT_M,
  PIT_MODULE_M,
  type ScreenRow,
  SCREEN_TOWER_DEPTH_M,
  SCREEN_TOWER_HEIGHT_M,
  SCREEN_WIDTH_M,
  TENT_HEIGHT_M,
  TENT_SIZE_M,
} from './paddock';
import {
  buildMarshal,
  buildPhotographer,
  buildSpectators,
  PERSON_HEIGHT,
  type MarshalPose,
} from './people';
import {
  buildMaidenTower,
  buildMaidenTowerBody,
  buildMaidenTowerButtress,
  MAIDEN_TOWER,
  MAIDEN_TOWER_PARTS,
} from './maidenTower';
import {
  BASTION_LENGTH_M,
  BASTION_RADIUS_M,
  buildBastion,
  buildCityWall,
  WALL_THICKNESS_M,
} from './oldCityWall';
import { buildCityGate, GATE_BAY_M, GATE_HEIGHT_M, GATE_THICKNESS_M } from './landmarks/cityGate';
import {
  AD_BOARD_HEIGHT_M,
  AD_BOARD_LENGTH_M,
  AD_SPONSORS,
  BRAKE_BOARD_HEIGHT_M,
  BRAKE_BOARD_WIDTH_M,
  type BrakeDistance,
  buildAdBoard,
  buildBannerGantry,
  buildBrakeBoard,
  buildMarshalPost,
  buildStartGantry,
  buildStreetLamp,
  GANTRY_DEPTH_M,
  GANTRY_HEIGHT_M,
  GANTRY_SPAN_M,
  LAMP_ARM_M,
  LAMP_HEIGHT_M,
  MARSHAL_POST_DEPTH_M,
  MARSHAL_POST_HEIGHT_M,
  MARSHAL_POST_WIDTH_M,
} from './streetFurniture';
import {
  buildBush,
  buildCypress,
  buildDatePalm,
  buildEldarPine,
  buildFanPalm,
  buildMulberry,
  buildOleander,
  buildHedge,
  buildOlive,
  buildPlaneTree,
  buildStonePine,
  HEDGE_HEIGHT_M,
  HEDGE_WIDTH_M,
} from './trees';

export const PROP_IDS = [
  'maidenTower',
  'maidenTowerBody',
  'maidenTowerButtress',
  'cityWall',
  'cityWallShort',
  'cityWallTower',
  'cityGate',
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
  'brakeBoard200',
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
  'startGantryGreen',
  'adBoard0',
  'adBoard1',
  'adBoard2',
  'grandstand',
  'grandstandRoof',
  'pine0',
  'pine1',
  'pine2',
  'olive0',
  'olive1',
  'mulberry0',
  'mulberry1',
  'oleander0',
  'oleander1',
  'oleander2',
  'fanPalm0',
  'fanPalm1',
  'adBarrierQigilcim',
  'adBarrierMesel',
  'adBarrierLeylek',
  'adBarrierUlaq',
  'adBarrierArpali',
  'adBarrierQenaet',
  'adBarrierKorpu',
  'adBarrierIzli',
  'adBarrierVaxtex',
  'adBarrierVaxtexB',
  'tecproBarrier',
  'grandstandCrowd',
  'marshal0',
  'marshal1',
  'marshal2',
  'photographer',
  'crowd0',
  'crowd1',
  'crowd2',
  'bigScreen',
  'bannerGantryZogal',
  'bannerGantryKismis',
  'bannerGantryCiskin',
  'pitBuilding',
  'pitGarage0',
  'pitGarage1',
  'pitGarage2',
  'pitGarage3',
  'pitGarage4',
  'pitGarage5',
  'pitGarage6',
  'pitGarage7',
  'pitGarage8',
  'pitGarage9',
  'tent',
  'parasol',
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

/**
 * Game pixels per voxel of a model: 1 for full detail (16 voxels per metre, as the cars), 2 for the coarse
 * scenery grid (8 voxels per metre). Small props seen close to the track are full detail; big ones stay
 * coarse because a baked sprite costs four times the memory at full detail.
 */
export type PropScale = 1 | 2;

export interface PropSpec extends PropInfo {
  readonly build: () => Vox;
  readonly scale: PropScale;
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
    scale: 2,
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
    scale: 2,
    outline: 'hard',
    shadow: true,
    grain: 0,
    ...more,
  };
}

/** Full detail: 16 voxels per metre, one game pixel per voxel. */
const FULL = { scale: 1 } as const;

const concrete = (lengthM: number, fence: boolean, banner?: Sponsor): PropSpec =>
  aligned(
    { length: lengthM, width: BLOCK_WIDTH_M, height: fence ? FENCE_TOP_M : BLOCK_HEIGHT_M },
    'track',
    () => buildConcreteBarrier({ lengthM, fence, banner }),
    { ...FULL, tiles: true, outline: fence ? 'none' : 'hard' },
  );

/** Wall board field colours, sampled from the Baku walls (docs/research/broadcast-style.md). */
const WALL_RED = 0xc8202f;
const WALL_BLUE = 0x0a3d8f;
const WALL_BLACK = 0x111216;
const WALL_NAVY = 0x1b2240;

/**
 * A perimeter sponsor's wall livery. At Baku one brand owns a long run of boards on its own strong field colour
 * (red, royal blue, black or navy) with a light wordmark, whatever its colours elsewhere; the logo keeps its
 * layout, only the three colours change. Two sponsors share each field, so neighbouring stretches still differ.
 */
export const WALL_LIVERIES: Readonly<Record<string, { field: number; ink: number; mark: number }>> =
  {
    qigilcim: { field: WALL_BLACK, ink: 0xffe14d, mark: 0x4ff0d0 },
    mesel: { field: WALL_RED, ink: 0xffffff, mark: 0xffd9a0 },
    leylek: { field: WALL_BLUE, ink: 0xffffff, mark: 0xe98a4e },
    ulaq: { field: WALL_BLACK, ink: 0xffffff, mark: 0xfca311 },
    arpali: { field: WALL_RED, ink: 0xffe08a, mark: 0xffffff },
    qenaet: { field: WALL_NAVY, ink: 0xffffff, mark: 0xf4c95d },
    korpu: { field: WALL_BLUE, ink: 0xffffff, mark: 0x7bdff2 },
    izli: { field: WALL_NAVY, ink: 0xf4f1ea, mark: 0x5fd3a0 },
  };

/** The sponsor in its wall colours (unchanged if it has no wall livery). */
export function onWall(s: Sponsor): Sponsor {
  const l = WALL_LIVERIES[s.id];
  return l ? { ...s, ...l } : s;
}

/** A fenced block with a sponsor's banner in its wall livery, by sponsor id (see BARRIER_SPONSORS). */
const adBarrier = (id: string): PropSpec => concrete(4, true, onWall(sponsor(id)));

/** A block of the pit wall: the title sponsor's name over its top, `half` of the name per block. */
const pitWall = (half: number): PropSpec =>
  aligned(
    { length: 4, width: BLOCK_WIDTH_M, height: FENCE_TOP_M },
    'track',
    () => buildPitWall(sponsor(TITLE_SPONSOR), half),
    { ...FULL, tiles: true, outline: 'none' },
  );

const plastic = (lengthM: number): PropSpec =>
  aligned(
    { length: lengthM, width: PLASTIC_WIDTH_M, height: PLASTIC_HEIGHT_M },
    'track',
    () => buildPlasticBarrier(lengthM),
    { ...FULL, tiles: true },
  );

/**
 * View angles for the big things that turn with the view (stands, the fortress wall, its towers and gates):
 * the most a sprite bakes. Left to the atlas budget, a 20 m stand got 32 to 34 and a wall tower 64, so their
 * ends jumped about 35 and 12 game pixels at every step: while the camera turned they seemed to turn on their
 * own, against the ground and the map buildings, which turn smoothly. 128 makes that about 9 and 6 pixels.
 */
const SMOOTH_TURN = 128;

const wall = (lengthM: number): PropSpec =>
  aligned(
    { length: lengthM, width: WALL_THICKNESS_M + 0.25, height: 9.625 },
    'track',
    () => buildCityWall(lengthM),
    // no outline: pieces laid end to end would show a dark line at every joint
    { tiles: true, grain: 0.04, outline: 'none', angles: SMOOTH_TURN },
  );

const brakeBoard = (distance: BrakeDistance): PropSpec =>
  aligned(
    { length: BRAKE_BOARD_WIDTH_M, width: 0.25, height: BRAKE_BOARD_HEIGHT_M },
    'oncoming',
    () => buildBrakeBoard(distance),
    { ...FULL, angles: 32 },
  );

const marshalPost = (signal: Parameters<typeof buildMarshalPost>[0]): PropSpec =>
  aligned(
    { length: MARSHAL_POST_WIDTH_M, width: MARSHAL_POST_DEPTH_M, height: MARSHAL_POST_HEIGHT_M },
    'oncoming',
    () => buildMarshalPost(signal),
    { ...FULL, angles: 32 },
  );

const startGantry = (lit: number, green = false): PropSpec =>
  aligned(
    { length: GANTRY_SPAN_M + 1.25, width: GANTRY_DEPTH_M, height: GANTRY_HEIGHT_M },
    'oncoming',
    () => buildStartGantry({ lit, green }),
    { outline: 'soft' },
  );

const bannerGantry = (id: string): PropSpec =>
  aligned(
    { length: GANTRY_SPAN_M + 1.25, width: GANTRY_DEPTH_M, height: GANTRY_HEIGHT_M },
    'oncoming',
    () => buildBannerGantry(sponsor(id)),
    { outline: 'soft' },
  );

const adBoard = (id: string | undefined): PropSpec =>
  aligned(
    { length: AD_BOARD_LENGTH_M, width: 0.375, height: AD_BOARD_HEIGHT_M },
    'track',
    () => buildAdBoard(sponsor(id ?? TITLE_SPONSOR)),
    { ...FULL, tiles: true },
  );

const grandstand = (lengthM: number, depthM: number, more: GrandstandOptions = {}): PropSpec => {
  const opts = { lengthM, depthM, ...more };
  return aligned(
    { length: lengthM, width: depthM, height: grandstandHeight(opts) },
    'track',
    () => buildGrandstand(opts),
    { tiles: true, angles: SMOOTH_TURN, outline: 'soft' },
  );
};

/** metres of a full-detail size given in voxels */
const m16 = (voxels: number): number => voxels / 16;

/** A single standing person, full detail. Sizes in voxels; `length` includes a flag held out to the side. */
const person = (length: number, width: number, height: number, build: () => Vox): PropSpec =>
  aligned({ length: m16(length), width: m16(width), height: m16(height) }, 'track', build, {
    ...FULL,
    angles: 32,
  });

const marshal = (pose: MarshalPose): PropSpec =>
  pose === 'watching'
    ? person(9, 6, PERSON_HEIGHT, () => buildMarshal(pose))
    : person(31, 6, PERSON_HEIGHT + 13, () => buildMarshal(pose));

/** A group of standing people; one of them holds a flag up, which sets the height. */
const spectators = (variant: number, length: number): PropSpec =>
  person(length, 16, PERSON_HEIGHT + 13, () => buildSpectators(variant));

/**
 * The running order on the big screens: the first five drivers whose codes the coarse pixel font can write,
 * each with the body colour of the car they race.
 */
const SCREEN_ROWS: readonly ScreenRow[] = DRIVERS.flatMap((d, i) => {
  const team = TEAMS[i % TEAMS.length];
  return team && /^[A-ZƏ]{3}$/.test(d.code) ? [{ code: d.code, colour: team.body }] : [];
}).slice(0, 5);

/** A pit building bay in a team's colours with its name on the fascia: the team's garage (two bays). */
const teamGarage = (team: number): PropSpec => {
  const t = TEAMS[team % TEAMS.length];
  const brand = t
    ? { text: t.name.toUpperCase(), ink: t.trim, field: t.body, stripe: t.accent }
    : brandOf(sponsor(TITLE_SPONSOR));
  return aligned(
    { length: PIT_MODULE_M, width: PIT_DEPTH_M, height: PIT_HEIGHT_M },
    'track',
    () => buildPitBuilding(brand, t?.body),
    // no outline: the bays join into one building without a dark line at every joint
    { tiles: true, angles: 32, outline: 'none' },
  );
};

export const PROP_SPECS: Readonly<Record<PropId, PropSpec>> = {
  maidenTower: aligned(
    { length: 26.625, width: 2 * MAIDEN_TOWER.radius, height: MAIDEN_TOWER.height },
    'none',
    buildMaidenTower,
    { angles: 16, grain: 0.05, origin: MAIDEN_TOWER.cylinderOffset },
  ),
  // the tower in two pieces: a round body that never turns with the view, and a slim buttress
  maidenTowerBody: round(
    MAIDEN_TOWER.height,
    MAIDEN_TOWER_PARTS.bodySize.across,
    buildMaidenTowerBody,
    { angles: 1, grain: 0.05 },
  ),
  maidenTowerButtress: aligned(
    {
      length: MAIDEN_TOWER_PARTS.buttressSize.length,
      width: MAIDEN_TOWER_PARTS.buttressSize.width,
      height: MAIDEN_TOWER.height,
    },
    'none',
    buildMaidenTowerButtress,
    { angles: 128, grain: 0.05 },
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
    { tiles: true, grain: 0.04, angles: SMOOTH_TURN },
  ),
  // one bay of the Double Gates (Qoşa Qala): two side by side make the gate
  cityGate: aligned(
    { length: GATE_BAY_M, width: GATE_THICKNESS_M, height: GATE_HEIGHT_M },
    'track',
    buildCityGate,
    { tiles: true, grain: 0.04, angles: SMOOTH_TURN },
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
    { length: 2 * LAMP_ARM_M + 0.5, width: 0.5625, height: LAMP_HEIGHT_M },
    'none',
    buildStreetLamp,
    { ...FULL, angles: 32 },
  ),
  brakeBoard200: brakeBoard(200),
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
  startGantryGreen: startGantry(0, true),
  adBoard0: adBoard(AD_SPONSORS[0]),
  adBoard1: adBoard(AD_SPONSORS[1]),
  adBoard2: adBoard(AD_SPONSORS[2]),
  grandstand: grandstand(GRANDSTAND_LENGTH_M, GRANDSTAND_DEPTH_M),
  grandstandRoof: grandstand(GRANDSTAND_LENGTH_M, GRANDSTAND_DEPTH_M, { roof: true }),
  // pine0 and pine1 are Eldar pines, pine2 an older stone (umbrella) pine
  pine0: round(10.75, 6.625, () => buildEldarPine(0)),
  pine1: round(12.625, 7.25, () => buildEldarPine(1)),
  pine2: round(10.25, 7, () => buildStonePine(2)),
  olive0: round(5.375, 4.5, () => buildOlive(0)),
  olive1: round(5.375, 4.375, () => buildOlive(1)),
  mulberry0: round(7.375, 7, () => buildMulberry(0)),
  mulberry1: round(6.875, 7.125, () => buildMulberry(1)),
  oleander0: round(2.25, 2.875, () => buildOleander(0), { angles: 8 }),
  oleander1: round(2.375, 3, () => buildOleander(1), { angles: 8 }),
  oleander2: round(2, 2.25, () => buildOleander(2), { angles: 8 }),
  fanPalm0: round(12.375, 5.5, () => buildFanPalm(0)),
  fanPalm1: round(12.125, 5.375, () => buildFanPalm(1)),
  adBarrierQigilcim: adBarrier('qigilcim'),
  adBarrierMesel: adBarrier('mesel'),
  adBarrierLeylek: adBarrier('leylek'),
  adBarrierUlaq: adBarrier('ulaq'),
  adBarrierArpali: adBarrier('arpali'),
  adBarrierQenaet: adBarrier('qenaet'),
  adBarrierKorpu: adBarrier('korpu'),
  adBarrierIzli: adBarrier('izli'),
  // the title sponsor owns the pit wall: two blocks carry its name between them
  adBarrierVaxtex: pitWall(0),
  adBarrierVaxtexB: pitWall(1),
  tecproBarrier: aligned(
    { length: 2 * ABSORBER_LENGTH_M, width: ABSORBER_WIDTH_M, height: ABSORBER_HEIGHT_M },
    'track',
    buildAbsorberBarrier,
    { ...FULL, tiles: true },
  ),
  grandstandCrowd: grandstand(CROWD_STAND_LENGTH_M, CROWD_STAND_DEPTH_M, { fill: 0.95, seed: 211 }),
  marshal0: marshal('watching'),
  marshal1: marshal('yellowFlag'),
  marshal2: marshal('greenFlag'),
  photographer: person(9, 14, PERSON_HEIGHT, buildPhotographer),
  crowd0: spectators(0, 28),
  crowd1: spectators(1, 26),
  crowd2: spectators(2, 34),
  bigScreen: aligned(
    { length: SCREEN_WIDTH_M + 1.25, width: SCREEN_TOWER_DEPTH_M, height: SCREEN_TOWER_HEIGHT_M },
    'track',
    () => buildBigScreen(SCREEN_ROWS),
    { angles: 32, outline: 'soft' },
  ),
  bannerGantryZogal: bannerGantry('zogal'),
  bannerGantryKismis: bannerGantry('kismis'),
  bannerGantryCiskin: bannerGantry('ciskin'),
  pitBuilding: aligned(
    { length: PIT_MODULE_M, width: PIT_DEPTH_M, height: PIT_HEIGHT_M },
    'track',
    () => buildPitBuilding(brandOf(sponsor(TITLE_SPONSOR))),
    { tiles: true, angles: 32, outline: 'none' },
  ),
  pitGarage0: teamGarage(0),
  pitGarage1: teamGarage(1),
  pitGarage2: teamGarage(2),
  pitGarage3: teamGarage(3),
  pitGarage4: teamGarage(4),
  pitGarage5: teamGarage(5),
  pitGarage6: teamGarage(6),
  pitGarage7: teamGarage(7),
  pitGarage8: teamGarage(8),
  pitGarage9: teamGarage(9),
  tent: aligned(
    { length: TENT_SIZE_M, width: TENT_SIZE_M, height: TENT_HEIGHT_M },
    'track',
    buildTent,
    { angles: 32 },
  ),
  parasol: round(PARASOL_HEIGHT_M, PARASOL_DIAMETER_M, buildParasol, { ...FULL, grain: 0 }),
};

export function isPropId(value: string): value is PropId {
  return (PROP_IDS as readonly string[]).includes(value);
}

/** Size of a built volume in metres, for checking a spec against its model. */
export function voxSizeMetres(
  v: Vox,
  scale: PropScale = 2,
): { length: number; width: number; height: number } {
  const m = scale / PX_PER_M;
  return { length: v.sx * m, width: v.sy * m, height: v.filledHeight() * m };
}
