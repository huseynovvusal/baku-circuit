import type { Rgb } from '@/core/color';
import { mulberry32, type Rng } from '@/core/rng';
import { Vox, VoxKind } from '@/voxel/Vox';

/**
 * People at real size: an adult is 14 voxels (1.75 m) tall, 5 wide with the arms and 2 deep. Everybody faces
 * +y. Figures are flat-lit: at this size shaded sides only make the front of a person look dirty. Models with one person are centred on that person; a group is centred on the group.
 */

export const PERSON_HEIGHT = 14;

export interface Outfit {
  readonly legs: Rgb;
  readonly top: Rgb;
  readonly skin: Rgb;
  /** hair, cap or helmet */
  readonly head: Rgb;
  /** a peak on the cap, pointing forwards */
  readonly peak?: boolean;
  /** a vest worn over the top */
  readonly bib?: Rgb;
}

export type Arm = 'left' | 'right';

const SHOE: Rgb = 0x1b1b20;
const ORANGE: Rgb = 0xf07a1c;
const ORANGE_DARK: Rgb = 0xd4640f;
const WHITE: Rgb = 0xf2f0e6;

export const MARSHAL_OUTFIT: Outfit = {
  legs: ORANGE_DARK,
  top: ORANGE,
  skin: 0xd9a47c,
  head: WHITE,
};

/** A standing adult. The body takes x..x+2, the arms x-1 and x+3, the feet stand at level z. */
export function standingFigure(
  v: Vox,
  x: number,
  y: number,
  z: number,
  o: Outfit,
  raised?: Arm,
): void {
  v.box(x, y, z, x + 3, y + 2, z + 6, o.legs, VoxKind.Flat);
  v.box(x, y, z, x + 3, y + 2, z + 1, SHOE, VoxKind.Flat);
  v.cut(x + 1, y, z, x + 2, y + 2, z + 3);
  v.box(x, y, z + 6, x + 3, y + 2, z + 11, o.top, VoxKind.Flat);
  if (o.bib !== undefined) v.box(x, y, z + 7, x + 3, y + 2, z + 10, o.bib, VoxKind.Flat);
  for (const [side, ax] of [
    ['left', x - 1],
    ['right', x + 3],
  ] as const) {
    if (side === raised) {
      v.box(ax, y, z + 10, ax + 1, y + 2, z + 15, o.top, VoxKind.Flat);
      v.box(ax, y, z + 15, ax + 1, y + 2, z + 16, o.skin, VoxKind.Flat);
    } else {
      v.box(ax, y, z + 7, ax + 1, y + 2, z + 11, o.top, VoxKind.Flat);
      v.box(ax, y, z + 6, ax + 1, y + 2, z + 7, o.skin, VoxKind.Flat);
    }
  }
  // head: face to the front, hair or helmet over the back and the top
  v.box(x, y, z + 11, x + 3, y + 2, z + 13, o.skin, VoxKind.Flat);
  v.box(x, y, z + 12, x + 3, y + 1, z + 13, o.head, VoxKind.Flat);
  v.box(x, y, z + 13, x + 3, y + 2, z + PERSON_HEIGHT, o.head, VoxKind.Flat);
  if (o.peak) v.box(x, y + 2, z + 13, x + 3, y + 3, z + PERSON_HEIGHT, o.head, VoxKind.Flat);
}

/** A flag on a short stick held in a raised hand: the cloth hangs in the plane the person faces. */
function flag(v: Vox, handX: number, y: number, z: number, cloth: Rgb, dir: 1 | -1): void {
  v.box(handX, y, z, handX + 1, y + 2, z + 7, WHITE, VoxKind.Flat);
  const x0 = dir > 0 ? handX + 1 : handX - 6;
  v.box(x0, y, z + 2, x0 + 6, y + 2, z + 7, cloth, VoxKind.Flat);
}

export type MarshalPose = 'watching' | 'yellowFlag' | 'greenFlag';

const FLAG_COLOUR: Readonly<Record<Exclude<MarshalPose, 'watching'>, Rgb>> = {
  yellowFlag: 0xffd21f,
  greenFlag: 0x2fbf5a,
};

/** A track marshal in orange overalls and a white helmet, with or without a flag. */
export function buildMarshal(pose: MarshalPose = 'watching'): Vox {
  if (pose === 'watching') {
    const alone = new Vox(7, 4, PERSON_HEIGHT);
    standingFigure(alone, 2, 1, 0, MARSHAL_OUTFIT);
    return alone;
  }
  // wide enough for the flag on either side, so the marshal stays on the model centre
  const v = new Vox(19, 4, PERSON_HEIGHT + 9);
  const x = 8;
  const arm: Arm = pose === 'yellowFlag' ? 'right' : 'left';
  standingFigure(v, x, 1, 0, MARSHAL_OUTFIT, arm);
  flag(v, arm === 'right' ? x + 3 : x - 1, 1, 16, FLAG_COLOUR[pose], arm === 'right' ? 1 : -1);
  return v;
}

/** A trackside photographer: dark clothes, a numbered bib, a camera with a long pale lens at the eye. */
export function buildPhotographer(): Vox {
  const v = new Vox(7, 10, PERSON_HEIGHT);
  const y = 4;
  standingFigure(v, 2, y, 0, {
    legs: 0x2e3138,
    top: 0x5a6070,
    skin: 0xd9a47c,
    head: 0x23262e,
    bib: 0x3fd0b8,
  });
  // both hands hold the camera in front of the face
  v.box(1, y + 1, 9, 2, y + 3, 11, 0x4a4f58).box(5, y + 1, 9, 6, y + 3, 11, 0x4a4f58);
  v.box(2, y + 2, 10, 5, y + 3, 13, SHOE);
  v.box(3, y + 3, 11, 4, y + 6, 12, 0xd8d4c8);
  v.box(3, y + 5, 11, 4, y + 6, 12, SHOE);
  v.box(3, y + 1, 8, 4, y + 2, 9, WHITE);
  return v;
}

const TOPS: readonly Rgb[] = [
  0xd8342b, 0xf2f0e6, 0x2456c9, 0xf2c230, 0x2f9b4f, 0x23262e, 0xe8762c, 0x12a5c8, 0x8a8f98,
  0xf2f0e6, 0xd8342b, 0x7a1f3d,
];
const LEGS: readonly Rgb[] = [0x2c3a5c, 0x23262e, 0x5a6478, 0x8a7a5e, 0x3a3f4a];
const SKINS: readonly Rgb[] = [0xe0b08a, 0xc98f66, 0xf0c8a0, 0x9a6a48];
const HAIRS: readonly Rgb[] = [0x2a2018, 0x4a3524, 0x1b1b20, 0x8a6a3c, 0xb9b4a8];
const CAPS: readonly Rgb[] = [0xf2f0e6, 0xd8342b, 0xf2f0e6, 0xd8342b, 0x1c2a52, 0xf2c230, 0x23262e];

const pick = (list: readonly Rgb[], rnd: Rng): Rgb => list[Math.floor(rnd() * list.length)] ?? 0;

/** Clothes of a random spectator. About half of them wear a cap, mostly white or red. */
export function spectatorOutfit(rnd: Rng): Outfit {
  const capped = rnd() < 0.5;
  return {
    legs: pick(LEGS, rnd),
    top: pick(TOPS, rnd),
    skin: pick(SKINS, rnd),
    head: capped ? pick(CAPS, rnd) : pick(HAIRS, rnd),
    peak: capped,
  };
}

/** Where the people of each group stand, in voxels: [x, y]. */
const GROUPS: readonly (readonly (readonly [number, number])[])[] = [
  [
    [2, 3],
    [8, 2],
    [14, 4],
  ],
  [
    [2, 6],
    [8, 7],
    [14, 6],
    [5, 1],
    [11, 2],
  ],
  [
    [2, 5],
    [8, 6],
    [14, 5],
    [20, 6],
    [11, 1],
    [17, 0],
  ],
];

/** A small group of standing spectators: 3, 5 or 6 people. One of them waves. */
export function buildSpectators(variant: number): Vox {
  const spots = GROUPS[variant % GROUPS.length] ?? [];
  const rnd = mulberry32(7703 + variant * 37);
  const width = Math.max(...spots.map(([x]) => x)) + 5;
  const v = new Vox(width, 11, PERSON_HEIGHT + 2);
  const waving = Math.floor(rnd() * spots.length);
  spots.forEach(([x, y], i) => {
    standingFigure(v, x, y, 0, spectatorOutfit(rnd), i === waving ? 'right' : undefined);
  });
  return v;
}
