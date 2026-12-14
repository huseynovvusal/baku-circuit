import { CUT_SECONDS, type EngineModel } from './EngineModel';
import { eventsDue, type EngineTone } from './mapping';
import type { Mixer } from './Mixer';
import { filterNode, gainNode, loopNode, oscNode, Smoothed } from './Smoothed';
import { engineWave } from './waves';

/** Exhaust pops per second at full crackle. */
const POPS_PER_SECOND = 26;
/** Pitch wander of the two on-load layers, cents: the cylinders never fire quite evenly. */
const JITTER_CENTS = 14;

/**
 * The player's power unit. Three harmonic layers (on load, a slightly detuned twin, overrun) carry the
 * firing-order spectrum; exhaust noise pulsed at the firing frequency adds the rasp; turbo whistle and the
 * MGU-K whine sit on top. Shift cuts, the limiter and the overrun pops are gain events scheduled on the audio
 * clock. All parameters glide (Smoothed), nothing steps.
 */
export class EngineVoice {
  private readonly press: OscillatorNode;
  private readonly twin: OscillatorNode;
  private readonly over: OscillatorNode;
  private readonly firing: OscillatorNode;
  private readonly whistle: OscillatorNode;
  private readonly whistle2: OscillatorNode;
  private readonly ers: OscillatorNode;
  private readonly limLfo: OscillatorNode;
  private readonly f: Smoothed[];
  private readonly pressGain: Smoothed;
  private readonly overGain: Smoothed;
  private readonly raspGain: Smoothed;
  private readonly raspHz: Smoothed;
  private readonly cutoff: Smoothed;
  private readonly whistleGain: Smoothed;
  private readonly whistleHz: Smoothed;
  private readonly whistle2Hz: Smoothed;
  private readonly ersGain: Smoothed;
  private readonly ersHz: Smoothed;
  private readonly level: Smoothed;
  private readonly limBase: Smoothed;
  private readonly limDepth: Smoothed;
  private readonly cut: AudioParam;
  private readonly popBus: GainNode;
  private readonly dumpFilter: BiquadFilterNode;
  private popDue = 0;

  constructor(
    private readonly mix: Mixer,
    out: AudioNode = mix.engine,
  ) {
    const ctx = mix.ctx;
    const pressWave = engineWave(ctx, 'press');
    this.press = oscNode(ctx, pressWave, 40);
    this.twin = oscNode(ctx, pressWave, 40);
    this.twin.detune.value = 9;
    this.over = oscNode(ctx, engineWave(ctx, 'over'), 40);
    this.firing = oscNode(ctx, 'sine', 240);
    this.whistle = oscNode(ctx, 'sine', 2400);
    this.whistle2 = oscNode(ctx, 'sine', 3600);
    this.ers = oscNode(ctx, 'triangle', 600);
    this.limLfo = oscNode(ctx, 'square', 23);

    const pressG = gainNode(ctx, 0);
    const twinG = gainNode(ctx, 0.45);
    const overG = gainNode(ctx, 0);
    this.press.connect(pressG);
    this.twin.connect(twinG).connect(pressG);
    this.over.connect(overG);

    // uneven firing: a slow pitch wander on each layer and a fast amplitude flutter on the sum
    const jitter = loopNode(ctx, mix.wander, 0.7);
    jitter.connect(gainNode(ctx, JITTER_CENTS)).connect(this.press.detune);
    jitter.connect(gainNode(ctx, -JITTER_CENTS * 0.8)).connect(this.twin.detune);
    jitter.connect(gainNode(ctx, JITTER_CENTS * 0.6)).connect(this.over.detune);

    // exhaust rasp: band-passed noise, opened and closed at the firing frequency
    const raspBand = filterNode(ctx, 'bandpass', 1200, 1.1);
    const raspAm = gainNode(ctx, 0.55);
    const raspG = gainNode(ctx, 0);
    mix.whiteLoop.connect(raspBand).connect(raspAm).connect(raspG);
    this.firing.connect(gainNode(ctx, 0.55)).connect(raspAm.gain);

    const tone = filterNode(ctx, 'lowpass', 3000, 0.9);
    const body = filterNode(ctx, 'peaking', 1700, 0.9, 4);
    const flutter = gainNode(ctx, 1);
    const flutterNoise = filterNode(ctx, 'lowpass', 420);
    mix.whiteLoop.connect(flutterNoise).connect(gainNode(ctx, 0.9)).connect(flutter.gain);
    const cut = gainNode(ctx, 1);
    const lim = gainNode(ctx, 1);
    const limDepth = gainNode(ctx, 0);
    this.limLfo.connect(limDepth).connect(lim.gain);
    const level = gainNode(ctx, 0.5);
    pressG.connect(tone);
    overG.connect(tone);
    raspG.connect(tone);
    tone.connect(body).connect(flutter).connect(cut).connect(lim).connect(level).connect(out);

    const whistleG = gainNode(ctx, 0);
    this.whistle.connect(whistleG);
    this.whistle2.connect(gainNode(ctx, 0.35)).connect(whistleG);
    whistleG.connect(out);
    const ersG = gainNode(ctx, 0);
    this.ers
      .connect(filterNode(ctx, 'lowpass', 4000))
      .connect(ersG)
      .connect(out);

    this.popBus = gainNode(ctx, 0.5);
    this.popBus.connect(filterNode(ctx, 'bandpass', 1100, 0.55)).connect(out);
    this.dumpFilter = filterNode(ctx, 'bandpass', 1900, 1.4);
    this.dumpFilter.connect(out);

    for (const o of [
      this.press,
      this.twin,
      this.over,
      this.firing,
      this.whistle,
      this.whistle2,
      this.ers,
      this.limLfo,
    ])
      o.start();

    const tau = 0.012;
    this.f = [
      new Smoothed(this.press.frequency, tau, 0.0005),
      new Smoothed(this.twin.frequency, tau, 0.0005),
      new Smoothed(this.over.frequency, tau, 0.0005),
      new Smoothed(this.firing.frequency, tau, 0.0005),
    ];
    this.pressGain = new Smoothed(pressG.gain, 0.025);
    this.overGain = new Smoothed(overG.gain, 0.04);
    this.raspGain = new Smoothed(raspG.gain, 0.025);
    this.raspHz = new Smoothed(raspBand.frequency, 0.02);
    this.cutoff = new Smoothed(tone.frequency, 0.03);
    this.whistleGain = new Smoothed(whistleG.gain, 0.12);
    this.whistleHz = new Smoothed(this.whistle.frequency, 0.12);
    this.whistle2Hz = new Smoothed(this.whistle2.frequency, 0.12);
    this.ersGain = new Smoothed(ersG.gain, 0.08);
    this.ersHz = new Smoothed(this.ers.frequency, 0.02);
    this.level = new Smoothed(level.gain, 0.05);
    this.limBase = new Smoothed(lim.gain, 0.01);
    this.limDepth = new Smoothed(limDepth.gain, 0.01);
    this.cut = cut.gain;
  }

  /** Follow the engine model. `time` is the audio clock, `dt` the frame length in seconds. */
  update(m: EngineModel, tone: EngineTone, time: number, dt: number): void {
    const [press, twin, over, firing] = this.f;
    press?.set(tone.cycleHz, time);
    twin?.set(tone.cycleHz, time);
    over?.set(tone.cycleHz, time);
    firing?.set(tone.firingHz, time);
    this.pressGain.set(tone.pressGain, time);
    this.overGain.set(tone.overGain, time);
    this.raspGain.set(tone.raspGain, time);
    this.raspHz.set(tone.raspHz, time);
    this.cutoff.set(tone.cutoffHz, time);
    this.whistleGain.set(tone.whistleGain, time);
    this.whistleHz.set(tone.whistleHz, time);
    this.whistle2Hz.set(tone.whistleHz * 1.51, time);
    this.ersGain.set(tone.ersGain, time);
    this.ersHz.set(tone.ersHz, time);
    this.level.set(tone.level, time);
    // limiter: the square LFO chops the sound between 10 % and full
    this.limBase.set(m.limiter ? 0.55 : 1, time);
    this.limDepth.set(m.limiter ? 0.45 : 0, time);

    if (m.cutStart) {
      // seamless upshift: a short dip, not silence
      this.cut.setTargetAtTime(0.25, time, 0.005);
      this.cut.setTargetAtTime(1, time + CUT_SECONDS, 0.012);
    }
    const [pops, due] = eventsDue(this.popDue, m.crackle * POPS_PER_SECOND, dt);
    this.popDue = due;
    for (let i = 0; i < pops; i++) this.pop(time + this.mix.rng() * dt, 0.35 + 0.65 * m.crackle);
    if (m.dump) this.dumpValve(time, m.boost);
  }

  private pop(at: number, strength: number): void {
    const ctx = this.mix.ctx;
    const rng = this.mix.rng;
    const s = ctx.createBufferSource();
    s.buffer = this.mix.pop;
    s.playbackRate.value = 0.7 + rng() * 0.7;
    const g = gainNode(ctx, strength * (0.4 + 0.6 * rng()));
    s.connect(g).connect(this.popBus);
    s.start(at);
  }

  /** The wastegate dumps boost when the driver lifts: a quick airy whoosh. */
  private dumpValve(at: number, boost: number): void {
    const ctx = this.mix.ctx;
    const s = ctx.createBufferSource();
    s.buffer = this.mix.white;
    const g = gainNode(ctx, 0);
    g.gain.setTargetAtTime(0.09 * boost, at, 0.01);
    g.gain.setTargetAtTime(0, at + 0.05, 0.12);
    s.connect(g).connect(this.dumpFilter);
    s.start(at, this.mix.rng() * 2);
    s.stop(at + 0.8);
  }
}
