import type { Mixer } from './Mixer';
import { filterNode, gainNode } from './Smoothed';

/** Two hits closer together than this are heard as one, seconds. */
const MIN_GAP = 0.05;

/**
 * One-shot crashes: a low thud (the tub and the barrier), a crunch of band-passed noise (carbon and steel)
 * and a short bright crack. Harder hits are louder, longer and brighter. Built per hit from the shared noise
 * buffer; the nodes free themselves when they stop.
 */
export class ImpactSounds {
  private last = -1;

  constructor(
    private readonly mix: Mixer,
    private readonly out: AudioNode = mix.hits,
  ) {}

  /**
   * @param level 0..1 from mapping.impactLevel
   * @param pan -1..1
   * @param gain distance attenuation, 1 = the player's own car
   */
  hit(level: number, pan: number, gain: number, time: number): void {
    if (level <= 0.01 || gain <= 0.01) return;
    if (time - this.last < MIN_GAP) return;
    this.last = time;
    const ctx = this.mix.ctx;
    const rng = this.mix.rng;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    panner.connect(this.out);
    const loud = gain * (0.25 + 0.75 * level);

    const thud = ctx.createOscillator();
    thud.frequency.setValueAtTime(95 + 40 * level, time);
    thud.frequency.exponentialRampToValueAtTime(38, time + 0.18);
    const thudG = gainNode(ctx, 0);
    thudG.gain.setValueAtTime(0, time);
    thudG.gain.linearRampToValueAtTime(0.9 * loud, time + 0.004);
    thudG.gain.setTargetAtTime(0, time + 0.01, 0.05 + 0.08 * level);
    thud.connect(thudG).connect(panner);
    thud.start(time);
    thud.stop(time + 0.8);

    const crunch = ctx.createBufferSource();
    crunch.buffer = this.mix.white;
    crunch.playbackRate.value = 0.6 + 0.5 * rng();
    const band = filterNode(ctx, 'bandpass', 700 + 2200 * level, 0.7);
    const crunchG = gainNode(ctx, 0);
    crunchG.gain.setValueAtTime(0, time);
    crunchG.gain.linearRampToValueAtTime(0.75 * loud, time + 0.003);
    crunchG.gain.setTargetAtTime(0, time + 0.02, 0.04 + 0.12 * level);
    crunch.connect(band).connect(crunchG).connect(panner);
    crunch.start(time, rng() * 2);
    crunch.stop(time + 1.2);

    if (level > 0.25) {
      const crack = ctx.createBufferSource();
      crack.buffer = this.mix.white;
      const hp = filterNode(ctx, 'highpass', 3200, 0.7);
      const crackG = gainNode(ctx, 0);
      crackG.gain.setValueAtTime(0.5 * loud, time);
      crackG.gain.setTargetAtTime(0, time + 0.005, 0.02);
      crack.connect(hp).connect(crackG).connect(panner);
      crack.start(time, rng() * 2);
      crack.stop(time + 0.3);
    }
  }
}
