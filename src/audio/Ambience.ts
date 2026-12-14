import { clamp } from '@/core/math';
import { airHorn, announcer, carHorn, cheer, chirp, coo, flap, gull, roar } from './calls';
import type { Mixer } from './Mixer';
import { filterNode, gainNode, loopNode, Smoothed } from './Smoothed';
import type { ZoneWeights } from './soundscape';

/** How often each one-shot happens at full weight of its zone, per second. */
const RATES = {
  gull: 0.16,
  chirp: 0.4,
  flap: 0.07,
  coo: 0.09,
  carHorn: 0.035,
  airHorn: 0.05,
  cheer: 0.04,
  announcer: 0.05,
} as const;

/**
 * Baku around the track, crossfaded by where the player is (SoundscapeMap): Caspian surf and gusty wind on
 * the seafront, leaves and songbirds in the gardens, pigeons and stone echo in the Old City, the crowd and the
 * announcer at the grandstands, and a low city hum everywhere. All synthesized from the mixer's shared noise.
 * Kept well under the engines.
 */
export class Ambience {
  private readonly wind: Smoothed;
  private readonly windHz: Smoothed;
  private readonly windLow: Smoothed;
  private readonly whistle: Smoothed;
  private readonly surfZone: Smoothed;
  private readonly surfEnv: AudioParam;
  private readonly foamEnv: AudioParam;
  private readonly leaves: Smoothed;
  private readonly crowd: Smoothed;
  private readonly city: Smoothed;
  private gust = 0.4;
  private gustTarget = 0.4;
  private nextGust = 0;
  private nextWave = 0;
  private talkUntil = 0;

  constructor(
    private readonly mix: Mixer,
    private readonly out: AudioNode = mix.ambience,
  ) {
    const ctx = mix.ctx;
    const white = mix.whiteLoop;
    const brown = mix.brownLoop;

    const windBand = filterNode(ctx, 'bandpass', 450, 0.6);
    const windG = gainNode(ctx, 0);
    white.connect(windBand).connect(windG).connect(out);
    const windLowG = gainNode(ctx, 0);
    brown
      .connect(filterNode(ctx, 'lowpass', 220))
      .connect(windLowG)
      .connect(out);
    const whistleBand = filterNode(ctx, 'bandpass', 900, 14);
    const whistleG = gainNode(ctx, 0);
    white.connect(whistleBand).connect(whistleG).connect(out);
    loopNode(ctx, mix.wander, 0.3).connect(gainNode(ctx, 140)).connect(whistleBand.frequency);

    const surfZone = gainNode(ctx, 0);
    surfZone.connect(out);
    const surfEnv = gainNode(ctx, 0.1);
    brown
      .connect(filterNode(ctx, 'lowpass', 650, 0.5))
      .connect(surfEnv)
      .connect(surfZone);
    const foamEnv = gainNode(ctx, 0.02);
    white
      .connect(filterNode(ctx, 'highpass', 2400))
      .connect(foamEnv)
      .connect(surfZone);

    const leavesG = gainNode(ctx, 0);
    white
      .connect(filterNode(ctx, 'highpass', 3000))
      .connect(filterNode(ctx, 'lowpass', 8000))
      .connect(leavesG)
      .connect(out);

    // a crowd: broadband voices whose level wanders like many people talking at once
    const crowdAm = gainNode(ctx, 0.65);
    loopNode(ctx, mix.wander, 2.9).connect(gainNode(ctx, 0.35)).connect(crowdAm.gain);
    const crowdG = gainNode(ctx, 0);
    white.connect(filterNode(ctx, 'bandpass', 650, 0.7)).connect(crowdAm);
    white
      .connect(filterNode(ctx, 'bandpass', 1700, 1.6))
      .connect(gainNode(ctx, 0.5))
      .connect(crowdAm);
    crowdAm.connect(crowdG).connect(out);

    const cityG = gainNode(ctx, 0);
    brown
      .connect(filterNode(ctx, 'lowpass', 160))
      .connect(cityG)
      .connect(out);
    white
      .connect(filterNode(ctx, 'bandpass', 380, 0.5))
      .connect(gainNode(ctx, 1.2))
      .connect(cityG);

    this.wind = new Smoothed(windG.gain, 0.6);
    this.windHz = new Smoothed(windBand.frequency, 0.8);
    this.windLow = new Smoothed(windLowG.gain, 0.6);
    this.whistle = new Smoothed(whistleG.gain, 0.6);
    this.surfZone = new Smoothed(surfZone.gain, 0.8);
    this.surfEnv = surfEnv.gain;
    this.foamEnv = foamEnv.gain;
    this.leaves = new Smoothed(leavesG.gain, 0.5);
    this.crowd = new Smoothed(crowdG.gain, 0.4);
    this.city = new Smoothed(cityG.gain, 0.8);
  }

  /**
   * @param z zone weights where the listener is
   * @param excite 0..1, cars going past the stands right now: the crowd rises
   */
  update(z: ZoneWeights, excite: number, time: number, dt: number): void {
    const rng = this.mix.rng;
    // the Khazri and the Gilavar: Baku is never still; gusts every few seconds, strongest by the sea
    if (time >= this.nextGust) {
      this.gustTarget = 0.15 + 0.85 * rng() ** 1.5;
      this.nextGust = time + 1.5 + rng() * 3;
    }
    this.gust += (this.gustTarget - this.gust) * (1 - Math.exp(-dt / 1.2));
    const windy = (0.35 + 0.65 * z.sea) * (0.25 + 0.75 * this.gust);
    this.wind.set(0.3 * windy, time);
    this.windHz.set(320 + 520 * this.gust, time);
    this.windLow.set(0.035 * windy, time);
    this.whistle.set(0.035 * windy * this.gust, time);
    this.leaves.set(0.07 * z.park * (0.3 + 0.7 * this.gust), time);
    this.city.set(0.03 * z.city, time);
    this.crowd.set(0.09 * z.crowd * (0.6 + 0.8 * clamp(excite, 0, 1)), time);
    this.surfZone.set(0.32 * z.sea, time);
    if (time >= this.nextWave) {
      const a = 0.55 + 0.45 * rng();
      this.surfEnv.setTargetAtTime(a, time, 0.8);
      this.surfEnv.setTargetAtTime(0.1, time + 1.5, 1.3);
      this.foamEnv.setTargetAtTime(0.25 * a, time + 0.6, 0.3);
      this.foamEnv.setTargetAtTime(0.02, time + 1.3, 0.9);
      this.nextWave = time + 4 + rng() * 4.5;
    }

    const chance = (rate: number, weight: number): boolean => rng() < rate * weight * dt;
    const at = time + rng() * dt;
    if (chance(RATES.gull, z.sea)) gull(this.mix, this.place(), at, 0.05 + 0.05 * rng());
    if (chance(RATES.chirp, z.park)) chirp(this.mix, this.place(), at, 0.02 + 0.025 * rng());
    if (chance(RATES.flap, z.stone)) flap(this.mix, this.place(), at, 0.08 + 0.06 * rng());
    if (chance(RATES.coo, z.stone)) coo(this.mix, this.place(), at, 0.03);
    if (chance(RATES.carHorn, z.city)) carHorn(this.mix, this.place(), at, 0.012 + 0.015 * rng());
    if (chance(RATES.airHorn, z.crowd)) airHorn(this.mix, this.place(), at, 0.035);
    if (chance(RATES.cheer + excite * 0.6, z.crowd))
      cheer(this.mix, this.place(), at, 0.07 * z.crowd);
    if (time > this.talkUntil && chance(RATES.announcer, z.crowd))
      this.talkUntil = at + announcer(this.mix, this.place(0.3), at, 0.05) + 4;
  }

  /** The circuit announcer starts talking now if not already (the cars are on the grid). */
  announce(time: number): void {
    if (time < this.talkUntil) return;
    this.talkUntil = time + announcer(this.mix, this.place(0.3), time, 0.06) + 1.5;
  }

  /** Lights out: the stands erupt, horns and all. */
  roar(time: number): void {
    roar(this.mix, this.place(0.2), time, 0.16);
    airHorn(this.mix, this.place(), time + 0.4, 0.05);
    airHorn(this.mix, this.place(), time + 1.1, 0.04);
  }

  /** A stereo position somewhere around the listener for a one-shot. */
  private place(spread = 0.8): AudioNode {
    const p = this.mix.ctx.createStereoPanner();
    p.pan.value = (this.mix.rng() * 2 - 1) * spread;
    p.connect(this.out);
    return p;
  }
}
