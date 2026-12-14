import { G, GForce } from '@/render/camera/GForce';
import type { Car } from '@/sim/Car';
import { gearAt, hex, revShare, shiftLightsLit } from './format';
import { TyrePanel } from './TyrePanel';

const SHIFT_LIGHTS = 15;

/*
 * The drag reduction flap, by the same rule the car drawing uses to open it (CarAnim): flat out, straight
 * and fast for a moment. Kept here so the graphic needs nothing from the renderer.
 */
const DRS_SPEED = 66;
const DRS_DELAY = 0.6;

/*
 * The G-meter. The simulated car brakes at about 2 G and corners at up to about 2.7 G; a real one of this
 * class reaches about 5 G both ways, so the readout scales the measured load to read like the real thing.
 */
const G_SHOWN_PER_G = 2;
/** G at the rim of the meter's circle. */
const G_RIM = 6;
/** Seconds the peak number holds before it follows the load down again. */
const PEAK_HOLD = 3;
/** Size of the meter, em. */
const METER = 3.4;

/**
 * A dot in a circle: the felt load, outward in a bend, up under braking, down under traction; the number is the
 * held peak.
 */
class GMeter {
  readonly root = document.createElement('div');
  private readonly dot = document.createElement('div');
  private readonly peakText = document.createElement('div');
  private readonly g = new GForce(0.12);
  private peak = 0;
  private held = 0;
  private shown = { x: NaN, y: NaN, peak: '' };

  constructor() {
    const r = this.root.style;
    r.position = 'absolute';
    r.right = 'calc(100% + 0.3em)';
    r.bottom = '0';
    r.padding = '0.4em';
    r.background = 'var(--bg)';
    r.borderRadius = '0.2em';
    r.textAlign = 'center';
    const dial = document.createElement('div');
    const d = dial.style;
    d.position = 'relative';
    d.width = d.height = `${String(METER)}em`;
    d.borderRadius = '50%';
    d.border = '1px solid rgba(255,255,255,0.22)';
    d.background =
      'radial-gradient(circle, transparent 32%, rgba(255,255,255,0.16) 33% 34%, transparent 35%),' +
      'linear-gradient(rgba(255,255,255,0.16), rgba(255,255,255,0.16)) center / 1px 100% no-repeat,' +
      'linear-gradient(rgba(255,255,255,0.16), rgba(255,255,255,0.16)) center / 100% 1px no-repeat';
    const t = this.dot.style;
    t.position = 'absolute';
    t.left = t.top = '50%';
    t.width = t.height = '0.5em';
    t.margin = '-0.25em 0 0 -0.25em';
    t.borderRadius = '50%';
    t.background = '#ffffff';
    t.boxShadow = '0 0 0.4em rgba(255,255,255,0.8)';
    dial.append(this.dot);
    const p = this.peakText.style;
    p.fontSize = '0.68em';
    p.marginTop = '0.3em';
    p.letterSpacing = '0.04em';
    p.color = 'var(--dim)';
    p.fontWeight = '600';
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
    // half the dial is the rim; whole tenths of an em so the dot only moves when the load does
    const x = Math.round(((lat * k) / G_RIM) * (METER / 2) * 10) / 10;
    const y = Math.round(((lon * k) / G_RIM) * (METER / 2) * 10) / 10;
    if (x !== this.shown.x || y !== this.shown.y) {
      this.dot.style.transform = `translate(${String(x)}em, ${String(y)}em)`;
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

const SVG = 'http://www.w3.org/2000/svg';
/** Rev dial: radius in the 100-unit view box, and the 270 degree arc it draws. */
const DIAL_R = 42;
const DIAL_C = 2 * Math.PI * DIAL_R;
const DIAL_ARC = 0.75 * DIAL_C;

/**
 * The onboard graphic in the bottom right, after the world feed: a name plate (place, team stripe, name,
 * number) over a dial with the revs round the rim, the gear in the middle and the speed under it, brake and
 * throttle bars either side, shift lights and the DRS lamp; the G-meter sits beside the box. Bars move by
 * transform only, the dial by one attribute, text is written only when it changes.
 */
export class Telemetry {
  readonly root = document.createElement('div');
  private readonly place = document.createElement('div');
  private readonly speed = document.createElement('div');
  private readonly gear = document.createElement('div');
  private readonly rev: SVGCircleElement;
  private readonly throttle = document.createElement('div');
  private readonly brake = document.createElement('div');
  private readonly drs = document.createElement('div');
  private readonly lights: HTMLSpanElement[] = [];
  private readonly gMeter = new GMeter();
  /** the tyre graphic over the box; null while the race runs without tyre wear */
  private readonly tyres: TyrePanel | null;
  private shown = {
    place: '',
    speed: '',
    gear: '',
    lit: -1,
    rev: -1,
    thr: -1,
    brk: -1,
    drs: false,
  };
  private drsWait = 0;
  private drsOpen = false;
  private placeFlashUntil = 0;
  private lastPlace = 0;

  constructor(
    parent: HTMLElement,
    plate: Plate | null = null,
    /** lap length in metres for the tyre graphic (age of the set); null: no tyre graphic */
    lapLength: number | null = null,
  ) {
    this.root.className = 'telemetry';
    const head = document.createElement('div');
    head.className = 'tm-plate';
    this.place.className = 'place';
    const stripe = document.createElement('i');
    stripe.className = 'stripe';
    const name = document.createElement('div');
    name.className = 'who';
    const number = document.createElement('div');
    number.className = 'num';
    if (plate) {
      stripe.style.background = hex(plate.team);
      const first = document.createElement('span');
      first.textContent = plate.first;
      const last = document.createElement('b');
      last.textContent = plate.last.toLocaleUpperCase('az');
      name.append(first, ' ', last);
      number.textContent = String(plate.number);
      number.style.color = hex(plate.team);
    }
    head.append(this.place, stripe, name, number);

    const leds = document.createElement('div');
    leds.className = 'leds';
    for (let i = 0; i < SHIFT_LIGHTS; i++) {
      const led = document.createElement('span');
      led.className = i < 5 ? 'g' : i < 10 ? 'r' : 'b';
      leds.append(led);
      this.lights.push(led);
    }
    const dial = document.createElement('div');
    dial.className = 'dial';
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    const ring = (cls: string): SVGCircleElement => {
      const c = document.createElementNS(SVG, 'circle');
      c.setAttribute('cx', '50');
      c.setAttribute('cy', '50');
      c.setAttribute('r', String(DIAL_R));
      c.setAttribute('class', cls);
      c.setAttribute('stroke-dasharray', `${DIAL_ARC.toFixed(1)} ${DIAL_C.toFixed(1)}`);
      svg.append(c);
      return c;
    };
    ring('track');
    this.rev = ring('revs');
    this.rev.setAttribute('stroke-dasharray', `0 ${DIAL_C.toFixed(1)}`);
    this.gear.className = 'gear';
    this.speed.className = 'kmh';
    const unit = document.createElement('div');
    unit.className = 'unit';
    unit.textContent = 'KM/SAAT';
    const centre = document.createElement('div');
    centre.className = 'centre';
    centre.append(this.gear, this.speed, unit);
    dial.append(svg, centre);
    const pedal = (bar: HTMLDivElement, cls: string, label: string): HTMLDivElement => {
      const box = document.createElement('div');
      box.className = `pedal ${cls}`;
      const track = document.createElement('div');
      track.className = 'track';
      bar.className = 'fill';
      track.append(bar);
      const text = document.createElement('span');
      text.textContent = label;
      box.append(track, text);
      return box;
    };
    this.drs.className = 'drs';
    this.drs.textContent = 'DRS';
    const body = document.createElement('div');
    body.className = 'tm-body';
    body.append(pedal(this.brake, 'brk', 'ƏYL'), dial, pedal(this.throttle, 'thr', 'GAZ'));
    const foot = document.createElement('div');
    foot.className = 'tm-foot';
    foot.append(leds, this.drs);
    this.root.append(head, body, foot, this.gMeter.root);
    this.tyres = lapLength === null ? null : new TyrePanel(this.root, lapLength);
    parent.append(this.root);
  }

  /** Follow the car between frames (simulation seconds), so the DRS lamp keeps time in frozen screenshots. */
  observe(car: Car, dt: number): void {
    const flatOut =
      car.forwardSpeed > DRS_SPEED &&
      car.throttle > 0.95 &&
      car.brake === 0 &&
      Math.abs(car.steer) < 0.12;
    this.drsWait = flatOut ? this.drsWait + dt : 0;
    this.drsOpen = this.drsWait > DRS_DELAY;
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
      this.rev.setAttribute(
        'stroke-dasharray',
        `${((DIAL_ARC * revStep) / 100).toFixed(1)} ${DIAL_C.toFixed(1)}`,
      );
      this.rev.setAttribute('class', revStep >= 96 ? 'revs limit' : 'revs');
    }
    const lit = shiftLightsLit(rev, SHIFT_LIGHTS);
    if (lit !== s.lit) {
      this.lights.forEach((led, i) => led.classList.toggle('on', i < lit));
      s.lit = lit;
    }
    const thr = Math.round(car.throttle * 20);
    if (thr !== s.thr) this.throttle.style.transform = `scaleY(${String((s.thr = thr) / 20)})`;
    const brk = Math.round(car.brake * 20);
    if (brk !== s.brk) this.brake.style.transform = `scaleY(${String((s.brk = brk) / 20)})`;
    if (this.drsOpen !== s.drs) this.drs.classList.toggle('on', (s.drs = this.drsOpen));
    this.gMeter.update();
    this.tyres?.update(car.tyres);
    this.showPlace(position, field, time);
  }

  private showPlace(position: number, field: number, time: number): void {
    const text = field > 1 ? String(position) : '';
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
