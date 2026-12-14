import type { RaceEvent } from '@/race/RaceControl';
import type { Car } from '@/sim/Car';
import { NO_INPUT, type CarInput } from '@/sim/types';
import { InputDecoder, InputEncoder, INPUT_SCALE } from './inputCodec';
import { REPLAY_VERSION, stateHash, type Json, type Replay } from './Replay';

/**
 * What the game loop lets a replay see and do (GameOptions.inputs): before each simulation step it may read
 * the inputs (recording) or replace them (playback); after race control's step it hears its events.
 * Pure: no DOM, no clock.
 */
export interface InputTap {
  /** the tap gives every car's input; the drivers are not asked */
  readonly replaying: boolean;
  /** Before the step that starts at `tick`: `inputs[i]` drives car i; read or rewrite in place. */
  step(tick: number, inputs: (CarInput | undefined)[], cars: readonly Car[]): void;
  /** After race control's step, what it announced; `tick` is the simulation tick after the step. */
  observe?(events: readonly RaceEvent[], tick: number): void;
  /** Extra simulation steps to run in this frame (a seek). */
  extraSteps?(): number;
}

/** Recording stops at this much input data (about 25 min of a 20-car race), bytes. */
export const MAX_RECORD_BYTES = 48 * 1024 * 1024;

export interface RecorderSetup {
  readonly track: string;
  /** the game options as plain JSON (or given later with `describe`, once the game is built) */
  readonly options?: { readonly [key: string]: Json };
  readonly raceLaps?: number;
  readonly maxBytes?: number;
}

/** Records every car's input of every tick, quantised, and feeds the quantised inputs to the simulation. */
export class ReplayRecorder implements InputTap {
  readonly replaying = false;
  /** made at the first step, for as many cars as there are */
  private encoder: InputEncoder | null = null;
  private options: { readonly [key: string]: Json };
  private raceLaps: number;
  private startTick: number | null = null;
  private readonly laps: number[] = [];
  private truncated = false;
  private hash: string | null = null;
  private lastCars: readonly Car[] = [];

  constructor(private readonly setup: RecorderSetup) {
    this.options = setup.options ?? {};
    this.raceLaps = setup.raceLaps ?? 0;
  }

  /** The race the replay starts: game options as plain JSON and the race distance. */
  describe(options: { readonly [key: string]: Json }, raceLaps: number): void {
    this.options = options;
    this.raceLaps = raceLaps;
  }

  /** Ticks recorded so far. */
  get ticks(): number {
    return this.encoder?.ticks ?? 0;
  }

  get bytes(): number {
    return this.encoder?.size ?? 0;
  }

  get stopped(): boolean {
    return this.truncated;
  }

  step(tick: number, inputs: (CarInput | undefined)[], cars: readonly Car[]): void {
    this.lastCars = cars;
    if (this.truncated) return;
    this.startTick ??= tick;
    const encoder = (this.encoder ??= new InputEncoder(cars.length));
    if (tick !== this.startTick + encoder.ticks) return;
    if (encoder.size > (this.setup.maxBytes ?? MAX_RECORD_BYTES)) {
      // the replay ends here: its check is the state before this step
      this.truncated = true;
      this.hash = stateHash(cars);
      return;
    }
    const canonical = encoder.encode(inputs);
    canonical.forEach((input, i) => (inputs[i] = input));
  }

  observe(events: readonly RaceEvent[], tick: number): void {
    if (this.truncated) return;
    for (const e of events) if (e.type === 'lap' && e.lap > this.laps.length) this.laps.push(tick);
  }

  /**
   * The replay so far. Call between steps: the hash is taken from the cars as they stand now, which is the
   * state after the last recorded step.
   */
  finish(created: string, cars: readonly Car[] = this.lastCars): Replay {
    return {
      header: {
        v: REPLAY_VERSION,
        track: this.setup.track,
        options: this.options,
        cars: this.encoder?.cars ?? cars.length,
        startTick: this.startTick ?? 0,
        ticks: this.ticks,
        scale: INPUT_SCALE,
        hash: this.hash ?? stateHash(cars),
        laps: [...this.laps],
        raceLaps: this.raceLaps,
        truncated: this.truncated,
        created,
      },
      frames: this.encoder?.bytes() ?? new Uint8Array(0),
    };
  }
}

/** Default steps a seek adds per frame. */
const SEEK_CHUNK = 480;

/** Plays a replay's inputs back, checks the end state and can run fast to a later tick (seek). */
export class ReplayPlayer implements InputTap {
  readonly replaying = true;
  private readonly decoder: InputDecoder;
  private target: number | null = null;
  /** null until the end is reached; then whether the cars ended in the recorded state */
  verified: boolean | null = null;
  /** hash of the cars at the end of the replay, once reached */
  endHash: string | null = null;
  seekChunk = SEEK_CHUNK;
  /** Told before every step, with the step's tick, while the state is the one between two steps (rewind). */
  onStep: ((tick: number) => void) | null = null;

  constructor(readonly replay: Replay) {
    const h = replay.header;
    this.decoder = new InputDecoder(replay.frames, h.cars, h.ticks);
  }

  get startTick(): number {
    return this.replay.header.startTick;
  }

  get endTick(): number {
    return this.replay.header.startTick + this.replay.header.ticks;
  }

  /** The tick the next decoded input is for. */
  get tick(): number {
    return this.startTick + this.decoder.tick;
  }

  get ended(): boolean {
    return this.decoder.tick >= this.replay.header.ticks;
  }

  /** Run fast to `tick` (only forwards: the inputs are a stream). */
  seekTo(tick: number): void {
    this.target = Math.min(this.endTick, Math.max(this.tick, Math.round(tick)));
  }

  /** A seek is running. */
  get seeking(): boolean {
    return this.target !== null && this.tick < this.target;
  }

  extraSteps(): number {
    if (this.target === null) return 0;
    const left = this.target - this.tick;
    if (left <= 0) {
      this.target = null;
      return 0;
    }
    return Math.min(left, this.seekChunk);
  }

  step(tick: number, inputs: (CarInput | undefined)[], cars: readonly Car[]): void {
    this.onStep?.(tick);
    this.check(cars, tick);
    const next = tick === this.tick ? this.decoder.next() : null;
    for (let i = 0; i < cars.length; i++) inputs[i] = next?.[i] ?? NO_INPUT;
  }

  /** Compare the cars with the recorded end state once the last recorded step is done. */
  check(cars: readonly Car[], tick: number): void {
    if (this.verified !== null || tick !== this.endTick || !this.ended) return;
    this.endHash = stateHash(cars);
    const want = this.replay.header.hash;
    this.verified = want !== null && want === this.endHash;
  }

  /** Lap of the leader at a tick (1-based), from the recorded lap ticks. */
  lapAt(tick: number): number {
    const laps = this.replay.header.laps;
    let n = 0;
    while (n < laps.length && (laps[n] ?? Infinity) <= tick) n++;
    return Math.min(this.replay.header.raceLaps, n + 1);
  }

  /** The ticks a rewind keeps a snapshot at: the first recorded step and every lap start of the leader. */
  get marks(): number[] {
    return [this.startTick, ...this.replay.header.laps.filter((t) => t > this.startTick)];
  }

  /** Tick at which the leader starts lap `lap` (1-based); lap 1 starts at the first recorded tick. */
  lapStart(lap: number): number {
    if (lap <= 1) return this.startTick;
    return this.replay.header.laps[lap - 2] ?? this.endTick;
  }
}
