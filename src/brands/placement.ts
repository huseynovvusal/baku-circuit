/**
 * Who advertises where, after the way a real street round sells its space: a few big brands own the
 * perimeter banners in long runs, three more own the gantries over the straights, one title sponsor (the
 * official timekeeper) owns the start gantry, the pit wall and the pit building, and every team carries a
 * title sponsor and two smaller ones. Sponsor ids are those of SPONSORS (brands.ts).
 *
 * Memory: every sponsor on the perimeter is one baked barrier model (about 5 MB with its 64 view angles), every
 * gantry sponsor one gantry model (about 15 MB). The lists are kept short for that reason; the other sponsors
 * appear on the cars, which cost nothing extra.
 */

/** The perimeter banners, in the order the dressing's sponsor index counts them. */
export const PERIMETER_SPONSORS = [
  'buynuz',
  'ilbiz',
  'emir',
  'dehliz',
  'heykel',
  'sandiq',
  'alofon',
  'pirallahi',
] as const;

/** The official timekeeper: start gantry, pit wall banners, pit building fascia. */
export const TITLE_SPONSOR = 'vaxtex';

/** Every barrier banner model: the perimeter sponsors, then the title sponsor (on the pit wall). */
export const BARRIER_SPONSORS = [...PERIMETER_SPONSORS, TITLE_SPONSOR] as const;

/** Index of the title sponsor in BARRIER_SPONSORS. */
export const TITLE_BARRIER = BARRIER_SPONSORS.length - 1;

/** The banner gantries over the straights, in turn. */
export const GANTRY_SPONSORS = ['kolaqala', 'kismis', 'falci'] as const;

/** A team's sponsors: title (engine cover, rear wing), second (sidepods), third (nose, endplates). */
export type TeamSponsors = readonly [title: string, second: string, third: string];

/** By team name (TEAMS in models/car/liveries.ts). Every title sponsor is a different brand. */
export const TEAM_SPONSORS: Readonly<Record<string, TeamSponsors>> = {
  Alov: ['ilbiz', 'sandiq', 'alofon'],
  Qobustan: ['makaron', 'gozel', 'kismis'],
  Naftalan: ['mercimek', 'mikrob', 'falci'],
  Şirvan: ['heykel', 'vaxtex', 'arxayin'],
  Xəzər: ['buynuz', 'yagli', 'alofon'],
  Abşeron: ['dehliz', 'pisik', 'kolaqala'],
  Qəbələ: ['emir', 'qatiqade', 'gozel'],
  Lənkəran: ['cayton', 'levengi', 'pirallahi'],
  Gəncə: ['div', 'kismis', 'qatiqade'],
  Şuşa: ['pulpay', 'arxayin', 'sandiq'],
};
