import { clamp } from '@/core/math';
import { hash3 } from '@/core/rng';
import { GRID_RPM, IDLE_RPM } from './gearbox';
import type { Mixer } from './Mixer';
import { filterNode, gainNode } from './Smoothed';

/**
 * What the race tells the sound about the start (src/race/StartLights): the cars are held on the grid, a red
 * light comes on (1..5), the lights go out.
 */
export type StartCue =
  | { readonly type: 'grid' }
  | { readonly type: 'lightOn'; readonly index: number }
  | { readonly type: 'lightsOut' };

export type StartStage = 'race' | 'grid' | 'lights' | 'launch';

/** Seconds after lights out that still count as the launch (clutch bite, wheelspin, crowd). */
export const LAUNCH_SECONDS = 2.5;

/** Where the start is, from the cues. Pure: the same cues and times give the same answers. */
export class StartPhase {
  stage: StartStage = 'race';
  lit = 0;
  private outAt = -Infinity;

  cue(c: StartCue, time: number): void {
    if (c.type === 'grid') {
      this.stage = 'grid';
      this.lit = 0;
    } else if (c.type === 'lightOn') {
      this.stage = 'lights';
      this.lit = c.index;
    } else {
      this.stage = 'launch';
      this.lit = 0;
      this.outAt = time;
    }
  }

  update(time: number): void {
    if (this.stage === 'launch' && time - this.outAt > LAUNCH_SECONDS) this.stage = 'race';
  }

  /** Cars stand still with the clutch in. */
  get held(): boolean {
    return this.stage === 'grid' || this.stage === 'lights';
  }

  sinceOut(time: number): number {
    return time - this.outAt;
  }
}

/**
 * Throttle a driver uses while held: on the grid an idle with a blip now and then, under the lights the revs
 * held high, each car a little differently.
 */
export function heldThrottle(stage: StartStage, time: number, carId: number): number {
  if (stage === 'lights') {
    const wobble = Math.sin(time * (4 + (carId % 3)) + carId * 1.7);
    return clamp(0.86 + 0.05 * wobble, 0, 1);
  }
  if (stage !== 'grid') return 0;
  const period = 1.6 + (carId % 4) * 0.35;
  const k = Math.floor(time / period);
  const blips = (hash3(carId, k, 7) % 1000) / 1000 < 0.35;
  const into = time - k * period;
  return blips && into < 0.28 ? 0.55 + ((hash3(carId, k, 9) % 100) / 100) * 0.35 : 0;
}

/** Engine speed of a held car for a throttle. */
export function heldRpm(throttle: number): number {
  return IDLE_RPM + clamp(throttle, 0, 1) * (GRID_RPM - IDLE_RPM);
}

/** 0..1 multiplier on revs as the clutch bites at lights out: a quick bog, then recovery. */
export function clutchBog(sinceOut: number): number {
  if (sinceOut < 0 || sinceOut > 1.5) return 1;
  const env = sinceOut < 0.06 ? sinceOut / 0.06 : Math.exp(-(sinceOut - 0.06) / 0.3);
  return 1 - 0.2 * env;
}

/** 0..1 wheelspin chirp of the rear tyres just after lights out. */
export function launchChirp(sinceOut: number): number {
  return sinceOut >= 0 && sinceOut < 0.7 ? 1 - sinceOut / 0.7 : 0;
}

/**
 * The start's own sounds: a short electronic beep for each red light (the trackside start beeps), and at
 * lights out the crowd's roar and a few tyre chirps from the grid around the player.
 */
export class StartSounds {
  constructor(private readonly mix: Mixer) {}

  beep(at: number, light: number): void {
    const ctx = this.mix.ctx;
    // pitched between the 3rd and 4th firing harmonics of engines held at 10,000 to 11,000 rpm
    const tone = filterNode(ctx, 'lowpass', 5000, 0.8);
    const g = gainNode(ctx, 0);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.75, at + 0.004);
    g.gain.setValueAtTime(0.75, at + 0.17);
    g.gain.linearRampToValueAtTime(0, at + 0.19);
    tone.connect(g).connect(this.mix.master);
    for (const [type, f, a] of [
      ['sine', 1880, 0.7],
      ['square', 1880, 0.18],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const og = gainNode(ctx, a * (light >= 5 ? 1 : 0.9));
      o.connect(og).connect(tone);
      o.start(at);
      o.stop(at + 0.25);
    }
  }

  /** Tyre chirps from cars around the player as they launch, `count` of them, spread over a moment. */
  chirps(at: number, count: number): void {
    const ctx = this.mix.ctx;
    const rng = this.mix.rng;
    for (let i = 0; i < count; i++) {
      const t = at + 0.05 + rng() * 0.35;
      const s = ctx.createBufferSource();
      s.buffer = this.mix.white;
      const band = filterNode(ctx, 'bandpass', 950 + rng() * 400, 6);
      const g = gainNode(ctx, 0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.25 + rng() * 0.2, t + 0.02);
      g.gain.setTargetAtTime(0, t + 0.12, 0.12);
      const pan = ctx.createStereoPanner();
      pan.pan.value = rng() * 1.6 - 0.8;
      s.connect(band).connect(g).connect(pan).connect(this.mix.tyres);
      s.start(t, rng() * 2);
      s.stop(t + 1);
    }
  }
}
