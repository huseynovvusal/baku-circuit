import { TEAM_SPONSORS, type TeamSponsors } from '@/brands/placement';
import type { Rgb } from '@/core/color';

/**
 * One car's paint. All teams, numbers and colours in the game are invented.
 * At most two body colours (body, trim) and one accent per team, plus bare carbon.
 */
export interface Livery {
  readonly team: string;
  /** race number, 1..99 */
  readonly number: number;
  /** main colour: sidepods, nose, survival cell, wing main planes */
  readonly body: Rgb;
  /** second colour: engine cover spine, rear wing flap, front wing flaps */
  readonly trim: Rgb;
  /** small details: nose tip, fin line, endplate tops, the race number */
  readonly accent: Rgb;
  /** the driver's helmet and the stripe over its crown */
  readonly helmet: Rgb;
  readonly helmetStripe: Rgb;
  /** colour of the camera pod on the airbox: black for a team's first car, yellow for its second */
  readonly camera: Rgb;
  /** the team's sponsors (ids): title, second, third; see decals.ts for where each goes */
  readonly sponsors: TeamSponsors;
}

interface Team {
  readonly name: string;
  readonly body: Rgb;
  readonly trim: Rgb;
  readonly accent: Rgb;
  /** the two drivers: race number, helmet, helmet stripe */
  readonly drivers: readonly [Driver, Driver];
}

type Driver = readonly [number: number, helmet: Rgb, stripe: Rgb];

const WHITE = 0xf2f0e8;
/** a team without a deal: no decals */
const NO_SPONSORS: TeamSponsors = ['', '', ''];
const CAMERA_FIRST = 0x1a1b20;
const CAMERA_SECOND = 0xf5d22c;

/*
 * Paint after the colour families of a modern grid: deep, slightly muted, matte, two body colours and one
 * sharp accent, with a lot of bare carbon (floor, wing elements, halo, nose tip) left black. No team copies a
 * real livery: the split between body and trim and where the accent goes are all different.
 */
export const TEAMS: readonly Team[] = [
  {
    // deep rosso, a white spine, gold details
    name: 'Alov',
    body: 0xb3191f,
    trim: 0xeeece6,
    accent: 0xe8b321,
    drivers: [
      [61, 0xffd83a, 0x1f2a6e],
      [7, 0x3fd3e6, WHITE],
    ],
  },
  {
    // papaya over a dark navy spine
    name: 'Qobustan',
    body: 0xe8761e,
    trim: 0x182447,
    accent: 0xf2efe6,
    drivers: [
      [40, 0xf6f4ec, 0x45237a],
      [18, 0xb4ec3a, 0x1a1b20],
    ],
  },
  {
    // silver with a black spine and teal details
    name: 'Naftalan',
    body: 0xa7abb3,
    trim: 0x18191d,
    accent: 0x1fb5a2,
    drivers: [
      [36, 0xe8303a, WHITE],
      [21, 0x2f6bea, WHITE],
    ],
  },
  {
    // deep racing green, a pale spine, lime details
    name: 'Şirvan',
    body: 0x005c38,
    trim: 0xd8dbcf,
    accent: 0xb4e02a,
    drivers: [
      [41, 0xff8a1f, WHITE],
      [81, 0xff5fa8, WHITE],
    ],
  },
  {
    // dark navy with a red spine and yellow details
    name: 'Xəzər',
    body: 0x0f1b74,
    trim: 0xc4202c,
    accent: 0xf0c020,
    drivers: [
      [33, 0xffb52e, 0x1c2b5e],
      [60, 0x3fe0a0, WHITE],
    ],
  },
  {
    // white with a black spine, red details
    name: 'Abşeron',
    body: 0xeceae4,
    trim: 0x18191d,
    accent: 0xc8262b,
    drivers: [
      [13, 0x1fd1a0, 0x1a1b20],
      [78, 0xe63c8c, WHITE],
    ],
  },
  {
    // pink with a French blue spine
    name: 'Qəbələ',
    body: 0xe0629f,
    trim: 0x2257b5,
    accent: 0xf0eee8,
    drivers: [
      [11, 0x7cff5a, 0x1a1b20],
      [34, 0xffe14d, 0x2257b5],
    ],
  },
  {
    // cyan with a royal navy spine
    name: 'Lənkəran',
    body: 0x22c0c8,
    trim: 0x14286e,
    accent: 0xf3eef2,
    drivers: [
      [32, 0xffd23a, 0xe33d8d],
      [5, 0xff6a3a, WHITE],
    ],
  },
  {
    // black with a neon green spine
    name: 'Gəncə',
    body: 0x131417,
    trim: 0x52e33c,
    accent: 0xe8e8e0,
    drivers: [
      [72, 0xc23cf0, WHITE],
      [50, 0xff8f6a, WHITE],
    ],
  },
  {
    // royal blue with a white spine, red details
    name: 'Şuşa',
    body: 0x2a63c4,
    trim: 0xeeeeea,
    accent: 0xd2303a,
    drivers: [
      [3, 0xff9a3a, 0x1a1b20],
      [14, 0xff3d6e, WHITE],
    ],
  },
];

function livery(t: Team, seat: 0 | 1): Livery {
  const [number, helmet, helmetStripe] = t.drivers[seat];
  return {
    team: t.name,
    number,
    body: t.body,
    trim: t.trim,
    accent: t.accent,
    helmet,
    helmetStripe,
    camera: seat === 0 ? CAMERA_FIRST : CAMERA_SECOND,
    sponsors: TEAM_SPONSORS[t.name] ?? NO_SPONSORS,
  };
}

/**
 * Twenty cars, ten teams. The first ten entries are each team's first car and the last ten their second, so a
 * field of ten already shows every team once.
 */
export const LIVERIES: readonly Livery[] = [
  ...TEAMS.map((t) => livery(t, 0)),
  ...TEAMS.map((t) => livery(t, 1)),
];
