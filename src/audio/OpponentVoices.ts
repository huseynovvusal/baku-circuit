import { clamp } from '@/core/math';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import {
  cycleHz,
  firingHz,
  gearFor,
  IDLE_RPM,
  LAUNCH_RPM,
  rpmFraction,
  rpmInGear,
} from './gearbox';
import { airCutoff, distanceGain, doppler, panOf } from './mapping';
import type { Mixer } from './Mixer';
import { filterNode, gainNode, loopNode, oscNode, Smoothed } from './Smoothed';
import { clutchBog, heldRpm, heldThrottle, type StartPhase } from './StartSounds';
import { engineWave } from './waves';

/** Only this many other cars are heard at once, the nearest ones. */
export const OPPONENT_VOICES = 4;
/** Cars further than this are not heard, metres. */
export const HEARING_RANGE = 450;
/** An opponent right beside you, relative to your own engine. */
const LEVEL = 2.6;

/** Engine speed of a car the sound only knows from the outside: speed, pedals. */
export function opponentRpm(kmh: number, reversing: boolean, throttle: number): number {
  const gear = gearFor(kmh, reversing);
  const rpm = rpmInGear(kmh, gear);
  return gear === 1 ? Math.max(rpm, IDLE_RPM + (LAUNCH_RPM - IDLE_RPM) * throttle) : rpm;
}

/**
 * Picks up to `count` cars nearest to (x, y) within `range`, keeping cars that already have a voice in the
 * same slot so a voice does not jump between cars. Returns car ids per slot, -1 for a silent slot.
 */
export function assignVoices(
  cars: readonly Car[],
  skipId: number,
  x: number,
  y: number,
  current: readonly number[],
  range = HEARING_RANGE,
): number[] {
  const near = cars
    .filter((c) => c.id !== skipId)
    .map((c) => ({ id: c.id, d: Math.hypot(c.x - x, c.y - y) }))
    .filter((c) => c.d < range)
    .sort((a, b) => a.d - b.d)
    .slice(0, current.length)
    .map((c) => c.id);
  const slots = current.map((id) => (near.includes(id) ? id : -1));
  for (const id of near) {
    if (slots.includes(id)) continue;
    const free = slots.indexOf(-1);
    if (free >= 0) slots[free] = id;
  }
  return slots;
}

class Voice {
  carId = -1;
  readonly osc: OscillatorNode;
  readonly firing: OscillatorNode;
  readonly f: Smoothed;
  readonly fFiring: Smoothed;
  readonly rasp: Smoothed;
  readonly raspHz: Smoothed;
  readonly air: Smoothed;
  readonly gain: Smoothed;
  readonly pan: Smoothed;

  constructor(mix: Mixer, wave: PeriodicWave, jitter: AudioNode, k: number) {
    const ctx = mix.ctx;
    this.osc = oscNode(ctx, wave, 60);
    this.firing = oscNode(ctx, 'sine', 360);
    jitter.connect(gainNode(ctx, k % 2 === 0 ? 12 : -12)).connect(this.osc.detune);
    const body = gainNode(ctx, 1);
    const band = filterNode(ctx, 'bandpass', 1300, 1.1);
    const am = gainNode(ctx, 0.5);
    const raspG = gainNode(ctx, 0.2);
    mix.whiteLoop.connect(band).connect(am).connect(raspG);
    this.firing.connect(gainNode(ctx, 0.5)).connect(am.gain);
    const air = filterNode(ctx, 'lowpass', 4000, 0.8);
    const g = gainNode(ctx, 0);
    const pan = ctx.createStereoPanner();
    this.osc.connect(body).connect(air);
    raspG.connect(air);
    air.connect(g).connect(pan).connect(mix.cars);
    this.osc.start();
    this.firing.start();
    this.f = new Smoothed(this.osc.frequency, 0.025, 0.0005);
    this.fFiring = new Smoothed(this.firing.frequency, 0.025, 0.0005);
    this.rasp = new Smoothed(raspG.gain, 0.05);
    this.raspHz = new Smoothed(band.frequency, 0.05);
    this.air = new Smoothed(air.frequency, 0.08);
    this.gain = new Smoothed(g.gain, 0.06);
    this.pan = new Smoothed(pan.pan, 0.05);
  }
}

/**
 * The other cars: the nearest few each get a lighter engine (one harmonic layer plus rasp), placed by
 * distance (level and air absorption), direction (stereo) and relative speed (Doppler).
 */
export class OpponentVoices {
  private readonly voices: Voice[] = [];
  private slots: number[];
  private readonly rpm = new Map<number, number>();
  private readonly field: FieldChorus;

  constructor(mix: Mixer, count = OPPONENT_VOICES) {
    const wave = engineWave(mix.ctx, 'press');
    this.field = new FieldChorus(mix, wave);
    const jitter = loopNode(mix.ctx, mix.wander, 1.9);
    for (let k = 0; k < count; k++) this.voices.push(new Voice(mix, wave, jitter, k));
    this.slots = this.voices.map(() => -1);
  }

  update(
    cars: readonly Car[],
    inputs: readonly CarInput[],
    listener: Car,
    time: number,
    dt: number,
    start: StartPhase | null = null,
  ): void {
    this.slots = assignVoices(cars, listener.id, listener.x, listener.y, this.slots);
    this.field.update(
      cars,
      this.slots,
      listener,
      time,
      (c) => this.engineOf(c, inputs, time, dt, start).rpm,
    );
    this.voices.forEach((v, k) => {
      const id = this.slots[k] ?? -1;
      const car = id >= 0 ? cars.find((c) => c.id === id) : undefined;
      if (!car) {
        v.gain.set(0, time);
        v.carId = -1;
        return;
      }
      const { rpm, throttle } = this.engineOf(car, inputs, time, dt, start);
      const dx = car.x - listener.x;
      const dy = car.y - listener.y;
      const d = Math.hypot(dx, dy);
      const shift = doppler(
        car.x,
        car.y,
        car.vx,
        car.vy,
        listener.x,
        listener.y,
        listener.vx,
        listener.vy,
      );
      const fresh = v.carId !== car.id;
      v.carId = car.id;
      const f0 = cycleHz(rpm) * shift;
      if (fresh) {
        v.f.jump(f0, time);
        v.fFiring.jump(firingHz(rpm) * shift, time);
      } else {
        v.f.set(f0, time);
        v.fFiring.set(firingHz(rpm) * shift, time);
      }
      const rf = Math.min(1, rpmFraction(rpm));
      v.rasp.set((0.1 + 0.5 * throttle) * (0.4 + 0.6 * rf), time);
      v.raspHz.set(clamp(firingHz(rpm) * shift * 2.2, 250, 5000), time);
      v.air.set(airCutoff(d) * (0.5 + 0.5 * throttle), time);
      // on the grid the cars around are close: keep the player's own engine the loudest
      const near = start && start.stage !== 'race' ? 0.6 : 1;
      v.gain.set(
        near * LEVEL * distanceGain(d) * (0.55 + 0.45 * rf) * (0.6 + 0.4 * throttle),
        time,
      );
      v.pan.set(panOf(dx, dy, listener.heading), time);
    });
  }

  /** Engine speed (smoothed per car) and throttle of another car. */
  private engineOf(
    car: Car,
    inputs: readonly CarInput[],
    time: number,
    dt: number,
    start: StartPhase | null,
  ): { rpm: number; throttle: number } {
    const kmh = car.speed * 3.6;
    // held on the grid the inputs are zero: the drivers rev by themselves, and bog as the clutch bites
    const held = start?.held === true && kmh < 3;
    const throttle = held
      ? heldThrottle(start.stage, time, car.id)
      : clamp(inputs[car.id]?.throttle ?? car.throttle, 0, 1);
    const bog = start ? clutchBog(start.sinceOut(time) - (car.id % 5) * 0.03) : 1;
    const target =
      (held ? heldRpm(throttle) : opponentRpm(kmh, car.forwardSpeed < -0.5, throttle)) * bog;
    const prev = this.rpm.get(car.id) ?? target;
    const rpm = prev + (target - prev) * (1 - Math.exp(-dt / 0.03));
    this.rpm.set(car.id, rpm);
    return { rpm, throttle };
  }
}

/** Cars further than this add nothing to the field, metres. */
const FIELD_RANGE = 220;

/**
 * Everyone else beyond the nearest few: a pack of engines heard as one, three detuned layers at the pack's
 * mean revs, as loud as the sum of its cars at their distances. On the grid this is the other fifteen
 * engines revving; on track it is the cars a little further up the road.
 */
class FieldChorus {
  private readonly f: Smoothed[] = [];
  private readonly gain: Smoothed;
  private readonly air: Smoothed;
  private readonly pan: Smoothed;

  constructor(mix: Mixer, wave: PeriodicWave) {
    const ctx = mix.ctx;
    const air = filterNode(ctx, 'lowpass', 2000, 0.7);
    const g = gainNode(ctx, 0);
    const pan = ctx.createStereoPanner();
    air.connect(g).connect(pan).connect(mix.cars);
    for (const detune of [0, 23, -19]) {
      const o = oscNode(ctx, wave, 80);
      o.detune.value = detune;
      o.connect(gainNode(ctx, 0.5)).connect(air);
      o.start();
      this.f.push(new Smoothed(o.frequency, 0.08, 0.001));
    }
    this.gain = new Smoothed(g.gain, 0.15);
    this.air = new Smoothed(air.frequency, 0.2);
    this.pan = new Smoothed(pan.pan, 0.3);
  }

  update(
    cars: readonly Car[],
    voiced: readonly number[],
    listener: Car,
    time: number,
    rpmOf: (car: Car) => number,
  ): void {
    let weight = 0;
    let rpm = 0;
    let dist = 0;
    let side = 0;
    for (const c of cars) {
      if (c.id === listener.id || voiced.includes(c.id)) continue;
      const dx = c.x - listener.x;
      const dy = c.y - listener.y;
      const d = Math.hypot(dx, dy);
      if (d > FIELD_RANGE) continue;
      const w = distanceGain(d);
      weight += w;
      rpm += rpmOf(c) * w;
      dist += d * w;
      side += panOf(dx, dy, listener.heading) * w;
    }
    if (weight < 1e-4) {
      this.gain.set(0, time);
      return;
    }
    const f0 = cycleHz(rpm / weight);
    for (const f of this.f) f.set(f0, time);
    this.gain.set(Math.min(1.2, weight) * LEVEL * 0.35, time);
    this.air.set(airCutoff(dist / weight) * 0.6, time);
    this.pan.set(clamp(side / weight, -0.6, 0.6), time);
  }
}
