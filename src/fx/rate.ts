/**
 * Turning "so many particles per second" into whole particles per update, at any frame rate: the fraction
 * that does not make a whole particle yet is carried over to the next update.
 */

/** Most particles one effect may add in a single update, however long the frame was. */
const MAX_PER_UPDATE = 24;

/** Whole particles to emit now, given what was carried over. */
export function owed(carried: number, rate: number, dt: number): number {
  return Math.min(MAX_PER_UPDATE, Math.floor(carried + rate * dt));
}

/** What is left to carry into the next update. */
export function carry(carried: number, rate: number, dt: number): number {
  const total = carried + rate * dt;
  return total >= MAX_PER_UPDATE ? 0 : total - Math.floor(total);
}
