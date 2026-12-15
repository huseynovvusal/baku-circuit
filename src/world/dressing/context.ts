import type { Track } from '../track';
import type { Pt } from '../types';
import type { Avoid, FreeSpace, Rect } from './FreeSpace';
import type { LapCorner, PitFacts, SponsorPlan } from './lap';
import type { DressingKind, Placement } from './types';

/** A footprint size: length along the object's long axis, depth across it. */
export interface Size {
  readonly length: number;
  readonly depth: number;
}

/** Which way a placed object looks. */
export type Facing = 'track' | 'oncoming' | 'along';

/** Shared state of one dressing run: the track, the free ground, the placements so far. */
export class DressingContext {
  readonly placements: Placement[] = [];
  private groups = 0;

  constructor(
    readonly track: Track,
    readonly space: FreeSpace,
    readonly corners: readonly LapCorner[],
    readonly pit: PitFacts | null,
    readonly sponsors: SponsorPlan,
    readonly seed: number,
  ) {}

  add(kind: DressingKind, x: number, y: number, angle: number, variant = 0, group?: number): void {
    this.placements.push(
      group === undefined ? { kind, x, y, angle, variant } : { kind, x, y, angle, variant, group },
    );
  }

  /** A new group id: the pieces placed with it fade as one structure. */
  newGroup(): number {
    return ++this.groups;
  }

  /** Half the asphalt width at a lap distance. */
  edge(d: number): number {
    return this.track.widthAt(d) / 2;
  }

  /** A point `beyond` metres outside the edge of the asphalt. side +1 = right of the racing direction. */
  beside(d: number, side: 1 | -1, beyond: number): Pt {
    return this.track.pointBeside(d, side * (this.edge(d) + beyond));
  }

  /** Model angle for an object beside the track at d. */
  angleFor(d: number, side: 1 | -1, facing: Facing): number {
    const h = this.track.headingAt(d);
    // the front (model +y) looks to the right of the angle
    if (facing === 'track') return side < 0 ? h : h + Math.PI;
    if (facing === 'oncoming') return h + Math.PI / 2;
    return h;
  }

  /**
   * Put an object beside the track if its footprint is free, and take the footprint.
   * @param beyond metres from the edge of the asphalt to the centre of the object
   */
  tryBeside(
    kind: DressingKind,
    d: number,
    side: 1 | -1,
    beyond: number,
    size: Size,
    facing: Facing,
    variant = 0,
    avoid: Avoid = {},
  ): boolean {
    const p = this.beside(d, side, beyond);
    const angle = this.angleFor(d, side, facing);
    // the footprint lies along the track whatever way the model faces
    const along = facing === 'oncoming';
    const rect: Rect = {
      x: p[0],
      y: p[1],
      angle: along ? angle - Math.PI / 2 : angle,
      length: along ? size.depth : size.length,
      depth: along ? size.length : size.depth,
    };
    if (!this.space.claim(rect, avoid)) return false;
    this.add(kind, p[0], p[1], angle, variant);
    return true;
  }
}
