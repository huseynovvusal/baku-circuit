import { ByteReader, ByteWriter } from './bytes';
import { INPUT_SCALE } from './inputCodec';

/**
 * A race as a replay: the game options it was started with (track, field, grid, laps, start seed, ...) and
 * the inputs of every car on every tick. Playing it back runs the deterministic simulation again from the
 * same start; a hash of every car's state at the end tells whether it came out the same.
 *
 * File: "PGPR", version byte, varint header length, header JSON (UTF-8), then the input stream
 * (inputCodec.ts) to the end. The storage layer may gzip the whole file.
 */

export const REPLAY_MAGIC = 'PGPR';
export const REPLAY_VERSION = 1;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface ReplayHeader {
  readonly v: number;
  /** track id */
  readonly track: string;
  /** the game options that build the same race (plain JSON) */
  readonly options: { readonly [key: string]: Json };
  readonly cars: number;
  /** simulation tick of the first recorded step */
  readonly startTick: number;
  /** recorded steps */
  readonly ticks: number;
  /** input grid (1 / scale) */
  readonly scale: number;
  /** stateHash of the cars after the last recorded step; null if not taken */
  readonly hash: string | null;
  /** tick after which the leader had completed lap k + 1 */
  readonly laps: readonly number[];
  /** race distance in laps */
  readonly raceLaps: number;
  /** recording stopped at its size limit before the race was over */
  readonly truncated: boolean;
  /** when it was recorded, ISO time (display only) */
  readonly created: string;
}

export interface Replay {
  readonly header: ReplayHeader;
  /** the input stream */
  readonly frames: Uint8Array;
}

export function packReplay(replay: Replay): Uint8Array {
  const w = new ByteWriter();
  w.raw(new TextEncoder().encode(REPLAY_MAGIC));
  w.byte(REPLAY_VERSION);
  w.string(JSON.stringify(replay.header));
  w.raw(replay.frames);
  return w.bytes();
}

/** Read a replay file; throws with a short reason when it is not one this version can play. */
export function unpackReplay(bytes: Uint8Array): Replay {
  const r = new ByteReader(bytes);
  const magic = new TextDecoder().decode(r.raw(REPLAY_MAGIC.length));
  if (magic !== REPLAY_MAGIC) throw new Error('Not a replay file');
  const version = r.byte();
  if (version !== REPLAY_VERSION)
    throw new Error(`Replay version ${String(version)} not supported`);
  const header = parseHeader(JSON.parse(r.string()) as unknown);
  return { header, frames: bytes.slice(r.offset) };
}

function parseHeader(data: unknown): ReplayHeader {
  if (typeof data !== 'object' || data === null || Array.isArray(data))
    throw new Error('Bad replay header');
  const h = data as Record<string, unknown>;
  const count = (key: string): number => {
    const v = h[key];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0)
      throw new Error(`Bad replay header: ${key}`);
    return v;
  };
  const options = h.options;
  if (typeof options !== 'object' || options === null || Array.isArray(options))
    throw new Error('Bad replay header: options');
  const laps = Array.isArray(h.laps)
    ? h.laps.filter((t): t is number => typeof t === 'number')
    : [];
  const scale = count('scale');
  if (scale !== INPUT_SCALE) throw new Error('Replay input grid not supported');
  return {
    v: count('v'),
    track: typeof h.track === 'string' ? h.track : 'baku',
    options: options as { [key: string]: Json },
    cars: count('cars'),
    startTick: count('startTick'),
    ticks: count('ticks'),
    scale,
    hash: typeof h.hash === 'string' ? h.hash : null,
    laps,
    raceLaps: count('raceLaps'),
    truncated: h.truncated === true,
    created: typeof h.created === 'string' ? h.created : '',
  };
}

/**
 * Plain JSON of a value: numbers, strings, booleans, arrays and plain objects; functions, class instances
 * and non-finite numbers are left out (undefined).
 */
export function toJson(value: unknown): Json | undefined {
  if (value === null) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) return value.map((v) => toJson(v) ?? null);
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: { [key: string]: Json } = {};
    for (const [k, v] of Object.entries(value)) {
      const j = toJson(v);
      if (j !== undefined) out[k] = j;
    }
    return out;
  }
  return undefined;
}

/** FNV-1a over 32-bit words, two lanes with different seeds: 64 bits as 16 hex digits. */
class Hasher {
  private a = 0x811c9dc5;
  private b = 0x01000193 ^ 0x5bd1e995;
  private readonly f64 = new Float64Array(1);
  private readonly u32 = new Uint32Array(this.f64.buffer);

  word(w: number): void {
    this.a = Math.imul(this.a ^ (w >>> 0), 0x01000193) >>> 0;
    this.b = Math.imul(this.b ^ (w >>> 0), 0x01000193 + 0x100) >>> 0;
  }

  number(v: number): void {
    // -0 and 0 differ in bits but not in meaning: the simulation may produce either
    this.f64[0] = v === 0 ? 0 : v;
    this.word(this.u32[0] ?? 0);
    this.word(this.u32[1] ?? 0);
  }

  text(s: string): void {
    for (let i = 0; i < s.length; i++) this.word(s.charCodeAt(i));
  }

  hex(): string {
    return this.a.toString(16).padStart(8, '0') + this.b.toString(16).padStart(8, '0');
  }
}

/**
 * A hash of the state of every car: all own number, boolean and string fields, nested objects included
 * (tyres and whatever cars carry later), keys in sorted order. Equal states give equal hashes.
 */
export function stateHash(cars: readonly object[]): string {
  const h = new Hasher();
  const visit = (value: unknown, depth: number): void => {
    if (typeof value === 'number') h.number(value);
    else if (typeof value === 'boolean') h.word(value ? 1 : 2);
    else if (typeof value === 'string') h.text(value);
    else if (value === null || value === undefined) h.word(3);
    else if (Array.isArray(value)) {
      h.word(value.length);
      for (const v of value) visit(v, depth + 1);
    } else if (typeof value === 'object' && depth < 4) {
      const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      for (const [k, v] of entries) {
        if (typeof v === 'function') continue;
        h.text(k);
        visit(v, depth + 1);
      }
    }
  };
  for (const car of cars) visit(car, 0);
  return h.hex();
}
