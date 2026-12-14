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
/** Lap metre of the front line of the pole box: the painted grid starts this far behind the start line. */
export const GRID_FIRST_LINE = -6;
/** Air between a box's front line and the tip of the front wing, metres. */
const WING_CLEARANCE = 0.3;

/** The staggered two-column grid: pole on the left, second place 8 m back on the right, and so on. */
export function startGrid(cars: number): GridSlot[] {
  return Array.from({ length: cars }, (_, i) => ({
    back: i * SLOT_SPACING,
    offset: i % 2 === 0 ? -SLOT_OFFSET : SLOT_OFFSET,
  }));
}

/** Lap metre (unwrapped, negative = before the start line) of the centre of a car standing in its box. */
export function slotCentre(slot: GridSlot, carLength: number): number {
  return GRID_FIRST_LINE - slot.back - carLength / 2 - WING_CLEARANCE;
}
