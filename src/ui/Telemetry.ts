import { G, GForce } from '@/render/camera/GForce';
import type { Car } from '@/sim/Car';
import { EnergyPanel } from './EnergyPanel';
import { gearAt, hex, revShare, shiftLightsLit } from './format';
import { TyrePanel } from './TyrePanel';

const SHIFT_LIGHTS = 15;

/*
 * The G-meter. The simulated car brakes at about 2 G and corners at up to about 2.7 G; a real one of this
 * class reaches about 5 G both ways, so the readout scales the measured load to read like the real thing.
 */
const G_SHOWN_PER_G = 2;
/** G at the rim of the meter's circle. */
const G_RIM = 6;
/** Seconds the peak number holds before it follows the load down again. */
const PEAK_HOLD = 3;

/**
 * A dot in a circle: the felt load, outward in a bend, up under braking, down under traction; the number is the
 * held peak. A cell of the telemetry bar, styled by class (style.css .tm-g).
 */
class GMeter {
  readonly root = document.createElement('div');
  private readonly dot = document.createElement('i');
  private readonly peakText = document.createElement('span');
  private readonly g = new GForce(0.12);
  private peak = 0;
  private held = 0;
  private shown = { x: NaN, y: NaN, peak: '' };

  constructor() {
    this.root.className = 'tm-g';
    const dial = document.createElement('div');
    dial.className = 'g-dial';
    this.dot.className = 'g-dot';
    dial.append(this.dot);
    this.peakText.className = 'g-peak';
    this.peakText.textContent = '0.0 G';
    this.root.append(dial, this.peakText);
  }

  observe(car: Car, dt: number): void {
    this.g.observe(car, dt);
    const total = this.loadOf(Math.hypot(this.g.longitudinal, this.g.lateral));
    this.held += dt;
    if (total >= this.peak || this.held > PEAK_HOLD) {
      this.peak = total;
      this.held = 0;
    }
  }

  update(): void {
    // the load as the driver feels it: thrown forward under braking, outward in a bend
    const lat = -this.loadOf(this.g.lateral);
    const lon = this.loadOf(this.g.longitudinal);
    const m = Math.hypot(lat, lon);
    const k = m > G_RIM ? G_RIM / m : 1;
    // half the dial is the rim; whole hundredths of the dial so the dot only moves when the load does
    const x = Math.round(((lat * k) / G_RIM) * 50);
    const y = Math.round(((lon * k) / G_RIM) * 50);
    if (x !== this.shown.x || y !== this.shown.y) {
      this.dot.style.transform = `translate(${String(x)}cqw, ${String(y)}cqw)`;
      this.shown.x = x;
      this.shown.y = y;
    }
    const peak = `${this.peak.toFixed(1)} G`;
    if (peak !== this.shown.peak) this.peakText.textContent = this.shown.peak = peak;
  }

  /** Shown G for an acceleration in m/s^2. */
  private loadOf(a: number): number {
    return (a / G) * G_SHOWN_PER_G;
  }
}

/** Who drives the car the telemetry follows, for the name plate. */
export interface Plate {
  readonly first: string;
  readonly last: string;
  readonly number: number;
  /** team colour, 0xRRGGBB */
  readonly team: number;
}

/**
 * The onboard graphic in the bottom right, one flat bar after the world feed's lower third: a name plate
 * (place, team stripe, name, number), then speed and gear in italic numerals, throttle and brake as hatched
 * bars, the G-meter, the rev strip with the shift lights, the 2026 aids row (battery, Straight Mode,
 * Overtake) and, with tyre wear on, the tyre row. Bars move by transform only, text is written only when it
 * changes.
 */
export class Telemetry {
  readonly root = document.createElement('div');
  private readonly place = document.createElement('div');
  private readonly stripe = document.createElement('i');
  private readonly name = document.createElement('div');
  private readonly number = document.createElement('div');
  private readonly speed = document.createElement('b');
  private readonly gear = document.createElement('b');
  private readonly rev = document.createElement('i');
  private readonly throttle = document.createElement('i');
  private readonly brake = document.createElement('i');
  private readonly lights: HTMLSpanElement[] = [];
  private readonly gMeter = new GMeter();
  private readonly energy: EnergyPanel;
  /** the tyre row; null while the race runs without tyre wear */
  private readonly tyres: TyrePanel | null;
  private shown = {
    place: '',
    speed: '',
    gear: '',
    lit: -1,
    rev: -1,
    limit: false,
    thr: -1,
    brk: -1,
  };
  private placeFlashUntil = 0;
  private lastPlace = 0;

  constructor(
    parent: HTMLElement,
    plate: Plate | null = null,
    /** lap length in metres for the tyre row (age of the set); null: no tyre row */
    lapLength: number | null = null,
  ) {
    this.root.className = 'telemetry';
    const head = document.createElement('div');
    head.className = 'tm-plate';
    this.place.className = 'place';
    this.stripe.className = 'stripe';
    this.name.className = 'who';
    this.number.className = 'num';
    if (plate) this.setPlate(plate);
    head.append(this.place, this.stripe, this.name, this.number);

    // speed and gear
    const speed = document.createElement('div');
    speed.className = 'tm-speed';
    const unit = document.createElement('small');
    unit.textContent = 'KM/SAAT';
    speed.append(this.speed, unit);
    const gear = document.createElement('div');
    gear.className = 'tm-gear';
    const gearLabel = document.createElement('small');
    gearLabel.textContent = 'ÖTÜR.';
    gear.append(this.gear, gearLabel);
    // throttle over brake, hatched bars
    const pedal = (fill: HTMLElement, cls: string, label: string): HTMLDivElement => {
      const row = document.createElement('div');
      row.className = `tm-pedal ${cls}`;
      const text = document.createElement('small');
      text.textContent = label;
      const track = document.createElement('span');
      track.className = 'bar';
      fill.className = 'fill';
      track.append(fill);
      row.append(text, track);
      return row;
    };
    const pedals = document.createElement('div');
    pedals.className = 'tm-pedals';
    pedals.append(pedal(this.throttle, 'thr', 'GAZ'), pedal(this.brake, 'brk', 'ƏYL'));
    const main = document.createElement('div');
    main.className = 'tm-main';
    main.append(speed, gear, pedals, this.gMeter.root);

    // revs: a continuous bar under the shift lights
    const revs = document.createElement('div');
    revs.className = 'tm-revs';
    const leds = document.createElement('div');
    leds.className = 'leds';
    for (let i = 0; i < SHIFT_LIGHTS; i++) {
      const led = document.createElement('span');
      led.className = i < 5 ? 'g' : i < 10 ? 'r' : 'b';
      leds.append(led);
      this.lights.push(led);
    }
    const revBar = document.createElement('span');
    revBar.className = 'rpm';
    this.rev.className = 'fill';
    revBar.append(this.rev);
    revs.append(leds, revBar);

    this.root.append(head, main, revs);
    this.energy = new EnergyPanel(this.root);
    this.tyres = lapLength === null ? null : new TyrePanel(this.root, lapLength);
    parent.append(this.root);
  }

  /** Put another driver on the name plate (a replay's followed car); the place starts afresh. */
  setPlate(plate: Plate): void {
    this.stripe.style.background = hex(plate.team);
    const first = document.createElement('span');
    first.textContent = plate.first;
    const last = document.createElement('b');
    last.textContent = plate.last.toLocaleUpperCase('az');
    this.name.replaceChildren(first, ' ', last);
    this.number.textContent = String(plate.number);
    this.number.style.color = hex(plate.team);
    this.lastPlace = 0;
    this.placeFlashUntil = 0;
    this.shown.place = '';
    this.place.classList.remove('gain', 'loss');
  }

  /** Follow the car between frames (simulation seconds), so the G-meter keeps time in frozen screenshots. */
  observe(car: Car, dt: number): void {
    this.gMeter.observe(car, dt);
  }

  update(car: Car, position: number, field: number, time: number): void {
    const s = this.shown;
    const kmh = Math.round(car.speed * 3.6);
    const speed = String(kmh);
    if (speed !== s.speed) this.speed.textContent = s.speed = speed;
    const gear = gearAt(kmh, car.forwardSpeed < -0.5);
    if (gear !== s.gear) this.gear.textContent = s.gear = gear;
    const rev = revShare(kmh);
    const revStep = Math.round(rev * 100);
    if (revStep !== s.rev) {
      s.rev = revStep;
      this.rev.style.transform = `scaleX(${String(revStep / 100)})`;
      const limit = revStep >= 96;
      if (limit !== s.limit) this.rev.classList.toggle('limit', (s.limit = limit));
    }
    const lit = shiftLightsLit(rev, SHIFT_LIGHTS);
    if (lit !== s.lit) {
      this.lights.forEach((led, i) => led.classList.toggle('on', i < lit));
      s.lit = lit;
    }
    const thr = Math.round(car.throttle * 20);
    if (thr !== s.thr) this.throttle.style.transform = `scaleX(${String((s.thr = thr) / 20)})`;
    const brk = Math.round(car.brake * 20);
    if (brk !== s.brk) this.brake.style.transform = `scaleX(${String((s.brk = brk) / 20)})`;
    this.energy.update(car.aids);
    this.gMeter.update();
    this.tyres?.update(car.tyres);
    this.showPlace(position, field, time);
  }

  private showPlace(position: number, field: number, time: number): void {
    const text = field > 1 ? String(position) : '';
    this.place.classList.toggle('none', text === '');
    if (text !== this.shown.place) {
      this.place.textContent = this.shown.place = text;
      if (this.lastPlace !== 0 && position !== this.lastPlace) {
        this.place.classList.toggle('gain', position < this.lastPlace);
        this.place.classList.toggle('loss', position > this.lastPlace);
        this.placeFlashUntil = time + 1.5;
      }
      this.lastPlace = position;
    } else if (this.placeFlashUntil !== 0 && time > this.placeFlashUntil) {
      this.placeFlashUntil = 0;
      this.place.classList.remove('gain', 'loss');
    }
  }
}
