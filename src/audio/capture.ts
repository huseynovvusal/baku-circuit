/**
 * Recording mode (URL `rec=<seconds>`): a frame clock that a tool steps by hand, so video frames and sound
 * share one exact timeline however slowly the machine renders.
 *
 * It replaces requestAnimationFrame: callbacks wait until `step(ms)` runs them with a timestamp exactly `ms`
 * after the previous one. The game cannot tell this from a real display at that frame rate. The sound for
 * the same frames goes to an OfflineAudioContext scheduled on `time` (seconds since `begin()`), so each frame
 * k and the sound it causes both sit at k / fps in the clip. Nothing is played or recorded in real time.
 *
 * `marker()` puts a white flash on the next frame and a 7 kHz click in the sound at that frame's time, for
 * checking the sync of a finished clip.
 */
export class FrameCapture {
  private queue: FrameRequestCallback[] = [];
  private now: number;
  private start: number | null = null;
  private beginNext = false;
  private markNext = false;
  private marked: number | null = null;
  private readonly flash: HTMLDivElement;
  private readonly begun: (() => void)[] = [];

  constructor(
    win: Window,
    /** length of the recording, seconds: the sound buffer is made this long */
    readonly seconds: number,
  ) {
    this.now = win.performance.now();
    win.requestAnimationFrame = (cb: FrameRequestCallback): number => {
      this.queue.push(cb);
      return this.queue.length;
    };
    win.cancelAnimationFrame = (): void => {};
    this.flash = win.document.createElement('div');
    this.flash.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:99;display:none';
    win.document.body.append(this.flash);
  }

  /** Seconds since `begin()` for the frame being run; null before the recording starts. */
  get time(): number | null {
    return this.start === null ? null : (this.now - this.start) / 1000;
  }

  /** Run one frame `ms` after the previous one (0 lets loading work go on without game time passing). */
  step(ms: number): void {
    this.now += ms;
    if (this.beginNext) {
      this.beginNext = false;
      this.start = this.now;
      for (const f of this.begun) f();
    }
    this.flash.style.display = this.markNext ? 'block' : 'none';
    if (this.markNext) this.marked = this.time;
    this.markNext = false;
    const q = this.queue;
    this.queue = [];
    for (const cb of q) cb(this.now);
  }

  /** The next step is time 0 of the recording. */
  begin(): void {
    this.beginNext = true;
  }

  onBegin(f: () => void): void {
    this.begun.push(f);
  }

  /** Flash and click on the next step. */
  marker(): void {
    this.markNext = true;
  }

  /** The time of a marker not yet put into the sound, once. */
  takeMarker(): number | null {
    const t = this.marked;
    this.marked = null;
    return t;
  }
}

/** What a recording tool can call on the page, as `window.__av`. */
export interface CaptureHook {
  /** run one frame `ms` after the previous one */
  step(ms: number): void;
  begin(): void;
  marker(): void;
  /** base64 WAV of the recording's sound */
  recording(): Promise<string>;
}

export function exposeCapture(
  win: Window,
  capture: FrameCapture,
  sound: { recording(): Promise<string> },
): void {
  const hook: CaptureHook = {
    step: (ms) => {
      capture.step(ms);
    },
    begin: () => {
      capture.begin();
    },
    marker: () => {
      capture.marker();
    },
    recording: () => sound.recording(),
  };
  Object.assign(win, { __av: hook });
}
