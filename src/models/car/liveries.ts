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
  /** main colour: sidepods, survival cell, the back of the nose, the first front wing flap */
  readonly body: Rgb;
  /** second colour: engine cover, front of the nose, rear wing flap and endplates, front wing flaps */
  readonly trim: Rgb;
  /** sharp details: fin line, front wing endplates, rear endplate tops, the race number on the nose */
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
 * Every scheme comes from the team's namesake, not from any real grid: deep, slightly muted, matte, two body
 * colours and one sharp accent, with a lot of bare carbon (floor, wing elements, halo, nose tip) left black.
 * The ten body colours are spread over the colour wheel so that each car reads at race-camera zoom, and the
 * tests keep them apart from each other and from a list of real team palettes.
 */
export const TEAMS: readonly Team[] = [
  {
    // Alov, the flame: ember maroon, a flame-orange spine, yellow tips like the top of a fire
    name: 'Alov',
    body: 0x9a1b2f,
    trim: 0xff7a1a,
    accent: 0xffd23a,
    drivers: [
      [61, 0x3fd3e6, WHITE],
      [7, 0xb4ec3a, 0x1a1b20],
    ],
  },
  {
    // Qobustan, the rock carvings: warm limestone, a rust-red spine, the yellow ochre of old rock paint
    name: 'Qobustan',
    body: 0x9b9083,
    trim: 0x8e3220,
    accent: 0xf0b43c,
    drivers: [
      [40, 0x2f6bea, WHITE],
      [18, 0xffd83a, 0x1a1b20],
    ],
  },
  {
    // Naftalan, the healing oil: crude black, a copper spine like oil in the light, violet sheen on the tips
    name: 'Naftalan',
    body: 0x17161b,
    trim: 0xd4692c,
    accent: 0x9a7bff,
    drivers: [
      [36, 0xffe14d, 0x1a1b20],
      [21, 0x3fe0a0, 0x1a1b20],
    ],
  },
  {
    // Şirvan, steppe and carpets: dry-grass olive, an ivory spine like a carpet ground, madder-red details
    name: 'Şirvan',
    body: 0xa8b03a,
    trim: 0xece2c6,
    accent: 0xc42a3c,
    drivers: [
      [41, 0xe63c8c, WHITE],
      [81, 0x2fb5ff, WHITE],
    ],
  },
  {
    // Xəzər, the Caspian: deep sea teal, a sea-foam spine, coral details
    name: 'Xəzər',
    body: 0x10889a,
    trim: 0xa8ead8,
    accent: 0xff6a55,
    drivers: [
      [33, 0xffb52e, 0x1c2b5e],
      [60, 0xff5fa8, WHITE],
    ],
  },
  {
    // Abşeron, beaches and saffron: pale sand, a turquoise sea spine, saffron-red details
    name: 'Abşeron',
    body: 0xf0c98c,
    trim: 0x14918c,
    accent: 0xd8431f,
    drivers: [
      [13, 0xe8303a, WHITE],
      [78, 0x9b5cf0, WHITE],
    ],
  },
  {
    // Qəbələ, the mountains: snow white, a dusk-violet spine, spruce-green details
    name: 'Qəbələ',
    body: 0xf0f0f2,
    trim: 0x5c3a8a,
    accent: 0x2e9a5c,
    drivers: [
      [11, 0xff8a1f, 0x1a1b20],
      [34, 0x1fd1a0, 0x1a1b20],
    ],
  },
  {
    // Lənkəran, tea and citrus: tea-leaf green, a tangerine spine, cream details
    name: 'Lənkəran',
    body: 0x45ad3c,
    trim: 0xf28c28,
    accent: 0xfff4d6,
    drivers: [
      [32, 0xc23cf0, WHITE],
      [5, 0x3a8cff, WHITE],
    ],
  },
  {
    // Gəncə, the Bottle House: rose-pink walls, a bottle-glass green spine, pale glass-aqua details
    name: 'Gəncə',
    body: 0xd63384,
    trim: 0x14402e,
    accent: 0x8fe3e0,
    drivers: [
      [72, 0xfff06a, 0x1a1b20],
      [50, 0x7cff5a, 0x1a1b20],
    ],
  },
  {
    // Şuşa, the xarı bülbül flower: velvet violet petals, a chartreuse spine like its stem, white details
    name: 'Şuşa',
    body: 0x7a46c0,
    trim: 0xc6dc3a,
    accent: 0xf3eef6,
    drivers: [
      [3, 0xff6a3a, 0x1a1b20],
      [14, 0x22c0c8, 0x1a1b20],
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
