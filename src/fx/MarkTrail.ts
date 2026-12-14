/** Leaves a permanent mark on the ground: world metres, size in game pixels, a CSS colour. */
export type StampFn = (x: number, y: number, sizePx: number, cssColour: string) => void;

/** A point that moved further than this in one update was put somewhere else, not driven there. */
const MAX_MOVE = 12;

/**
 * A pen that follows one point (a tyre, a piece of bodywork) and stamps a mark every `spacing` metres of
 * the path while it is down. The gaps depend only on the distance covered, never on how often it is moved.
 */
export class MarkTrail {
  private x = 0;
  private y = 0;
  private placed = false;
  /** metres travelled since the last stamp */
  private sinceStamp = 0;

  constructor(private readonly spacing: number) {}

  /**
   * Move the pen to (x, y) in a straight line from where it was.
   * @param colour mark colour, or null to move without drawing
   * @returns the number of stamps made
   */
  moveTo(x: number, y: number, sizePx: number, colour: string | null, stamp: StampFn): number {
    const dx = x - this.x;
    const dy = y - this.y;
    const dist = Math.hypot(dx, dy);
    const fromX = this.x;
    const fromY = this.y;
    const wasPlaced = this.placed;
    this.x = x;
    this.y = y;
    this.placed = true;
    if (colour === null || !wasPlaced || dist > MAX_MOVE) {
      // pen up: the next mark starts with a stamp right where the pen comes down
      this.sinceStamp = this.spacing;
      return 0;
    }
    let made = 0;
    let at = this.spacing - this.sinceStamp;
    while (at <= dist) {
      const f = dist > 0 ? at / dist : 0;
      stamp(fromX + dx * f, fromY + dy * f, sizePx, colour);
      made++;
      at += this.spacing;
    }
    this.sinceStamp = dist - (at - this.spacing);
    return made;
  }

  /** Forget the position, e.g. after the car was put back on the track. */
  lift(): void {
    this.placed = false;
  }
}
