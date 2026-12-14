import { G, GForce } from '@/render/camera/GForce';
import type { Car } from '@/sim/Car';
import { gearAt, revShare, shiftLightsLit } from './format';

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
    r.right = 'calc(100% + 0.4em)';
    r.bottom = '0';
    r.padding = '0.4em';
    r.background = 'var(--bg)';
    r.borderRadius = '0.3em';
    r.textAlign = 'center';
    const dial = document.createElement('div');
    const d = dial.style;
    d.position = 'relative';
    d.width = d.height = `${String(METER)}em`;
    d.borderRadius = '50%';
    d.border = '1px solid #3f4350';
    d.background =
      'radial-gradient(circle, transparent 32%, #3f4350 33% 34%, transparent 35%),' +
      'linear-gradient(#3f4350, #3f4350) center / 1px 100% no-repeat,' +
      'linear-gradient(#3f4350, #3f4350) center / 100% 1px no-repeat';
    const t = this.dot.style;
    t.position = 'absolute';
    t.left = t.top = '50%';
    t.width = t.height = '0.5em';
    t.margin = '-0.25em 0 0 -0.25em';
    t.borderRadius = '50%';
    t.background = 'var(--yellow)';
    dial.append(this.dot);
    const p = this.peakText.style;
    p.fontSize = '0.68em';
    p.marginTop = '0.3em';
    p.letterSpacing = '0.04em';
    p.color = 'var(--dim)';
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

/**
 * The onboard box in the bottom right: place, speed, gear, a rev bar with shift lights, throttle and brake
 * bars, the DRS lamp and a G-meter beside the box. Bars move by transform only, text is written only when it changes.
 */
export class Telemetry {
  readonly root = document.createElement('div');
  private readonly place = document.createElement('div');
  private readonly speed = document.createElement('span');
  private readonly gear = document.createElement('div');
  private readonly rev = document.createElement('div');
  private readonly throttle = document.createElement('div');
  private readonly brake = document.createElement('div');
  private readonly drs = document.createElement('div');
  private readonly lights: HTMLSpanElement[] = [];
  private readonly gMeter = new GMeter();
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

  constructor(parent: HTMLElement) {
    this.root.className = 'telemetry';
    const leds = document.createElement('div');
    leds.className = 'leds';
    for (let i = 0; i < SHIFT_LIGHTS; i++) {
      const led = document.createElement('span');
      led.className = i < 5 ? 'g' : i < 10 ? 'r' : 'b';
      leds.append(led);
      this.lights.push(led);
    }
    this.place.className = 'place';
    const main = document.createElement('div');
    main.className = 'tm-main';
    const speedBox = document.createElement('div');
    speedBox.className = 'speedbox';
    this.speed.className = 'kmh';
    const unit = document.createElement('span');
    unit.className = 'unit';
    unit.textContent = 'km/saat';
    speedBox.append(this.speed, unit);
    this.gear.className = 'gearbox';
    const pedals = document.createElement('div');
    pedals.className = 'pedals';
    for (const [bar, cls] of [
      [this.throttle, 'thr'],
      [this.brake, 'brk'],
    ] as const) {
      const track = document.createElement('div');
      track.className = `pedal ${cls}`;
      bar.className = 'fill';
      track.append(bar);
      pedals.append(track);
    }
    main.append(this.place, speedBox, this.gear, pedals);
    const revTrack = document.createElement('div');
    revTrack.className = 'rev';
    this.rev.className = 'fill';
    revTrack.append(this.rev);
    this.drs.className = 'drs';
    this.drs.textContent = 'DRS';
    const foot = document.createElement('div');
    foot.className = 'tm-foot';
    foot.append(revTrack, this.drs);
    this.root.append(leds, main, foot, this.gMeter.root);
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
    if (revStep !== s.rev) this.rev.style.transform = `scaleX(${String((s.rev = revStep) / 100)})`;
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
    this.showPlace(position, field, time);
  }

  private showPlace(position: number, field: number, time: number): void {
    const text = field > 1 ? `P${String(position)}` : '';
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
