import type { Mixer } from './Mixer';
import { filterNode, gainNode } from './Smoothed';

/**
 * Short synthesized one-shots for the outdoor bed: birds, pigeons, horns, cheers and the circuit announcer.
 * Each builds a few nodes that stop by themselves. `level` is linear gain.
 */

/** An envelope that rises to `peak` in `attack` s, holds, and falls with time constant `release`. */
function envelope(
  g: GainNode,
  at: number,
  peak: number,
  attack: number,
  hold: number,
  release: number,
): void {
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.setTargetAtTime(0, at + attack + hold, release);
}

/** A herring gull's laughing call: two to four falling "kyow" notes. */
export function gull(mix: Mixer, out: AudioNode, at: number, level: number): number {
  const ctx = mix.ctx;
  const rng = mix.rng;
  const notes = 2 + Math.floor(rng() * 3);
  const band = filterNode(ctx, 'bandpass', 1900, 1.8);
  band.connect(out);
  let t = at;
  for (let i = 0; i < notes; i++) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const top = 1900 + rng() * 500;
    o.frequency.setValueAtTime(top * 0.75, t);
    o.frequency.linearRampToValueAtTime(top, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(top * 0.55, t + 0.28);
    const g = gainNode(ctx, 0);
    envelope(g, t, level * (1 - i * 0.15), 0.02, 0.12, 0.06);
    o.connect(g).connect(band);
    o.start(t);
    o.stop(t + 0.6);
    t += 0.3 + rng() * 0.12;
  }
  return t - at;
}

/** A small songbird: a few quick rising chirps. */
export function chirp(mix: Mixer, out: AudioNode, at: number, level: number): void {
  const ctx = mix.ctx;
  const rng = mix.rng;
  const n = 3 + Math.floor(rng() * 4);
  const base = 3200 + rng() * 1600;
  for (let i = 0; i < n; i++) {
    const t = at + i * (0.08 + rng() * 0.05);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * (1.25 + rng() * 0.3), t + 0.05);
    const g = gainNode(ctx, 0);
    envelope(g, t, level, 0.008, 0.03, 0.015);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.15);
  }
}

/** Pigeons taking off: a burst of wing claps slowing down. */
export function flap(mix: Mixer, out: AudioNode, at: number, level: number): void {
  const ctx = mix.ctx;
  const rng = mix.rng;
  const band = filterNode(ctx, 'bandpass', 1100, 0.9);
  band.connect(out);
  const n = 7 + Math.floor(rng() * 6);
  let t = at;
  for (let i = 0; i < n; i++) {
    const s = ctx.createBufferSource();
    s.buffer = mix.white;
    const g = gainNode(ctx, 0);
    envelope(g, t, level * (1 - i / (n + 2)), 0.004, 0.012, 0.012);
    s.connect(g).connect(band);
    s.start(t, rng() * 2);
    s.stop(t + 0.1);
    t += 0.075 + i * 0.006;
  }
}

/** A rock dove's coo: two soft falling notes. */
export function coo(mix: Mixer, out: AudioNode, at: number, level: number): void {
  const ctx = mix.ctx;
  for (let i = 0; i < 2; i++) {
    const t = at + i * 0.55;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(430, t);
    o.frequency.exponentialRampToValueAtTime(340, t + 0.4);
    const g = gainNode(ctx, 0);
    envelope(g, t, level, 0.08, 0.2, 0.08);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.8);
  }
}

/** A car horn a few streets away: one or two honks, muffled. */
export function carHorn(mix: Mixer, out: AudioNode, at: number, level: number): void {
  const ctx = mix.ctx;
  const rng = mix.rng;
  const lp = filterNode(ctx, 'lowpass', 1000, 0.7);
  lp.connect(out);
  const honks = rng() < 0.5 ? 1 : 2;
  for (let h = 0; h < honks; h++) {
    const t = at + h * 0.32;
    const len = 0.18 + rng() * 0.25;
    for (const f of [405, 510]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      const g = gainNode(ctx, 0);
      envelope(g, t, level, 0.01, len, 0.03);
      o.connect(g).connect(lp);
      o.start(t);
      o.stop(t + len + 0.3);
    }
  }
}

/** A fan's air horn in the stands: a bright major chord for about a second. */
export function airHorn(mix: Mixer, out: AudioNode, at: number, level: number): void {
  const ctx = mix.ctx;
  const band = filterNode(ctx, 'bandpass', 1400, 0.6);
  band.connect(out);
  const len = 0.7 + mix.rng() * 0.6;
  for (const f of [466, 587, 698]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 0.97, at);
    o.frequency.linearRampToValueAtTime(f, at + 0.06);
    const g = gainNode(ctx, 0);
    envelope(g, at, level / 3, 0.03, len, 0.05);
    o.connect(g).connect(band);
    o.start(at);
    o.stop(at + len + 0.4);
  }
}

/** The crowd rises as a car goes by: a swell of voices and applause. */
export function cheer(mix: Mixer, out: AudioNode, at: number, level: number): void {
  const ctx = mix.ctx;
  const rng = mix.rng;
  const voices = ctx.createBufferSource();
  voices.buffer = mix.white;
  const vg = gainNode(ctx, 0);
  envelope(vg, at, level, 0.35, 0.5, 0.6);
  voices
    .connect(filterNode(ctx, 'bandpass', 850, 0.8))
    .connect(vg)
    .connect(out);
  voices.start(at, rng() * 2);
  voices.stop(at + 4);
  const clap = ctx.createBufferSource();
  clap.buffer = mix.applause;
  const cg = gainNode(ctx, 0);
  envelope(cg, at + 0.2, level * 0.8, 0.3, 0.9, 0.5);
  clap.connect(cg).connect(out);
  clap.start(at + 0.2, rng() * 1.5);
  clap.stop(at + 2.5);
}

/** The whole crowd at lights out: a long swell of voices with applause under it. */
export function roar(mix: Mixer, out: AudioNode, at: number, level: number): void {
  const ctx = mix.ctx;
  const rng = mix.rng;
  for (const [f, q, share] of [
    [600, 0.7, 1],
    [1500, 1.2, 0.6],
  ] as const) {
    const s = ctx.createBufferSource();
    s.buffer = mix.white;
    s.loop = true;
    const g = gainNode(ctx, 0);
    envelope(g, at, level * share, 0.7, 2.6, 1.2);
    s.connect(filterNode(ctx, 'bandpass', f, q))
      .connect(g)
      .connect(out);
    s.start(at, rng() * 2);
    s.stop(at + 8);
  }
  const clap = ctx.createBufferSource();
  clap.buffer = mix.applause;
  clap.loop = true;
  const cg = gainNode(ctx, 0);
  envelope(cg, at + 0.3, level * 0.9, 0.6, 2.5, 1);
  clap.connect(cg).connect(out);
  clap.start(at + 0.3, rng() * 1.5);
  clap.stop(at + 8);
}

/** Vowel formants (Hz), enough for a voice on a loudspeaker that says nothing in particular. */
const VOWELS: readonly (readonly [number, number])[] = [
  [730, 1090],
  [530, 1840],
  [390, 1990],
  [570, 840],
  [440, 1020],
  [660, 1700],
];

/**
 * The circuit announcer far off on the PA: a buzzy voice through moving vowel formants, chopped into
 * syllables, thinned by a loudspeaker band and smeared by a slap echo. No words.
 */
export function announcer(mix: Mixer, out: AudioNode, at: number, level: number): number {
  const ctx = mix.ctx;
  const rng = mix.rng;
  const seconds = 2 + rng() * 2.5;
  const voice = ctx.createOscillator();
  voice.type = 'sawtooth';
  const f1 = filterNode(ctx, 'bandpass', 600, 6);
  const f2 = filterNode(ctx, 'bandpass', 1500, 8);
  const syll = gainNode(ctx, 0);
  const speaker = filterNode(ctx, 'bandpass', 1300, 0.7);
  const slap = ctx.createDelay(0.5);
  slap.delayTime.value = 0.21;
  const slapG = gainNode(ctx, 0.4);
  voice.connect(f1).connect(syll);
  voice.connect(f2).connect(gainNode(ctx, 0.6)).connect(syll);
  syll.connect(speaker).connect(out);
  speaker.connect(slap).connect(slapG).connect(out);
  let t = at;
  let pitch = 125 + rng() * 30;
  while (t < at + seconds) {
    const len = 0.12 + rng() * 0.16;
    const [a, b] = VOWELS[Math.floor(rng() * VOWELS.length)] ?? [600, 1500];
    f1.frequency.setTargetAtTime(a, t, 0.02);
    f2.frequency.setTargetAtTime(b, t, 0.02);
    pitch = Math.min(170, Math.max(105, pitch + (rng() - 0.55) * 18));
    voice.frequency.setTargetAtTime(pitch, t, 0.03);
    syll.gain.setTargetAtTime(level, t, 0.015);
    syll.gain.setTargetAtTime(level * 0.15, t + len * 0.8, 0.02);
    t += len + (rng() < 0.15 ? 0.25 : 0.03);
  }
  syll.gain.setTargetAtTime(0, t, 0.05);
  voice.start(at);
  voice.stop(t + 0.6);
  return t - at;
}
