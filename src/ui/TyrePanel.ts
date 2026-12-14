import { COMPOUND_SPECS, tyreAge, type Compound, type TyreState } from '@/sim/Tyres';
import './tyres.css';

/** Letter on the tyre circle. */
export function tyreLetter(c: Compound): 'S' | 'M' | 'H' {
  return c === 'soft' ? 'S' : c === 'medium' ? 'M' : 'H';
}

const NAMES: Readonly<Record<Compound, string>> = { soft: 'YUMŞAQ', medium: 'ORTA', hard: 'SƏRT' };

/** How a corner's temperature reads against its compound's window. */
export type TempBand = 'cold' | 'cool' | 'ok' | 'warm' | 'hot';

/** Bands: more than 15 C under the window cold, under it cool, in it ok, up to 10 C over warm, beyond hot. */
export function tempBand(c: Compound, temp: number): TempBand {
  const s = COMPOUND_SPECS[c];
  if (temp < s.windowLow - 15) return 'cold';
  if (temp < s.windowLow) return 'cool';
  if (temp <= s.windowHigh) return 'ok';
  if (temp <= s.windowHigh + 10) return 'warm';
  return 'hot';
}

/** Tyre life left as the graphic shows it, whole percent. */
export function lifeLeft(wear: number): number {
  return Math.max(0, Math.round((1 - wear) * 100));
}

interface Cell {
  readonly el: HTMLDivElement;
  readonly life: HTMLElement;
  readonly temp: HTMLElement;
  shown: string;
}

/**
 * The onboard tyre graphic over the telemetry box, after the broadcast one: compound circle, name and laps on
 * the set, then the four corners laid out like the car (front on top), each coloured by its temperature with
 * the life left and the temperature. Text and classes are written only when they change.
 */
export class TyrePanel {
  readonly root = document.createElement('div');
  private readonly badge = document.createElement('span');
  private readonly name = document.createElement('b');
  private readonly age = document.createElement('span');
  private readonly cells: Cell[] = [];
  private shownHead = '';

  constructor(
    parent: HTMLElement,
    private readonly lapLength: number,
  ) {
    this.root.className = 'tyre-panel';
    const head = document.createElement('div');
    head.className = 'tp-head';
    this.badge.className = 'tyre M';
    const words = document.createElement('div');
    words.className = 'tp-words';
    this.age.className = 'tp-age';
    words.append(this.name, this.age);
    head.append(this.badge, words);
    const car = document.createElement('div');
    car.className = 'tp-car';
    for (let i = 0; i < 4; i++) {
      const el = document.createElement('div');
      el.className = 'tp-cell';
      const life = document.createElement('b');
      const temp = document.createElement('span');
      el.append(life, temp);
      car.append(el);
      this.cells.push({ el, life, temp, shown: '' });
    }
    const body = document.createElement('i');
    body.className = 'tp-body';
    car.append(body);
    this.root.append(head, car);
    parent.append(this.root);
  }

  update(t: TyreState): void {
    const letter = tyreLetter(t.compound);
    const age = tyreAge(t, this.lapLength);
    const head = `${letter}${String(age)}`;
    if (head !== this.shownHead) {
      this.shownHead = head;
      this.badge.className = `tyre ${letter}`;
      this.badge.textContent = letter;
      this.name.textContent = NAMES[t.compound];
      this.age.textContent = `${String(age)} DÖVRƏ`;
    }
    this.cells.forEach((c, i) => {
      const wear = t.wear[i] ?? 0;
      const temp = Math.round(t.temp[i] ?? 0);
      const band = tempBand(t.compound, temp);
      const key = `${String(lifeLeft(wear))}|${String(temp)}|${band}`;
      if (key === c.shown) return;
      c.shown = key;
      c.el.className = `tp-cell ${band}`;
      c.life.textContent = `${String(lifeLeft(wear))}%`;
      c.temp.textContent = `${String(temp)}°`;
    });
  }
}
