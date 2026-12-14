import { mulberry32 } from '@/core/rng';

/** Five red lights over the grid. */
export const START_LIGHTS = 5;
/** Seconds from one light to the next, and from the start of the sequence to the first light. */
export const LIGHT_GAP = 1;
/** After the fifth light the starter holds for a random time in this range (seconds), then all go out. */
export const HOLD_MIN = 0.2;
export const HOLD_MAX = 3;

export type StartPhase = 'lights' | 'go';

export interface StartState {
  /** 'lights' while the cars are held on the grid, 'go' from lights out on */
  readonly phase: StartPhase;
  /** red lights on, 0..5; 0 again once they are out */
  readonly lit: number;
  readonly lightsOutTick: number;
}

export type StartEvent =
  | { readonly type: 'lightOn'; /** 1..5 */ readonly light: number; readonly tick: number }
  | { readonly type: 'lightsOut'; readonly tick: number };

/**
 * The start sequence as a fixed schedule in simulation ticks. Tick n means "after n simulation steps":
 * light k comes on at tick round(k * LIGHT_GAP / dt), and at the lights-out tick the cars are free. The
 * hold after the fifth light comes from a seeded generator, so every machine with the same seed sees the
 * same start. Pure: no clock, no state beyond the schedule.
 */
export class StartLights {
  /** tick each light comes on, first to fifth */
  readonly onTicks: readonly number[];
  readonly lightsOutTick: number;
  /** seconds from the fifth light to lights out, before rounding to a tick */
  readonly hold: number;

  /**
   * @param base tick the sequence starts from: the first light comes on LIGHT_GAP later (0 = the start of the
   *   simulation; after a formation lap, the tick the last car stopped in its box)
   */
  constructor(
    private readonly seed: number,
    private readonly dt: number,
    readonly base = 0,
  ) {
    this.hold = HOLD_MIN + mulberry32(seed)() * (HOLD_MAX - HOLD_MIN);
    this.onTicks = Array.from(
      { length: START_LIGHTS },
      (_, i) => base + Math.round(((i + 1) * LIGHT_GAP) / dt),
    );
    const fifth = this.onTicks[START_LIGHTS - 1] ?? 0;
    this.lightsOutTick = fifth + Math.max(1, Math.round(this.hold / dt));
  }

  /** The same sequence (same seed, same hold) starting from another tick. */
  startingAt(base: number): StartLights {
    return new StartLights(this.seed, this.dt, base);
  }

  /** Are the cars still held on the grid before the step that starts at this tick? */
  holding(tick: number): boolean {
    return tick < this.lightsOutTick;
  }

  /** Red lights on at this tick. */
  litAt(tick: number): number {
    if (!this.holding(tick)) return 0;
    let lit = 0;
    for (const on of this.onTicks) if (tick >= on) lit++;
    return lit;
  }

  stateAt(tick: number): StartState {
    return {
      phase: this.holding(tick) ? 'lights' : 'go',
      lit: this.litAt(tick),
      lightsOutTick: this.lightsOutTick,
    };
  }

  /** What happened in the ticks after `from` up to and including `to`, in order. */
  eventsIn(from: number, to: number): StartEvent[] {
    const events: StartEvent[] = [];
    this.onTicks.forEach((tick, i) => {
      if (tick > from && tick <= to) events.push({ type: 'lightOn', light: i + 1, tick });
    });
    if (this.lightsOutTick > from && this.lightsOutTick <= to)
      events.push({ type: 'lightsOut', tick: this.lightsOutTick });
    return events;
  }
}
