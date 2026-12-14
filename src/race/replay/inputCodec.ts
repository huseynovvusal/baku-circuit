import { NO_INPUT, type CarInput } from '@/sim/types';
import { ByteReader, ByteWriter } from './bytes';

/**
 * The per-tick inputs of every car as a compact byte stream. CarInput is treated as a plain object: every
 * key with a number or boolean value is recorded, whatever its name, so fields added to CarInput later
 * (limiter, pit, overtake, ...) are kept without a change here. Other value types are not part of the input
 * contract and are dropped.
 *
 * Numbers are quantised to steps of 1 / INPUT_SCALE. The recorder feeds the quantised inputs to the
 * simulation (`encode` returns them), so what the replay decodes is bit for bit what the simulation got.
 * A key a car leaves out counts as 0 or false: the canonical input carries every key known so far.
 *
 * Stream, per tick: varint count of keys first seen this tick, each as kind byte (0 number, 1 boolean) and
 * name; then per car a varint mask of the keys that changed since the car's last tick, then for each changed
 * number key the zigzag varint of the change in quantised steps (a boolean bit means "flipped").
 */

export const INPUT_SCALE = 1024;
/** Keys a mask can hold (bit masks stay below 2^31). */
export const MAX_INPUT_KEYS = 30;

export type InputKind = 'number' | 'boolean';

export interface InputKey {
  readonly name: string;
  readonly kind: InputKind;
}

/** A number on the input grid: what the simulation is fed and the replay gives back. */
export function quantize(v: number): number {
  return Number.isFinite(v) ? Math.round(v * INPUT_SCALE) : 0;
}

/** The canonical input of one car from its quantised values, one per key. */
function build(keys: readonly InputKey[], values: readonly number[]): CarInput {
  const fields: Record<string, number | boolean> = {};
  keys.forEach((k, i) => {
    const q = values[i] ?? 0;
    fields[k.name] = k.kind === 'boolean' ? q !== 0 : q / INPUT_SCALE;
  });
  return Object.assign({ ...NO_INPUT }, fields);
}

export class InputEncoder {
  readonly keys: InputKey[] = [];
  private readonly index = new Map<string, number>();
  /** per car, the quantised value of every key at its last tick */
  private readonly last: number[][];
  private readonly out = new ByteWriter();
  ticks = 0;

  constructor(readonly cars: number) {
    this.last = Array.from({ length: cars }, () => []);
  }

  /** Bytes written so far. */
  get size(): number {
    return this.out.length;
  }

  bytes(): Uint8Array {
    return this.out.bytes();
  }

  /**
   * Record one tick. `inputs[i]` is car i's input (missing: hands off). Returns the canonical inputs, which
   * the caller must feed to the simulation in place of the originals.
   */
  encode(inputs: readonly (CarInput | undefined)[]): CarInput[] {
    const fresh: InputKey[] = [];
    for (let i = 0; i < this.cars; i++)
      for (const [name, value] of Object.entries(inputs[i] ?? NO_INPUT)) {
        if (this.index.has(name) || this.keys.length >= MAX_INPUT_KEYS) continue;
        const kind: InputKind | null =
          typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : null;
        if (!kind) continue;
        const key = { name, kind };
        this.index.set(name, this.keys.length);
        this.keys.push(key);
        fresh.push(key);
      }
    const w = this.out;
    w.varint(fresh.length);
    for (const k of fresh) {
      w.byte(k.kind === 'number' ? 0 : 1);
      w.string(k.name);
    }
    const result: CarInput[] = [];
    for (let i = 0; i < this.cars; i++) {
      const input: Readonly<Record<string, unknown>> = inputs[i] ?? NO_INPUT;
      const last = this.last[i] ?? [];
      const values = this.keys.map((k) => {
        const v = input[k.name];
        if (k.kind === 'boolean') return v === true || (typeof v === 'number' && v !== 0) ? 1 : 0;
        return typeof v === 'number' ? quantize(v) : v === true ? INPUT_SCALE : 0;
      });
      let mask = 0;
      values.forEach((q, k) => {
        if (q !== (last[k] ?? 0)) mask |= 1 << k;
      });
      w.varint(mask);
      values.forEach((q, k) => {
        if ((mask & (1 << k)) !== 0 && this.keys[k]?.kind === 'number')
          w.zigzag(q - (last[k] ?? 0));
      });
      this.last[i] = values;
      result.push(build(this.keys, values));
    }
    this.ticks++;
    return result;
  }
}

export class InputDecoder {
  readonly keys: InputKey[] = [];
  private readonly last: number[][];
  private readonly reader: ByteReader;
  /** ticks decoded so far */
  tick = 0;

  constructor(
    bytes: Uint8Array,
    readonly cars: number,
    /** ticks in the stream */
    readonly ticks: number,
  ) {
    this.reader = new ByteReader(bytes);
    this.last = Array.from({ length: cars }, () => []);
  }

  /** The inputs of the next tick, or null past the end. */
  next(): CarInput[] | null {
    if (this.tick >= this.ticks) return null;
    const r = this.reader;
    const fresh = r.varint();
    for (let f = 0; f < fresh; f++) {
      const kind: InputKind = r.byte() === 0 ? 'number' : 'boolean';
      this.keys.push({ name: r.string(), kind });
    }
    const out: CarInput[] = [];
    for (let i = 0; i < this.cars; i++) {
      const mask = r.varint();
      const last = this.last[i] ?? [];
      const values = this.keys.map((k, j) => {
        const was = last[j] ?? 0;
        if ((mask & (1 << j)) === 0) return was;
        return k.kind === 'number' ? was + r.zigzag() : was === 0 ? 1 : 0;
      });
      this.last[i] = values;
      out.push(build(this.keys, values));
    }
    this.tick++;
    return out;
  }
}
