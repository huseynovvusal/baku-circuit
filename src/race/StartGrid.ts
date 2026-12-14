/** One place on the starting grid, relative to the first place. */
export interface GridSlot {
  /** metres behind the front of the grid along the lap */
  readonly back: number;
  /** metres right of the centre line */
  readonly offset: number;
}

/** Rows of a formula grid are staggered: 8 m from one car to the next, alternating left and right. */
const SLOT_SPACING = 8;
const SLOT_OFFSET = 2.6;

/** The staggered two-column grid: pole on the left, second place 8 m back on the right, and so on. */
export function startGrid(cars: number): GridSlot[] {
  return Array.from({ length: cars }, (_, i) => ({
    back: i * SLOT_SPACING,
    offset: i % 2 === 0 ? -SLOT_OFFSET : SLOT_OFFSET,
  }));
}
