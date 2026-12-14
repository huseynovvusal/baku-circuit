import type { Car } from '@/sim/Car';
import type { CarInput, SimEvent } from '@/sim/types';
import { RaceAudio, type RaceAudioOptions } from './RaceAudio';

/**
 * The browser side of the race sound. Browsers only allow audio after a user gesture, so nothing is built
 * until the first key press or click; until then `update` does nothing. M mutes and unmutes. The tab going
 * to the background suspends the audio clock, so the engine does not drone on while frames stop.
 *
 * `update` has the same shape as Game's effects update and is called once per frame after the steps.
 */
export class GameSound {
  private ctx: AudioContext | null = null;
  private audio: RaceAudio | null = null;
  private muted = false;
  private ms = 0;
  private frames = 0;

  /** @param options built on first use (the soundscape map takes a moment) */
  constructor(
    private readonly target: Window,
    private readonly options: () => RaceAudioOptions,
  ) {
    const wake = (): void => {
      this.start();
    };
    target.addEventListener('pointerdown', wake);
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
    const ctx = this.ctx;
    const audio = this.audio;
    if (!ctx || !audio || ctx.state !== 'running') return;
    const t0 = performance.now();
    audio.update(cars, inputs, events, dt, ctx.currentTime);
    // main-thread cost per frame, smoothed, on the page for measurements (data-audio-ms)
    this.ms += (performance.now() - t0 - this.ms) * 0.05;
    if (++this.frames % 30 === 0) this.target.document.documentElement.dataset.audioMs = this.ms.toFixed(3);
  }

  private toggleMute(): void {
    this.muted = !this.muted;
    if (this.ctx && this.audio) this.audio.setMuted(this.muted, this.ctx.currentTime);
  }

  private start(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.target.document.hidden) void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.audio = new RaceAudio(ctx, this.options());
    this.audio.mix.master.gain.value = 0;
    this.audio.setMuted(this.muted, ctx.currentTime);
    void ctx.resume();
  }
}
