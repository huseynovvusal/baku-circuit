import { shade, type Rgb } from '@/core/color';
import { mulberry32, type Rng } from '@/core/rng';
import { Vox, VoxKind } from '@/voxel/Vox';

/**
 * People at full detail (16 voxels per metre): an adult is 28 voxels (1.75 m) tall, 7 wide across the arms
 * and 4 deep. Everybody faces +y. Models with one person are centred on that person; a group is centred on
 * the group.
 */

export const PERSON_HEIGHT = 28;
/** voxels across the shoulders and arms */
export const PERSON_WIDTH = 7;

export type HeadWear = 'hair' | 'cap' | 'hat' | 'helmet' | 'scarf';

export interface Outfit {
  readonly legs: Rgb;
  readonly top: Rgb;
  readonly skin: Rgb;
  /** hair, or the colour of the cap, hat or helmet */
  readonly head: Rgb;
  readonly wear: HeadWear;
  /** shorts: the lower legs are bare */
  readonly shorts?: boolean;
  /** short sleeves: the forearms are bare */
  readonly shortSleeves?: boolean;
  /** a vest or tabard worn over the top */
  readonly bib?: Rgb;
  /** reflective bands round arms and legs (marshals) */
  readonly bands?: Rgb;
  readonly shoes?: Rgb;
}

export type Arm = 'left' | 'right';

const SHOE: Rgb = 0x1e1e24;
const ORANGE: Rgb = 0xf07a1c;
const ORANGE_DARK: Rgb = 0xdb6a12;
const WHITE: Rgb = 0xf2f0e6;
const SILVER: Rgb = 0xd8dde3;

export const MARSHAL_OUTFIT: Outfit = {
  legs: ORANGE_DARK,
  top: ORANGE,
  skin: 0xd9a47c,
  head: WHITE,
  wear: 'cap',
  bands: SILVER,
  shoes: 0x2a2a30,
};

/**
 * A standing adult, feet at level z. The body takes x..x+4 and y..y+3, the arms x-1 and x+5. A raised arm
 * goes straight up to level z+33 with the hand on top; the hand is returned so something can be put in it.
 */
export function standingFigure(
  v: Vox,
  x: number,
  y: number,
  z: number,
  o: Outfit,
  raised?: Arm,
): { x: number; z: number } {
  const lower = o.shorts ? o.skin : o.legs;
  // legs, a gap between them below the hips, shoes that stick out in front
  for (const lx of [x, x + 3]) {
    v.box(lx, y, z, lx + 2, y + 3, z + 7, lower);
    v.box(lx, y, z + 7, lx + 2, y + 3, z + 13, o.legs);
    v.box(lx, y, z, lx + 2, y + 4, z + 1, o.shoes ?? SHOE);
    if (o.bands) v.box(lx, y, z + 4, lx + 2, y + 3, z + 5, o.bands);
  }
  v.box(x + 2, y, z + 11, x + 3, y + 3, z + 13, o.legs);
  // torso, belt line, vest
  v.box(x, y, z + 13, x + 5, y + 3, z + 22, o.top);
  v.box(x, y, z + 13, x + 5, y + 3, z + 14, shade(o.legs, 0.85));
  if (o.bib !== undefined) {
    v.box(x, y, z + 14, x + 5, y + 3, z + 21, o.bib);
    v.box(x + 1, y + 2, z + 20, x + 4, y + 3, z + 22, o.top);
  }
  if (o.bands) v.box(x, y, z + 16, x + 5, y + 3, z + 17, o.bands);
  let hand = { x: x + 2, z: z + 28 };
  for (const [side, ax] of [
    ['left', x - 1],
    ['right', x + 5],
  ] as const) {
    if (side === raised) {
      v.box(ax, y + 1, z + 19, ax + 1, y + 3, z + 31, o.top);
      if (o.shortSleeves) v.box(ax, y + 1, z + 24, ax + 1, y + 3, z + 31, o.skin);
      v.box(ax, y + 1, z + 31, ax + 1, y + 3, z + 33, o.skin);
      hand = { x: ax, z: z + 32 };
    } else {
      v.box(ax, y, z + 13, ax + 1, y + 3, z + 22, o.top);
      if (o.shortSleeves) v.box(ax, y, z + 13, ax + 1, y + 3, z + 18, o.skin);
      if (o.bands) v.box(ax, y, z + 17, ax + 1, y + 3, z + 18, o.bands);
      v.box(ax, y, z + 11, ax + 1, y + 3, z + 13, o.skin);
    }
  }
  head(v, x + 1, y, z + 22, o);
  return hand;
}

/** Neck, face and whatever is worn on the head; the head takes x..x+2, level z up to z+6. */
function head(v: Vox, x: number, y: number, z: number, o: Outfit): void {
  v.box(x + 1, y + 1, z, x + 2, y + 2, z + 1, o.skin);
  v.box(x, y, z + 1, x + 3, y + 3, z + 5, o.skin);
  switch (o.wear) {
    case 'hair':
      v.box(x, y, z + 2, x + 3, y + 1, z + 5, o.head);
      v.box(x, y, z + 5, x + 3, y + 3, z + 6, o.head);
      break;
    case 'scarf':
      v.box(x, y, z + 1, x + 3, y + 2, z + 6, o.head);
      v.box(x, y + 2, z + 4, x + 3, y + 3, z + 6, o.head);
      break;
    case 'cap':
      v.box(x, y, z + 4, x + 3, y + 3, z + 6, o.head);
      v.box(x, y + 3, z + 4, x + 3, y + 5, z + 5, o.head);
      break;
    case 'hat':
      v.box(x - 1, y - 1, z + 4, x + 4, y + 4, z + 5, o.head);
      v.box(x, y, z + 5, x + 3, y + 3, z + 6, o.head);
      break;
    case 'helmet':
      v.box(x, y, z + 3, x + 3, y + 3, z + 6, o.head);
      v.box(x, y + 2, z + 3, x + 3, y + 3, z + 4, 0x30343c);
      break;
  }
}

/**
 * A flag on a short stick held in a raised hand: the cloth hangs in the plane the person faces. It is two
 * voxels thick: a single layer drops out of the squashed view.
 */
function flag(
  v: Vox,
  hand: { x: number; z: number },
  y: number,
  stripes: readonly Rgb[],
  dir: 1 | -1,
): void {
  v.box(hand.x, y + 1, hand.z - 2, hand.x + 1, y + 3, hand.z + 9, WHITE);
  const w = 11;
  const h = 8;
  const x0 = dir > 0 ? hand.x + 1 : hand.x - w;
  const band = h / stripes.length;
  v.box(
    x0,
    y + 1,
    hand.z + 9 - h,
    x0 + w,
    y + 3,
    hand.z + 9,
    (_x, _y, zz) => stripes[Math.floor((hand.z + 8 - zz) / band)] ?? WHITE,
    VoxKind.Flat,
  );
}

export type MarshalPose = 'watching' | 'yellowFlag' | 'greenFlag';

const FLAG_COLOUR: Readonly<Record<Exclude<MarshalPose, 'watching'>, Rgb>> = {
  yellowFlag: 0xffd21f,
  greenFlag: 0x2fbf5a,
};

/** A track marshal in orange overalls with reflective bands and a white cap, with or without a flag. */
export function buildMarshal(pose: MarshalPose = 'watching'): Vox {
  if (pose === 'watching') {
    const alone = new Vox(9, 6, PERSON_HEIGHT);
    standingFigure(alone, 2, 1, 0, MARSHAL_OUTFIT);
    return alone;
  }
  // wide enough for the flag on either side, so the marshal stays on the model centre
  const v = new Vox(31, 6, PERSON_HEIGHT + 14);
  const x = 13;
  const arm: Arm = pose === 'yellowFlag' ? 'right' : 'left';
  const hand = standingFigure(v, x, 1, 0, MARSHAL_OUTFIT, arm);
  flag(v, hand, 1, [FLAG_COLOUR[pose]], arm === 'right' ? 1 : -1);
  return v;
}

/**
 * A trackside photographer: dark clothes, a bright numbered tabard, a camera with a long pale lens held at
 * the eye and a monopod down to the ground.
 */
export function buildPhotographer(): Vox {
  const v = new Vox(9, 14, PERSON_HEIGHT);
  const y = 3;
  standingFigure(v, 2, y, 0, {
    legs: 0x2e3138,
    top: 0x3c414d,
    skin: 0xd9a47c,
    head: 0x23262e,
    wear: 'cap',
    bib: 0x3fd0b8,
  });
  // forearms come forward to hold the camera
  v.box(1, y + 3, 19, 2, y + 6, 21, 0x3c414d).box(7, y + 3, 19, 8, y + 6, 21, 0x3c414d);
  v.box(2, y + 3, 21, 7, y + 6, 26, SHOE);
  v.box(3, y + 6, 22, 6, y + 11, 25, 0xe2ddcf);
  v.box(3, y + 10, 22, 6, y + 11, 25, SHOE);
  // monopod under the lens
  v.box(4, y + 8, 0, 5, y + 9, 22, 0x2a2a30);
  // tabard number
  v.box(3, y + 2, 16, 4, y + 3, 19, SHOE);
  return v;
}

const TOPS: readonly Rgb[] = [
  0xd8342b, 0xf2f0e6, 0x2456c9, 0xf2c230, 0x2f9b4f, 0x23262e, 0xe8762c, 0x12a5c8, 0x8a8f98,
  0xf2f0e6, 0xd8342b, 0x7a1f3d, 0xe58fb0, 0x6fb2e8,
];
const LEGS: readonly Rgb[] = [0x2c3a5c, 0x23262e, 0x5a6478, 0x8a7a5e, 0x3a3f4a, 0xd8d2c0, 0x4a6a8f];
const SKINS: readonly Rgb[] = [0xe0b08a, 0xc98f66, 0xf0c8a0, 0x9a6a48, 0xd9a47c];
const HAIRS: readonly Rgb[] = [0x2a2018, 0x4a3524, 0x1b1b20, 0x8a6a3c, 0xb9b4a8, 0x2a2018];
const CAPS: readonly Rgb[] = [0xf2f0e6, 0xd8342b, 0xf2f0e6, 0xd8342b, 0x1c2a52, 0xf2c230, 0x23262e];
const HATS: readonly Rgb[] = [0xf2f0e6, 0xe8dcb8, 0xf2f0e6];
const SCARVES: readonly Rgb[] = [0x7a1f3d, 0x2c3a5c, 0xe8dcb8];

const pick = (list: readonly Rgb[], rnd: Rng): Rgb => list[Math.floor(rnd() * list.length)] ?? 0;

/** Clothes of a random spectator: summer clothes, about half with a cap or a sun hat. */
export function spectatorOutfit(rnd: Rng): Outfit {
  const r = rnd();
  const wear: HeadWear = r < 0.35 ? 'cap' : r < 0.5 ? 'hat' : r < 0.56 ? 'scarf' : 'hair';
  const colours = { cap: CAPS, hat: HATS, scarf: SCARVES, hair: HAIRS, helmet: CAPS }[wear];
  const top = pick(TOPS, rnd);
  return {
    legs: pick(LEGS, rnd),
    top,
    skin: pick(SKINS, rnd),
    head: pick(colours, rnd),
    wear,
    shorts: rnd() < 0.3,
    shortSleeves: rnd() < 0.6,
    // a few wear a jacket over a light shirt
    bib: rnd() < 0.12 ? shade(top, 0.6) : undefined,
  };
}

/** The Azerbaijani flag as three stripes (blue, red, green); the crescent is too small to show. */
const NATIONAL_FLAG: readonly Rgb[] = [0x00b5e2, 0xef3340, 0x509e2f];

/** Where the people of each group stand, in voxels: [x, y]. */
const GROUPS: readonly (readonly (readonly [number, number])[])[] = [
  [
    [2, 5],
    [11, 3],
    [20, 6],
  ],
  [
    [2, 9],
    [10, 10],
    [18, 9],
    [6, 2],
    [14, 3],
  ],
  [
    [2, 8],
    [10, 9],
    [18, 8],
    [26, 9],
    [14, 2],
    [22, 1],
  ],
];

/** A small group of standing spectators: 3, 5 or 6 people. One of them waves a flag. */
export function buildSpectators(variant: number): Vox {
  const spots = GROUPS[variant % GROUPS.length] ?? [];
  const rnd = mulberry32(7703 + variant * 37);
  const width = Math.max(...spots.map(([x]) => x)) + 8;
  const v = new Vox(width, 16, PERSON_HEIGHT + 14);
  const waving = Math.floor(rnd() * spots.length);
  // back row first, so the front row is drawn over it where they touch
  spots.forEach(([x, y], i) => {
    const raised: Arm | undefined = i === waving ? (x < width / 2 ? 'right' : 'left') : undefined;
    const hand = standingFigure(v, x + 1, y, 0, spectatorOutfit(rnd), raised);
    if (raised) flag(v, hand, y, NATIONAL_FLAG, raised === 'right' ? 1 : -1);
  });
  return v;
}
