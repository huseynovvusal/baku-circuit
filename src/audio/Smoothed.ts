/**
 * An AudioParam that glides to each new value with a time constant, so per-frame updates never step (no
 * zipper noise). Updates that would not change the value audibly are skipped to keep the event list short.
 */
export class Smoothed {
  private last: number;

  constructor(
    readonly param: AudioParam,
    private readonly tau: number,
    private readonly tolerance = 0.002,
  ) {
    this.last = param.value;
  }

  set(value: number, time: number, tau = this.tau): void {
    const scale = Math.max(Math.abs(value), Math.abs(this.last), 1e-3);
    if (Math.abs(value - this.last) <= this.tolerance * scale) return;
    this.param.setTargetAtTime(value, time, tau);
    this.last = value;
  }

  /** Jump without a glide (for a voice that changes to another car while silent). */
  jump(value: number, time: number): void {
    this.param.cancelScheduledValues(time);
    this.param.setValueAtTime(value, time);
    this.last = value;
  }
}

/** A gain node at `value`. */
export function gainNode(ctx: BaseAudioContext, value: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

export function filterNode(
  ctx: BaseAudioContext,
  type: BiquadFilterType,
  frequency: number,
  q = 0.707,
  gain = 0,
): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = q;
  f.gain.value = gain;
  return f;
}

export function oscNode(
  ctx: BaseAudioContext,
  type: OscillatorType | PeriodicWave,
  frequency: number,
): OscillatorNode {
  const o = ctx.createOscillator();
  if (type instanceof PeriodicWave) o.setPeriodicWave(type);
  else o.type = type;
  o.frequency.value = frequency;
  return o;
}

/** Plays `buffer` in a loop from a random point, forever. */
export function loopNode(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  offset: number,
): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = buffer;
  s.loop = true;
  s.start(0, offset % buffer.duration);
  return s;
}
