import { clamp } from '@/core/math';
import { mulberry32, type Rng } from '@/core/rng';
import { filterNode, gainNode, loopNode, Smoothed } from './Smoothed';
import { buildingBank, type SoundBank } from './soundBank';

/** Master volume: modest, the engine at full song peaks well below full scale. */
export const MASTER_VOLUME = 0.27;

/**
 * The audio graph's trunk: one bus per kind of sound, a short stone-wall echo for narrow streets, a safety
 * compressor, the master volume and mute. Also owns the shared noise buffers every voice draws from, so
 * nothing is generated per sound.
 */
export class Mixer {
  readonly master: GainNode;
  readonly engine: GainNode;
  readonly cars: GainNode;
  readonly tyres: GainNode;
  readonly hits: GainNode;
  readonly ambience: GainNode;
  /** feeds the street echo; engines and hits send here */
  readonly echoSend: GainNode;
  /** white noise, 3 s */
  readonly white: AudioBuffer;
  /** brown (1/f^2) noise, 4 s: surf, wind, traffic */
  readonly brown: AudioBuffer;
  /** smooth random wander at about 30 Hz, -1..1, 4 s: pitch jitter and voices in a crowd */
  readonly wander: AudioBuffer;
  /** one exhaust pop */
  readonly pop: AudioBuffer;
  /** two and a half seconds of applause */
  readonly applause: AudioBuffer;
  /** shared running noise; voices tap these instead of starting their own */
  readonly whiteLoop: AudioBufferSourceNode;
  readonly brownLoop: AudioBufferSourceNode;
  readonly rng: Rng;
  private readonly volume: Smoothed;
  private readonly echoAmount: Smoothed;
  private muted = false;

  constructor(
    readonly ctx: BaseAudioContext,
    seed = 5,
    volume = MASTER_VOLUME,
    /** noise made ahead of time (in idle slices); made here if not given */
    bank?: SoundBank,
  ) {
    this.rng = mulberry32(seed);
    const nb = bank ?? drain(buildingBank(ctx.sampleRate, seed + 1));
    this.white = this.buffer(nb.white, nb.rate);
    this.brown = this.buffer(nb.brown, nb.rate);
    this.wander = this.buffer(nb.wander, nb.rate);
    this.pop = this.buffer(nb.pop, nb.rate);
    this.applause = this.buffer(nb.applause, nb.rate);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 6;
    comp.ratio.value = 10;
    comp.attack.value = 0.002;
    comp.release.value = 0.15;
    comp.connect(ctx.destination);
    this.master = gainNode(ctx, volume);
    this.master.connect(comp);
    this.volume = new Smoothed(this.master.gain, 0.06);

    const bus = (level: number): GainNode => {
      const g = gainNode(ctx, level);
      g.connect(this.master);
      return g;
    };
    this.engine = bus(1);
    this.cars = bus(0.95);
    this.tyres = bus(0.8);
    this.hits = bus(0.9);
    this.ambience = bus(1.2);

    // two short slap-back delays with a darkening feedback loop: engines between stone walls
    this.echoSend = gainNode(ctx, 0);
    this.echoAmount = new Smoothed(this.echoSend.gain, 0.4);
    const a = ctx.createDelay(0.2);
    a.delayTime.value = 0.047;
    const b = ctx.createDelay(0.2);
    b.delayTime.value = 0.083;
    const dark = filterNode(ctx, 'lowpass', 2600);
    const feedback = gainNode(ctx, 0.33);
    const ret = gainNode(ctx, 0.7);
    this.echoSend.connect(a).connect(dark);
    this.echoSend.connect(b).connect(dark);
    dark.connect(feedback).connect(a);
    dark.connect(ret).connect(this.master);
    this.engine.connect(this.echoSend);
    this.cars.connect(this.echoSend);
    this.hits.connect(this.echoSend);

    this.whiteLoop = loopNode(ctx, this.white, 0);
    this.brownLoop = loopNode(ctx, this.brown, 0);
  }

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean, time: number, volume = MASTER_VOLUME): void {
    this.muted = muted;
    this.volume.set(muted ? 0 : volume, time);
  }

  /** A loud 7 kHz click straight to the output, for checking the sync of a recording. */
  marker(time: number): void {
    const o = this.ctx.createOscillator();
    o.frequency.value = 7000;
    const g = gainNode(this.ctx, 0);
    g.gain.setValueAtTime(0.5, time);
    g.gain.setValueAtTime(0, time + 0.03);
    o.connect(g).connect(this.ctx.destination);
    o.start(time);
    o.stop(time + 0.05);
  }

  /** 0 (open air) .. 1 (between stone walls): how much echo the engines get. */
  setEcho(amount: number, time: number): void {
    this.echoAmount.set(0.55 * clamp(amount, 0, 1), time);
  }

  private buffer(data: Float32Array<ArrayBuffer>, rate: number): AudioBuffer {
    const b = this.ctx.createBuffer(1, Math.max(1, data.length), rate);
    b.copyToChannel(data, 0);
    return b;
  }
}

/** Run a step-by-step build to the end. */
export function drain<T>(steps: Generator<void, T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

