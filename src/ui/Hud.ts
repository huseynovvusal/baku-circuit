import type { Car } from '@/sim/Car';

/** Upper speed of each gear in km/h, eight forward gears. */
const GEAR_TOPS = [85, 130, 170, 210, 250, 285, 315] as const;

export function gearAt(kmh: number, reversing: boolean): string {
  if (reversing) return 'R';
  if (kmh < 1) return 'N';
  const i = GEAR_TOPS.findIndex((top) => kmh < top);
  return String(i < 0 ? GEAR_TOPS.length + 1 : i + 1);
}

/** The driver's instruments: speed and gear. Plain DOM on top of the game canvas. */
export class Hud {
  private readonly speed = document.createElement('span');
  private readonly gear = document.createElement('span');
  private readonly note = document.createElement('div');
  private shown = '';

  constructor(parent: HTMLElement, hint: string) {
    const root = document.createElement('div');
    root.id = 'race-hud';
    const dash = document.createElement('div');
    dash.className = 'dash';
    this.gear.className = 'gear';
    this.speed.className = 'speed';
    const unit = document.createElement('span');
    unit.className = 'unit';
    unit.textContent = 'km/saat';
    dash.append(this.gear, this.speed, unit);
    this.note.className = 'note';
    this.note.textContent = hint;
    root.append(dash, this.note);
    parent.append(root);
  }

  update(car: Car): void {
    const kmh = Math.round(car.speed * 3.6);
    const text = `${gearAt(kmh, car.forwardSpeed < -0.5)}|${String(kmh)}`;
    if (text === this.shown) return;
    this.shown = text;
    this.gear.textContent = gearAt(kmh, car.forwardSpeed < -0.5);
    this.speed.textContent = String(kmh);
  }
}
