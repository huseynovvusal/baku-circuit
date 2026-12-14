/**
 * Rewinding a replay without reloading the page: a snapshot of a graph of live objects (the simulation, race
 * control, the pit wall, the replay player, ...) that can later be written back into the same objects.
 *
 * The snapshot keeps, for every object reachable from the roots, a shallow copy of its own fields (arrays:
 * their elements, maps and sets: their entries). Restoring writes those values back into the very same
 * objects, so every reference between them (and from outside, such as the renderer's list of cars) stays
 * valid; objects made after the snapshot are simply no longer referenced. Since the replayed race is a pure
 * function of this state and the recorded inputs, running on from a restored snapshot gives bit for bit the
 * race the first run gave (tests/replay.test.ts).
 *
 * Leaves (kept by reference, never copied or walked): numbers and other primitives, functions, typed arrays
 * and buffers (only immutable geometry uses them), frozen objects, event targets (window, DOM) and whatever
 * `skip` names (track, walls and other large immutable things, the renderers). Pure: no DOM use, no clock.
 */

type Fields = Record<PropertyKey, unknown>;

/** What a snapshot copies (everything reachable from the roots) and where it stops. */
export interface RewindState {
  readonly roots: readonly object[];
  readonly skip: ReadonlySet<object>;
}

type Entry =
  | { readonly kind: 'array'; readonly target: unknown[]; readonly values: unknown[] }
  | {
      readonly kind: 'map';
      readonly target: Map<unknown, unknown>;
      readonly entries: [unknown, unknown][];
    }
  | { readonly kind: 'set'; readonly target: Set<unknown>; readonly values: unknown[] }
  | {
      readonly kind: 'object';
      readonly target: Fields;
      readonly keys: readonly PropertyKey[];
      readonly values: readonly unknown[];
    };

/** Values a snapshot keeps by reference and never walks into. */
function isLeaf(v: unknown, skip: ReadonlySet<object>): boolean {
  if (v === null || (typeof v !== 'object' && typeof v !== 'function')) return true;
  if (typeof v === 'function') return true;
  if (skip.has(v)) return true;
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return true;
  if (v instanceof WeakMap || v instanceof WeakSet || v instanceof Promise) return true;
  if (typeof EventTarget !== 'undefined' && v instanceof EventTarget) return true;
  return Object.isFrozen(v);
}

export class StateSnapshot {
  private constructor(
    private readonly entries: readonly Entry[],
    /** simulation tick the snapshot was taken at (between two steps) */
    readonly tick: number,
  ) {}

  /** Objects copied (a size measure). */
  get objects(): number {
    return this.entries.length;
  }

  /** Copy the state of every object reachable from `roots`, stopping at leaves and `skip`. */
  static take(roots: readonly object[], skip: ReadonlySet<object>, tick: number): StateSnapshot {
    const seen = new Set<object>();
    const entries: Entry[] = [];
    const stack: unknown[] = [...roots];
    const visit = (v: unknown): void => {
      if (!isLeaf(v, skip) && !seen.has(v as object)) stack.push(v);
    };
    while (stack.length > 0) {
      const v = stack.pop();
      if (isLeaf(v, skip) || seen.has(v as object)) continue;
      const o = v as object;
      seen.add(o);
      if (Array.isArray(o)) {
        const values: unknown[] = o.slice();
        entries.push({ kind: 'array', target: o, values });
        for (const x of values) visit(x);
      } else if (o instanceof Map) {
        const map = o as Map<unknown, unknown>;
        const list: [unknown, unknown][] = [...map.entries()];
        entries.push({ kind: 'map', target: map, entries: list });
        for (const [k, x] of list) {
          visit(k);
          visit(x);
        }
      } else if (o instanceof Set) {
        const set = o as Set<unknown>;
        const values: unknown[] = [...set.values()];
        entries.push({ kind: 'set', target: set, values });
        for (const x of values) visit(x);
      } else {
        const target = o as Fields;
        const keys: PropertyKey[] = [];
        const values: unknown[] = [];
        for (const key of Reflect.ownKeys(target)) {
          const d = Object.getOwnPropertyDescriptor(target, key);
          // getters and fixed values are not state that can be written back
          if (!d || !('value' in d) || d.writable !== true) continue;
          keys.push(key);
          values.push(d.value);
          visit(d.value);
        }
        entries.push({ kind: 'object', target, keys, values });
      }
    }
    return new StateSnapshot(entries, tick);
  }

  /** Write the copied state back into the same objects. */
  restore(): void {
    for (const e of this.entries) {
      switch (e.kind) {
        case 'array': {
          e.target.length = e.values.length;
          for (let i = 0; i < e.values.length; i++) e.target[i] = e.values[i];
          break;
        }
        case 'map': {
          e.target.clear();
          for (const [k, v] of e.entries) e.target.set(k, v);
          break;
        }
        case 'set': {
          e.target.clear();
          for (const v of e.values) e.target.add(v);
          break;
        }
        case 'object': {
          const kept = new Set(e.keys);
          // fields added after the snapshot go (a lazily made object, for one)
          for (const key of Reflect.ownKeys(e.target)) {
            const d = Object.getOwnPropertyDescriptor(e.target, key);
            if (!kept.has(key) && d?.configurable === true && 'value' in d)
              Reflect.deleteProperty(e.target, key);
          }
          e.keys.forEach((key, i) => {
            e.target[key] = e.values[i];
          });
          break;
        }
      }
    }
  }
}

/**
 * Snapshots of one replay taken as it plays: at its first step and at the start of every lap of the leader.
 * A jump back restores the last one at or before the target and runs on from there.
 */
export class RewindBuffer {
  private readonly snaps: StateSnapshot[] = [];

  constructor(
    /** the deterministic state's roots and the objects not to copy, asked for at every snapshot */
    private readonly state: () => RewindState,
    /** the ticks worth a snapshot (lap starts), ascending */
    private readonly marks: readonly number[],
  ) {}

  /** Before the step that starts at `tick`: keep a snapshot when this tick is a mark not kept yet. */
  before(tick: number): void {
    if (!this.marks.includes(tick) || this.snaps.some((s) => s.tick === tick)) return;
    const { roots, skip } = this.state();
    const snap = StateSnapshot.take(roots, skip, tick);
    const i = this.snaps.findIndex((s) => s.tick > tick);
    if (i < 0) this.snaps.push(snap);
    else this.snaps.splice(i, 0, snap);
  }

  /** The latest snapshot at or before `tick`, or null. */
  at(tick: number): StateSnapshot | null {
    let best: StateSnapshot | null = null;
    for (const s of this.snaps) if (s.tick <= tick) best = s;
    return best;
  }

  get count(): number {
    return this.snaps.length;
  }

  /** Objects copied over all snapshots (a size measure). */
  get objects(): number {
    return this.snaps.reduce((n, s) => n + s.objects, 0);
  }
}
