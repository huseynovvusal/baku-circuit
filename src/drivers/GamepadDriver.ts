import { NO_INPUT, type CarInput } from '@/sim/types';
import type { Driver } from './Driver';

/** The parts of a Gamepad the driver reads (the browser's Gamepad, or a test double). */
export interface PadState {
  readonly connected: boolean;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
}

/** Where the pads come from: `navigator.getGamepads()` in the browser. */
export type PadSource = () => readonly (PadState | null)[];

/** Stick travel ignored round the centre. */
const DEAD_ZONE = 0.15;

/** Standard mapping (https://w3c.github.io/gamepad/#remapping): the buttons the game uses. */
export const PAD = {
  a: 0,
  b: 1,
  x: 2,
  lt: 6,
  rt: 7,
  start: 9,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const;

/** Steering, throttle and brake from one pad: left stick (or d-pad), RT or A, LT or X; B held: Overtake Mode. */
export function padInput(pad: PadState): CarInput {
  const raw = pad.axes[0] ?? 0;
  const stick =
    Math.abs(raw) < DEAD_ZONE
      ? 0
      : (Math.sign(raw) * (Math.abs(raw) - DEAD_ZONE)) / (1 - DEAD_ZONE);
  const dpad = (held(pad, PAD.right) ? 1 : 0) - (held(pad, PAD.left) ? 1 : 0);
  return {
    ...NO_INPUT,
    steer: Math.max(-1, Math.min(1, dpad !== 0 ? dpad : stick)),
    throttle: Math.max(value(pad, PAD.rt), held(pad, PAD.a) ? 1 : 0),
    brake: Math.max(value(pad, PAD.lt), held(pad, PAD.x) ? 1 : 0),
    ...(held(pad, PAD.b) ? { overtake: true } : {}),
  };
}

export function held(pad: PadState, button: number): boolean {
  return pad.buttons[button]?.pressed === true;
}

function value(pad: PadState, button: number): number {
  const b = pad.buttons[button];
  return b ? Math.max(0, Math.min(1, b.value)) : 0;
}

/** The first connected pad, or null. */
export function firstPad(source: PadSource): PadState | null {
  try {
    for (const p of source()) if (p?.connected) return p;
  } catch {
    // no Gamepad API
  }
  return null;
}

/** The browser's pads, or none where the Gamepad API is missing. */
export const browserPads: PadSource = () =>
  typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
    ? navigator.getGamepads()
    : [];

/** A gamepad (standard mapping) drives the car: left stick steers, RT throttle, LT brake. */
export class GamepadDriver implements Driver {
  constructor(private readonly source: PadSource = browserPads) {}

  /** The pad's input, or null without a pad. */
  read(): CarInput | null {
    const pad = firstPad(this.source);
    return pad ? padInput(pad) : null;
  }

  control(): CarInput {
    return this.read() ?? { ...NO_INPUT };
  }
}

/**
 * Keyboard and gamepad together: the keyboard's input (with whatever else it carries), the pad's steering
 * where the keys do not steer, and the stronger of the two pedals.
 */
export class KeysAndPad implements Driver {
  constructor(
    private readonly keys: Driver,
    private readonly pad: GamepadDriver,
  ) {}

  control(car: Parameters<Driver['control']>[0]): CarInput {
    const k = this.keys.control(car);
    const p = this.pad.read();
    return p ? mergeInputs(k, p) : k;
  }
}

/** The keyboard's input with the pad's added on top (see KeysAndPad). */
export function mergeInputs(keys: CarInput, pad: CarInput): CarInput {
  return {
    ...keys,
    steer: keys.steer !== 0 ? keys.steer : pad.steer,
    throttle: Math.max(keys.throttle, pad.throttle),
    brake: Math.max(keys.brake, pad.brake),
    ...(keys.overtake === true || pad.overtake === true ? { overtake: true } : {}),
  };
}
