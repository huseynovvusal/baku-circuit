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
const CAMERA_FIRST = 0x1a1b20;
const CAMERA_SECOND = 0xf5d22c;

export const TEAMS: readonly Team[] = [
  {
    name: 'Alov',
    body: 0xd7262e,
    trim: 0xf1efe8,
    accent: 0xf2c12e,
    drivers: [
      [5, 0xffd83a, 0x1f2a6e],
      [8, 0x3fd3e6, WHITE],
    ],
  },
  {
    name: 'Qobustan',
    body: 0xf07a1c,
    trim: 0x45237a,
    accent: WHITE,
    drivers: [
      [11, 0xf6f4ec, 0x45237a],
      [27, 0xb4ec3a, 0x1a1b20],
    ],
  },
  {
    name: 'Naftalan',
    body: 0xf3cd2b,
    trim: 0x202128,
    accent: 0xd7262e,
    drivers: [
      [3, 0xe8303a, WHITE],
      [33, 0x2f6bea, WHITE],
    ],
  },
  {
    name: 'Şirvan',
    body: 0x1f9e4c,
    trim: 0xeef3e8,
    accent: 0xf2c12e,
    drivers: [
      [9, 0xff8a1f, WHITE],
      [19, 0xff5fa8, WHITE],
    ],
  },
  {
    name: 'Xəzər',
    body: 0x16b3c4,
    trim: 0x1c2b5e,
    accent: WHITE,
    drivers: [
      [2, 0xffb52e, 0x1c2b5e],
      [12, 0xff4f5a, WHITE],
    ],
  },
  {
    name: 'Abşeron',
    body: 0xf0efe9,
    trim: 0x2552d0,
    accent: 0xe2322e,
    drivers: [
      [7, 0x1fd1a0, 0x1a1b20],
      [70, 0xe63c8c, WHITE],
    ],
  },
  {
    name: 'Qəbələ',
    body: 0x7b40d2,
    trim: 0xf2c12e,
    accent: WHITE,
    drivers: [
      [4, 0x7cff5a, 0x1a1b20],
      [40, 0xc9ced8, 0xf2c12e],
    ],
  },
  {
    name: 'Lənkəran',
    body: 0xe33d8d,
    trim: 0xf3eef2,
    accent: 0x2ccbe0,
    drivers: [
      [6, 0xffe14d, 0xe33d8d],
      [60, 0x8ef04a, WHITE],
    ],
  },
  {
    name: 'Gəncə',
    body: 0x9ad62a,
    trim: 0x124a32,
    accent: WHITE,
    drivers: [
      [10, 0xc23cf0, WHITE],
      [21, 0xff6a3a, WHITE],
    ],
  },
  {
    name: 'Şuşa',
    body: 0x3d8bff,
    trim: 0xf2f0e8,
    accent: 0xf2c12e,
    drivers: [
      [13, 0xff9a3a, 0x1a1b20],
      [31, 0xff3d6e, WHITE],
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
