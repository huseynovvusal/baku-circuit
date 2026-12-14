import { mulberry32 } from '@/core/rng';

/**
 * Harmonic recipes for the engine, built on one engine cycle (two crank revolutions). In a V6 four-stroke the
 * six cylinders fire once each per cycle, so harmonic 6 is the firing frequency (crank order 3) and its
 * multiples carry most of the energy. Harmonics 3, 9, 15.. (odd multiples of half the firing rate) come from
 * the two banks breathing differently and give the exhaust its rasp. Every other harmonic is the small
 * cylinder-to-cylinder difference that keeps a real engine from sounding like a pure synth tone.
 */
export type EngineWaveKind = 'press' | 'over';

export const ENGINE_HARMONICS = 96;

/**
 * Amplitude and phase of harmonics 1..count (index 0 is DC and stays 0). Deterministic for a seed.
 * 'press' is the engine on load: bright, strong rasp. 'over' is the overrun: darker, more low burble.
 */
export function engineHarmonics(
  kind: EngineWaveKind,
  count = ENGINE_HARMONICS,
  seed = 11,
): { amp: Float32Array; phase: Float32Array } {
  const rng = mulberry32(seed + (kind === 'press' ? 0 : 101));
  const amp = new Float32Array(count + 1);
  const phase = new Float32Array(count + 1);
  const tilt = kind === 'press' ? 0.55 : 1.15;
  for (let k = 1; k <= count; k++) {
    let a: number;
    if (k % 6 === 0) a = 1;
    else if (k % 3 === 0) a = kind === 'press' ? 0.62 : 0.4;
    else if (k % 2 === 0) a = 0.16 + 0.1 * rng();
    else a = 0.09 + 0.08 * rng();
    // the low burble of a lifted engine
    if (kind === 'over' && k <= 4) a += 0.35 / k;
    // the exhaust resonance: a broad lift around the 3rd to 5th firing harmonic
    const bump = Math.exp(-(((k - 24) / 12) ** 2));
    a *= (6 / Math.max(k, 6)) ** tilt * (1 + (kind === 'press' ? 0.8 : 0.3) * bump);
    amp[k] = a;
    phase[k] = rng() * Math.PI * 2;
  }
  return { amp, phase };
}

/** The recipe as a Web Audio PeriodicWave (normalised by the browser). */
export function engineWave(ctx: BaseAudioContext, kind: EngineWaveKind): PeriodicWave {
  const { amp, phase } = engineHarmonics(kind);
  const real = new Float32Array(amp.length);
  const imag = new Float32Array(amp.length);
  for (let k = 1; k < amp.length; k++) {
    const a = amp[k] ?? 0;
    const p = phase[k] ?? 0;
    real[k] = a * Math.cos(p);
    imag[k] = a * Math.sin(p);
  }
  return ctx.createPeriodicWave(real, imag);
}
