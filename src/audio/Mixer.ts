import { clamp } from '@/core/math';
import { mulberry32, type Rng } from '@/core/rng';
import { filterNode, gainNode, loopNode, Smoothed } from './Smoothed';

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
  ) {
    this.rng = mulberry32(seed);
    const rate = ctx.sampleRate;
    this.white = this.buffer(3, (d) => {
      for (let i = 0; i < d.length; i++) d[i] = this.rng() + this.rng() - 1;
    });
    this.brown = this.buffer(4, (d) => brownNoise(d, this.rng));
    this.wander = this.buffer(4, (d) => wander(d, rate, 30, this.rng));
    this.pop = this.buffer(0.07, (d) => popShape(d, rate, this.rng));
    this.applause = this.buffer(2.5, (d) => applause(d, rate, this.rng));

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

  private buffer(seconds: number, fill: (d: Float32Array) => void): AudioBuffer {
    const b = this.ctx.createBuffer(
      1,
      Math.max(1, Math.round(seconds * this.ctx.sampleRate)),
      this.ctx.sampleRate,
    );
    fill(b.getChannelData(0));
    return b;
  }
}

/** Brown noise with a gentle leak so it does not drift, scaled to about -1..1. */
export function brownNoise(d: Float32Array, rng: Rng): void {
  let v = 0;
  let peak = 1e-6;
  for (let i = 0; i < d.length; i++) {
    v = v * 0.998 + (rng() * 2 - 1) * 0.06;
    d[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  for (let i = 0; i < d.length; i++) d[i] = (d[i] ?? 0) / peak;
}

/** Smoothly interpolated random values, `hz` new targets a second, -1..1. Loops without a seam. */
export function wander(d: Float32Array, sampleRate: number, hz: number, rng: Rng): void {
  const step = Math.max(1, Math.round(sampleRate / hz));
  const knots = Math.max(2, Math.ceil(d.length / step));
  const vals: number[] = [];
  for (let k = 0; k < knots; k++) vals.push(rng() * 2 - 1);
  for (let i = 0; i < d.length; i++) {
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
function applause(d: Float32Array, sampleRate: number, rng: Rng): void {
  const claps = Math.round((d.length / sampleRate) * 260);
  const len = Math.round(sampleRate * 0.012);
  for (let c = 0; c < claps; c++) {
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
