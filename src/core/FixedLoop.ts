/**
 * Turns uneven frame times into a whole number of fixed simulation steps.
 * Time left over is carried to the next frame; a long stall is dropped instead of being caught up.
 *
 * The leftover is also what a renderer needs to draw smoothly: `alpha` says how far the display clock is
 * between the last two steps, so the picture can show a blend of them instead of jumping a whole step
 * whenever the frame and step rhythms drift (1, 3, 2, 1, 3 steps per frame on a 60 Hz screen).
 */
export class FixedLoop {
  private pending = 0;

  constructor(
    readonly step: number,
    private readonly maxSteps = 12,
  ) {}

  /** @returns how many steps to run for a frame that took `elapsed` seconds */
  advance(elapsed: number): number {
    this.pending += Math.max(0, elapsed);
    const due = Math.floor(this.pending / this.step + 1e-9);
    if (due > this.maxSteps) {
      this.pending = 0;
      return this.maxSteps;
    }
    this.pending -= due * this.step;
    return due;
  }

  /** 0..1: how far the display clock has moved past the latest step, in steps. */
  get alpha(): number {
    return Math.min(1, Math.max(0, this.pending / this.step));
  }
}
