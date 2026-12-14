import { formatLapTime, type LapTimes } from '@/race/LapTimer';
import type { Car } from '@/sim/Car';
import type { Pt } from '@/world/types';
import { Minimap } from './Minimap';

/** Upper speed of each gear in km/h, eight forward gears. */
const GEAR_TOPS = [85, 130, 170, 210, 250, 285, 315] as const;

export function gearAt(kmh: number, reversing: boolean): string {
  if (reversing) return 'R';
  if (kmh < 1) return 'N';
  const i = GEAR_TOPS.findIndex((top) => kmh < top);
  return String(i < 0 ? GEAR_TOPS.length + 1 : i + 1);
}

/** The driver's instruments: speed, gear and lap times. Plain DOM on top of the game canvas. */
export class Hud {
  private readonly speed = document.createElement('span');
  private readonly gear = document.createElement('span');
  private readonly note = document.createElement('div');
  private readonly lap = document.createElement('div');
  private readonly current = document.createElement('div');
  private readonly record = document.createElement('div');
  private readonly map: Minimap;
  private shown = '';
  private shownTimes = '';

  constructor(parent: HTMLElement, hint: string, lap: readonly Pt[]) {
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
    const timing = document.createElement('div');
    timing.className = 'timing';
    this.lap.className = 'lap';
    this.current.className = 'current';
    this.record.className = 'record';
    timing.append(this.lap, this.current, this.record);
    root.append(timing, dash, this.note);
    this.map = new Minimap(root, lap);
    parent.append(root);
  }

  update(car: Car, times: LapTimes): void {
    this.showTimes(times);
    this.map.update(car.x, car.y);
    const kmh = Math.round(car.speed * 3.6);
    const text = `${gearAt(kmh, car.forwardSpeed < -0.5)}|${String(kmh)}`;
    if (text === this.shown) return;
    this.shown = text;
    this.gear.textContent = gearAt(kmh, car.forwardSpeed < -0.5);
    this.speed.textContent = String(kmh);
  }

  private showTimes(t: LapTimes): void {
    // tenths while the lap runs: the full time is shown once it is set
    const running = t.current === null ? 'çıxış dövrəsi' : formatLapTime(t.current).slice(0, -2);
    const text = `${String(t.laps + 1)}|${running}|${formatLapTime(t.last)}|${formatLapTime(t.best)}`;
    if (text === this.shownTimes) return;
    this.shownTimes = text;
    this.lap.textContent = `dövrə ${String(t.laps + 1)}`;
    this.current.textContent = running;
    this.record.textContent = `son ${formatLapTime(t.last)} · ən yaxşı ${formatLapTime(t.best)}`;
  }
}
