import type { Car } from '@/sim/Car';
import { gearAt, revShare, shiftLightsLit } from './format';

const SHIFT_LIGHTS = 15;

/*
 * The drag reduction flap, by the same rule the car drawing uses to open it (CarAnim): flat out, straight
 * and fast for a moment. Kept here so the graphic needs nothing from the renderer.
 */
const DRS_SPEED = 66;
const DRS_DELAY = 0.6;

/**
 * The onboard box in the bottom right: place, speed, gear, a rev bar with shift lights, throttle and brake
 * bars and the DRS lamp. Bars move by transform only, text is written only when it changes.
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
    this.root.append(leds, main, foot);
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
