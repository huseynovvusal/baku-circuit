/**
 * Overtake Mode, the 2026 replacement for DRS: a car that crosses the detection line within a second of the car
 * ahead (any car, a lapped one too, as the timing loop sees it) gets extra electric energy and the higher MGU-K
 * speed limit, usable from the activation line until it next crosses the detection line, while the driver holds
 * the Overtake button. Crossing times are interpolated inside the tick, so the gap does not depend on the tick
 * rate. Pure arithmetic on car state, cars handled in time and then id order: deterministic.
 */

/** Gap to the car ahead at the detection line that earns the mode, seconds. */
export const OVERTAKE_GAP = 1.0;
/** Moves along the lap larger than this in one tick are not crossings (a car put somewhere else), metres. */
const MAX_STEP = 100;

export type OvertakePhase = 'none' | 'earned' | 'ready';

/** Overtake Mode state of one car. */
export class OvertakeState {
  /** none; earned at detection, not usable before the activation line; ready to use */
  phase: OvertakePhase = 'none';
  /** energy left of the grant, joules */
  energy = 0;
  /** the driver is using it this tick */
  active = false;
  /** detection line crossings so far */
  passes = 0;
  /** simulation time of the last detection crossing, seconds (-Infinity: none yet) */
  lastCross = -Infinity;
  /** gap to the car ahead at the last detection crossing, seconds (Infinity: nobody ahead yet) */
  gap = Infinity;

  reset(): void {
    this.phase = 'none';
    this.energy = 0;
    this.active = false;
    this.passes = 0;
    this.lastCross = -Infinity;
    this.gap = Infinity;
  }
}

/**
 * Where in a tick a car crossed a line at lap metre `line`, as a share 0..1 of the tick, or null if it did not.
 * `prev` and `d` are the lap distances before and after the tick.
 */
export function crossing(prev: number, d: number, line: number, length: number): number | null {
  const wrap = (v: number): number => ((v % length) + length) % length;
  const moved = wrap(d - prev);
  if (moved <= 0 || moved > MAX_STEP) return null;
  const to = wrap(line - prev);
  if (to <= 0 || to > moved) return null;
  return to / moved;
}

/** A detection crossing of one car this tick. */
export interface DetectionCrossing {
  readonly state: OvertakeState;
  readonly id: number;
  /** simulation time of the crossing, seconds */
  readonly time: number;
}

/**
 * Judge this tick's detection crossings. `all` is every car's state (to find the car ahead), `crossings` the
 * cars that crossed. A car's own previous grant ends when it crosses; it earns a new one if the mode is on, it
 * is past its first crossing (no Overtake Mode on the opening lap) and a car crossed less than
 * OVERTAKE_GAP seconds before it.
 */
export function judgeDetection(
  all: readonly OvertakeState[],
  crossings: readonly DetectionCrossing[],
  enabled: boolean,
): void {
  const order = [...crossings].sort((a, b) => a.time - b.time || a.id - b.id);
  for (const c of order) {
    let ahead = -Infinity;
    for (const other of all)
      if (other !== c.state && other.lastCross <= c.time && other.lastCross > ahead)
        ahead = other.lastCross;
    const s = c.state;
    s.gap = c.time - ahead;
    s.phase = enabled && s.passes >= 1 && s.gap <= OVERTAKE_GAP ? 'earned' : 'none';
    s.energy = 0;
    s.active = false;
    s.lastCross = c.time;
    s.passes++;
  }
}

/** The activation line: an earned grant becomes usable with its energy. */
export function activate(s: OvertakeState, energy: number): void {
  if (s.phase !== 'earned') return;
  s.phase = 'ready';
  s.energy = energy;
}
