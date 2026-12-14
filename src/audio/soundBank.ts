import { clamp } from '@/core/math';
import { mulberry32, type Rng } from '@/core/rng';

/** The noise every voice of the race sound draws from, made once. Plain arrays, no Web Audio. */
export interface SoundBank {
  readonly rate: number;
  /** white noise, 3 s */
  readonly white: Float32Array<ArrayBuffer>;
  /** brown (1/f^2) noise, 4 s: surf, wind, traffic */
  readonly brown: Float32Array<ArrayBuffer>;
  /** smooth random wander at about 30 Hz, -1..1, 4 s: pitch jitter and voices in a crowd */
  readonly wander: Float32Array<ArrayBuffer>;
  /** one exhaust pop */
  readonly pop: Float32Array<ArrayBuffer>;
  /** two and a half seconds of applause */
  readonly applause: Float32Array<ArrayBuffer>;
}

/** Samples worked out between two yields: about a millisecond of work. */
const CHUNK = 1 << 14;

/**
 * Makes the sound bank a small piece per `next()`, so it can be spread over idle time at load instead of
 * stalling the frame of the first key press. Deterministic for a seed and rate.
 */
export function* buildingBank(rate: number, seed: number): Generator<void, SoundBank> {
  const rng = mulberry32(seed);
  const len = (s: number): number => Math.max(1, Math.round(s * rate));
  const white = new Float32Array(len(3));
  for (let i = 0; i < white.length; i++) {
    if ((i & (CHUNK - 1)) === 0) yield;
    white[i] = rng() + rng() - 1;
  }
  const brown = new Float32Array(len(4));
  yield* brownNoise(brown, rng);
  const wanderData = new Float32Array(len(4));
  yield* wander(wanderData, rate, 30, rng);
  const pop = new Float32Array(len(0.07));
  popShape(pop, rate, rng);
  const claps = new Float32Array(len(2.5));
  yield* applause(claps, rate, rng);
  return { rate, white, brown, wander: wanderData, pop, applause: claps };
}

/** Brown noise with a gentle leak so it does not drift, scaled to about -1..1. */
export function* brownNoise(d: Float32Array, rng: Rng): Generator<void> {
  let v = 0;
  let peak = 1e-6;
  for (let i = 0; i < d.length; i++) {
    if ((i & (CHUNK - 1)) === 0) yield;
    v = v * 0.998 + (rng() * 2 - 1) * 0.06;
    d[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  for (let i = 0; i < d.length; i++) d[i] = (d[i] ?? 0) / peak;
}

/** Smoothly interpolated random values, `hz` new targets a second, -1..1. Loops without a seam. */
export function* wander(
  d: Float32Array,
  sampleRate: number,
  hz: number,
  rng: Rng,
): Generator<void> {
  const step = Math.max(1, Math.round(sampleRate / hz));
  const knots = Math.max(2, Math.ceil(d.length / step));
  const vals: number[] = [];
  for (let k = 0; k < knots; k++) vals.push(rng() * 2 - 1);
  for (let i = 0; i < d.length; i++) {
    if ((i & (CHUNK - 1)) === 0) yield;
    const k = Math.floor(i / step);
    const t = (i - k * step) / step;
    const a = vals[k % knots] ?? 0;
    const b = vals[(k + 1) % knots] ?? 0;
    const s = (1 - Math.cos(t * Math.PI)) / 2;
    d[i] = a + (b - a) * s;
  }
}

/** A single exhaust pop: a sharp noisy crack over a short low thud. */
function popShape(d: Float32Array, sampleRate: number, rng: Rng): void {
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t / 0.009);
    lp += (rng() * 2 - 1 - lp) * 0.35;
    const thud = Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t / 0.018);
    d[i] = clamp(lp * 1.6 * env + 0.6 * thud, -1, 1);
  }
}

/** Many single claps at random times, each a few milliseconds of bright noise. */
function* applause(d: Float32Array, sampleRate: number, rng: Rng): Generator<void> {
  const claps = Math.round((d.length / sampleRate) * 260);
  const len = Math.round(sampleRate * 0.012);
  for (let c = 0; c < claps; c++) {
    if (c % 25 === 0) yield;
    const at = Math.floor(rng() * (d.length - len));
    const amp = 0.25 + 0.75 * rng();
    const decay = sampleRate * (0.002 + rng() * 0.003);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const n = rng() * 2 - 1;
      const hp = n - last;
      last = n;
      const j = at + i;
      d[j] = (d[j] ?? 0) + hp * amp * Math.exp(-i / decay) * 0.35;
    }
  }
  let peak = 1e-6;
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < d.length; i++) d[i] = (d[i] ?? 0) / peak;
}
