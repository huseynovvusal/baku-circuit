/**
 * Turns uneven frame times into a whole number of fixed simulation steps.
 * Time left over is carried to the next frame; a long stall is dropped instead of being caught up.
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
}
