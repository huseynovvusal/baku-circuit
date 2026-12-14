/**
 * The drivers of the field. Every name is invented: Azerbaijani first names and surnames that echo the sound
 * of a modern grid as a friendly nod (never a real name, never a real surname with a letter or two changed).
 * The code is the three-letter tag the timing screens show.
 */
export interface DriverInfo {
  readonly first: string;
  readonly last: string;
  /** three capital letters from the surname */
  readonly code: string;
  /** race number of the car the driver races, as painted by the livery */
  readonly number: number;
}

/** First three letters of a surname in capitals, with Azerbaijani casing (i becomes İ). */
export function driverCode(surname: string): string {
  return surname.slice(0, 3).toLocaleUpperCase('az');
}

/**
 * [first name, surname, race number], in the order of the liveries: each team's first car, then its second.
 * Each pair belongs to its team's slot in the livery list; the liveries take their colours from the teams'
 * namesakes, so no pairing points to a real team. The numbers nod to the real ones (mirrored digits and the
 * like) without copying the pair.
 */
const ROSTER: readonly (readonly [string, string, number])[] = [
  // first cars: Alov, Qobustan, Naftalan, Şirvan, Xəzər, Abşeron, Qəbələ, Lənkəran, Gəncə, Şuşa
  ['Şərif', 'Ləkərli', 61],
  ['Laçın', 'Nuriyev', 40],
  ['Cərcis', 'Rüstəmli', 36],
  ['Fərhad', 'Alovsətli', 41],
  ['Mahir', 'Vəzirzadə', 33],
  ['Eldəniz', 'Ocaqlı', 13],
  ['Pərviz', 'Qasımlı', 11],
  ['İsgəndər', 'Albəyli', 32],
  ['Nicat', 'Hüseynbəyli', 72],
  ['İlham', 'Laləzarlı', 3],
  // second cars, same team order
  ['Lətif', 'Həmidov', 7],
  ['Oqtay', 'Piriyev', 18],
  ['Kamil', 'Əndəlibli', 21],
  ['Ləvənd', 'Sərdarlı', 81],
  ['İsmət', 'Hacıyev', 60],
  ['Oruc', 'Bəhrəmli', 78],
  ['Fərrux', 'Kələntərli', 34],
  ['Kamran', 'Şahinli', 5],
  ['Cəbrayıl', 'Borçalı', 50],
  ['Arif', 'Lənbəranlı', 14],
];

export const DRIVERS: readonly DriverInfo[] = ROSTER.map(([first, last, number]) => ({
  first,
  last,
  code: driverCode(last),
  number,
}));

/**
 * The driver of the car in livery `index` (its place in the livery list); indexes past the roster wrap round.
 */
export function driverFor(index: number): DriverInfo {
  const n = DRIVERS.length;
  const driver = DRIVERS[((index % n) + n) % n];
  if (!driver) throw new Error('The driver roster is empty');
  return driver;
}
