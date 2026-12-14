import { kerbHz, type TyreTone } from './mapping';
import type { Mixer } from './Mixer';
import { filterNode, gainNode, loopNode, oscNode, Smoothed } from './Smoothed';

/**
 * What the player's tyres and bodywork do on the road: rolling roar, squeal, the buzz of a kerb and the grind
 * of the car leaning on a barrier.
 *
 * The squeal is two slightly inharmonic tones with a quick vibrato over a narrow band of noise: rubber
 * stick-slip is nearly tonal. The kerb is a saw at speed / ridge spacing, dulled by a low-pass. The scrape
 * is bright band-passed noise with a jerky level.
 */
export class TyreVoice {
  private readonly squealGain: Smoothed;
  private readonly squealHz: Smoothed[];
  private readonly bandHz: Smoothed;
  private readonly rollGain: Smoothed;
  private readonly rollCutoff: Smoothed;
  private readonly kerbGain: Smoothed;
  private readonly kerbHz: Smoothed;
  private readonly scrapeGain: Smoothed;

  constructor(mix: Mixer, out: AudioNode = mix.tyres) {
    const ctx = mix.ctx;
    const tone1 = oscNode(ctx, 'triangle', 1100);
    const tone2 = oscNode(ctx, 'sine', 1100 * 1.47);
    const vibrato = oscNode(ctx, 'sine', 6.5);
    vibrato.connect(gainNode(ctx, 22)).connect(tone1.frequency);
    vibrato.connect(gainNode(ctx, 30)).connect(tone2.frequency);
    const band = filterNode(ctx, 'bandpass', 1200, 7);
    const squeal = gainNode(ctx, 0);
    tone1.connect(gainNode(ctx, 0.55)).connect(squeal);
    tone2.connect(gainNode(ctx, 0.18)).connect(squeal);
    mix.whiteLoop.connect(band).connect(gainNode(ctx, 1.6)).connect(squeal);
    squeal.connect(out);

    const roll = filterNode(ctx, 'lowpass', 300, 0.6);
    const rollG = gainNode(ctx, 0);
    mix.brownLoop.connect(roll).connect(rollG).connect(out);

    const kerb = oscNode(ctx, 'sawtooth', 60);
    const kerbG = gainNode(ctx, 0);
    kerb
      .connect(filterNode(ctx, 'lowpass', 420, 1.2))
      .connect(kerbG)
      .connect(out);

    const grind = filterNode(ctx, 'bandpass', 2900, 1.3);
    const grit = gainNode(ctx, 0.6);
    loopNode(ctx, mix.wander, 2.3).connect(gainNode(ctx, 0.4)).connect(grit.gain);
    const scrapeG = gainNode(ctx, 0);
    mix.whiteLoop.connect(grind).connect(grit).connect(scrapeG).connect(out);
    mix.whiteLoop
      .connect(filterNode(ctx, 'bandpass', 5200, 4))
      .connect(gainNode(ctx, 0.5))
      .connect(scrapeG);

    for (const o of [tone1, tone2, vibrato, kerb]) o.start();
    this.squealGain = new Smoothed(squeal.gain, 0.05);
    this.squealHz = [new Smoothed(tone1.frequency, 0.08), new Smoothed(tone2.frequency, 0.08)];
    this.bandHz = new Smoothed(band.frequency, 0.08);
    this.rollGain = new Smoothed(rollG.gain, 0.1);
    this.rollCutoff = new Smoothed(roll.frequency, 0.1);
    this.kerbGain = new Smoothed(kerbG.gain, 0.03);
    this.kerbHz = new Smoothed(kerb.frequency, 0.03);
    this.scrapeGain = new Smoothed(scrapeG.gain, 0.03);
  }

  /**
   * @param kerb 0..1, how much of the car is on a kerb
   * @param scrape 0..1, how hard the bodywork grinds along a barrier
   */
  update(tone: TyreTone, speed: number, kerb: number, scrape: number, time: number): void {
    this.squealGain.set(tone.squealGain, time);
    const [a, b] = this.squealHz;
    a?.set(tone.squealHz, time);
    b?.set(tone.squealHz * 1.47, time);
    this.bandHz.set(tone.squealHz * 1.1, time);
    this.rollGain.set(tone.rollGain, time);
    this.rollCutoff.set(tone.rollCutoffHz, time);
    this.kerbGain.set(0.28 * kerb * Math.min(1, speed / 20), time);
    this.kerbHz.set(kerbHz(speed), time);
    this.scrapeGain.set(0.3 * scrape, time);
  }
}
