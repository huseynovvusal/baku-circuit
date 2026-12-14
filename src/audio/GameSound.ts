import type { Car } from '@/sim/Car';
import type { CarInput, SimEvent } from '@/sim/types';
import type { FrameCapture } from './capture';
import { RaceAudio } from './RaceAudio';
import type { SoundscapeMap } from './soundscape';
import type { StartCue } from './StartSounds';
import type { KerbMap } from './surfaces';
import { buildingBank, type SoundBank } from './soundBank';
import { encodeWav, toBase64 } from './wav';

export interface GameSoundOptions {
  /** the car the listener sits in */
  readonly playerId: number;
  readonly kerbs: KerbMap;
  /** the soundscape build, one sample per step (SoundscapeMap.building); run in idle time from load */
  readonly soundscape: Generator<void, SoundscapeMap>;
  /** the player's engine revs on the grid by itself (demo, recordings) */
  readonly autoRev?: boolean;
}

/** Work done per idle slice while the soundscape map and noise are built, milliseconds. */
const SLICE_MS = 4;
const RECORD_RATE = 48000;

/**
 * The browser side of the race sound. Browsers only allow audio after a user gesture, so nothing plays
 * until the first key press or click; until then `update` does nothing. M mutes and unmutes. The tab going
 * to the background suspends the audio clock, so the engine does not drone on while frames stop. The
 * soundscape map is built in small idle slices from load, so the first key press does not stall a frame.
 *
 * With a FrameCapture (recording mode) there is no gesture and no live output: the sound is scheduled on an
 * OfflineAudioContext against the capture clock and handed out as a WAV by `recording()`.
 *
 * `update` has the same shape as Game's effects update and is called once per frame after the steps.
 */
export class GameSound {
  private ctx: AudioContext | null = null;
  private offline: OfflineAudioContext | null = null;
  private audio: RaceAudio | null = null;
  private map: SoundscapeMap | null = null;
  private bank: SoundBank | null = null;
  private readonly bankSteps = buildingBank(RECORD_RATE, 6);
  private muted = false;
  /** the latest start cue, replayed (silently) when the sound starts after it */
  private lastCue: StartCue | null = null;
  private ms = 0;
  private frames = 0;

  constructor(
    private readonly target: Window,
    private readonly options: GameSoundOptions,
    private readonly capture: FrameCapture | null = null,
  ) {
    this.prepare();
    if (capture) {
      capture.onBegin(() => {
        this.startRecording(capture.seconds);
      });
      return;
    }
    target.addEventListener('pointerdown', () => {
      this.start();
    });
    target.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat) this.toggleMute();
      this.start();
    });
    target.document.addEventListener('visibilitychange', () => {
      const ctx = this.ctx;
      if (!ctx) return;
      if (target.document.hidden) void ctx.suspend();
      else void ctx.resume();
    });
  }

  update(
    cars: readonly Car[],
    inputs: readonly CarInput[],
    events: readonly SimEvent[],
    dt: number,
  ): void {
    const time = this.clock();
    const audio = this.audio;
    if (time === null || !audio) return;
    const t0 = performance.now();
    audio.update(cars, inputs, events, dt, time);
    const mark = this.capture?.takeMarker() ?? null;
    if (mark !== null) audio.mix.marker(mark);
    // main-thread cost per frame, smoothed, on the page for measurements (data-audio-ms)
    this.ms += (performance.now() - t0 - this.ms) * 0.05;
    if (++this.frames % 30 === 0)
      this.target.document.documentElement.dataset.audioMs = this.ms.toFixed(3);
  }

  /** A start-light cue from the race (lights on one by one, lights out). */
  cue(c: StartCue): void {
    this.lastCue = c;
    // the latest cue on the page, for tests and recordings (data-audio-cue)
    this.target.document.documentElement.dataset.audioCue =
      c.type === 'lightOn' ? `light${String(c.index)}` : c.type;
    const time = this.clock();
    if (time !== null) this.audio?.cue(c, time);
  }

  /** Recording mode: render the sound of the recording so far as a base64 WAV (stereo, 48 kHz). */
  async recording(): Promise<string> {
    const offline = this.offline;
    if (!offline) throw new Error('recording has not begun');
    const buf = await offline.startRendering();
    const channels = [];
    for (let c = 0; c < buf.numberOfChannels; c++) channels.push(buf.getChannelData(c));
    return toBase64(encodeWav(channels, buf.sampleRate));
  }

  /** Audio clock time for the frame being run, or null while there is no sound. */
  private clock(): number | null {
    if (this.capture) return this.offline ? this.capture.time : null;
    const ctx = this.ctx;
    return ctx && ctx.state === 'running' ? ctx.currentTime : null;
  }

  private toggleMute(): void {
    this.muted = !this.muted;
    if (this.ctx && this.audio) this.audio.setMuted(this.muted, this.ctx.currentTime);
  }

  /** The user's gesture: let the sound play. */
  private start(): void {
    const ctx = this.ctx ?? this.createLive();
    if (ctx.state === 'suspended' && !this.target.document.hidden) void ctx.resume();
  }

  /**
   * The live context and graph. Made in idle time once the preparation is done (a context made before any
   * gesture waits suspended, and the browser notes that in the console), so the first key press only has to
   * resume it; made on the spot if the key comes sooner.
   */
  private createLive(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.audio = this.makeAudio(ctx, 0);
    this.audio.setMuted(this.muted, ctx.currentTime);
    return ctx;
  }

  private startRecording(seconds: number): void {
    // the map must be complete for a recording; finish whatever is left now
    while (!this.prepStep());
    const offline = new OfflineAudioContext(2, Math.ceil((seconds + 1) * RECORD_RATE), RECORD_RATE);
    this.offline = offline;
    this.audio = this.makeAudio(offline, undefined);
  }

  private makeAudio(ctx: BaseAudioContext, volume: number | undefined): RaceAudio {
    const audio = new RaceAudio(ctx, {
      playerId: this.options.playerId,
      kerbs: this.options.kerbs,
      soundscape: this.map,
      bank: this.bank ?? undefined,
      autoRev: this.options.autoRev,
      volume,
    });
    if (this.lastCue) audio.cue(this.lastCue, 0, true);
    return audio;
  }

  /** Soundscape map and noise bank, built from load in idle slices so starting the sound is quick. */
  private prepare(): void {
    const pump = (): void => {
      const end = performance.now() + SLICE_MS;
      while (performance.now() < end)
        if (this.prepStep()) {
          if (!this.capture) setTimeout(() => this.createLive(), 0);
          return;
        }
      setTimeout(pump, 0);
    };
    setTimeout(pump, 0);
  }

  /** One small piece of the preparation; true once everything is there. */
  private prepStep(): boolean {
    if (!this.map) {
      const r = this.options.soundscape.next();
      if (r.done) {
        this.map = r.value;
        this.audio?.setSoundscape(r.value);
      }
      return false;
    }
    if (!this.bank) {
      const r = this.bankSteps.next();
      if (r.done) this.bank = r.value;
      return r.done === true;
    }
    return true;
  }
}
