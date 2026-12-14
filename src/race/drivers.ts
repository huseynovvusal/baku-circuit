/**
 * The drivers of the field. Every name is invented (Azerbaijani-style first names and surnames, no real
 * person meant); the code is the three-letter tag the timing screens show.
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

/** [first name, surname, race number], in the order of the liveries: each team's first car, then its second. */
const ROSTER: readonly (readonly [string, string, number])[] = [
  ['Tural', 'Qasımlı', 5],
  ['Elvin', 'Nəbizadə', 11],
  ['Rauf', 'Həsənli', 3],
  ['Orxan', 'Səfərov', 9],
  ['Kamran', 'Bağırlı', 2],
  ['Nihad', 'Talıbov', 7],
  ['Ruslan', 'Qurbanlı', 4],
  ['Fərid', 'Zeynalov', 6],
  ['Emin', 'Abbaslı', 10],
  ['Murad', 'Vəliyev', 13],
  ['Aysel', 'Kərimova', 8],
  ['Vüqar', 'Mirzəyev', 27],
  ['Elnur', 'Cəfərli', 33],
  ['Samir', 'Rüstəmov', 19],
  ['Anar', 'Novruzlu', 12],
  ['Toğrul', 'Babayev', 70],
  ['Ceyhun', 'İsmayılov', 40],
  ['Nicat', 'Hacıyev', 60],
  ['Fuad', 'Xəlilov', 21],
  ['Elşən', 'Quliyev', 31],
];

export const DRIVERS: readonly DriverInfo[] = ROSTER.map(([first, last, number]) => ({
  first,
  last,
  code: driverCode(last),
  number,
}));

/**
 * The driver of a car: the one who races its number, or else the driver at the same place in the roster
 * (so a renumbered livery still gets a name).
 */
export function driverFor(number: number, index: number): DriverInfo {
  const byNumber = DRIVERS.find((d) => d.number === number);
  if (byNumber) return byNumber;
  const n = DRIVERS.length;
  const fallback = DRIVERS[((index % n) + n) % n];
  if (!fallback) throw new Error('The driver roster is empty');
  return fallback;
}
