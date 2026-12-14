import { hashf } from '@/core/rng';
import { distanceToPolyline, PolygonIndex } from './PolygonIndex';
import type { Track } from './track';
import { BARRIER_SETBACK, type TrackWalls } from './TrackWalls';
import type { Pt, WorldFile } from './types';

/** What kind of thing stands somewhere. The renderer decides which model each kind uses. */
export type DressingKind =
  | 'barrier'
  | 'lamp'
  | 'board150'
  | 'board100'
  | 'board50'
  | 'marshal'
  | 'gantry'
  | 'palm'
  | 'broadleaf'
  | 'cypress'
  | 'bush';

export interface Placement {
  readonly kind: DressingKind;
  /** metres */
  readonly x: number;
  readonly y: number;
  /** radians, direction the object's long axis points in */
  readonly angle: number;
  /** picks one of the model's variants; any integer */
  readonly variant: number;
}

/** Length of one barrier block, metres. */
export const BARRIER_LENGTH = 4;
const LAMP_SPACING = 32;
const MARSHAL_SPACING = 240;
const PARK_TREE_SPACING = 9;
/** Palms grow along the seafront: this close to the shore, metres. */
const PALM_BELT = 170;

/**
 * Decides where the things around the track stand: barrier blocks along both walls, lamps, brake boards
 * before the slow corners, marshal posts, the start gantry and the city's trees (mapped trees and tree rows
 * from OpenStreetMap, plus trees scattered in the parks). Pure data in, pure data out; the same inputs always
 * give the same placements.
 */
export class TrackDressing {
  readonly placements: Placement[] = [];
  private readonly buildings: PolygonIndex;
  private readonly open: PolygonIndex;

  constructor(
    private readonly track: Track,
    walls: TrackWalls,
    private readonly world: WorldFile,
    private readonly seed = 1,
  ) {
    this.buildings = new PolygonIndex(world.buildings.map((b) => b.poly));
    this.open = new PolygonIndex([...world.sea, ...world.water]);
    // a block's front looks to the right of its direction: right for the left wall, turned round for the right one
    this.addBarriers(walls.left, 0);
    this.addBarriers(walls.right, Math.PI);
    this.addLampsAndMarshals();
    this.addBrakeBoards();
    this.add('gantry', this.track.pointAt(0), this.track.headingAt(0) + Math.PI / 2, 0);
    this.addTrees();
  }

  /** Blocks of a fixed length laid end to end along a closed wall line. */
  private addBarriers(wall: readonly Pt[], turn: number): void {
    const first = wall[0];
    if (!first) return;
    let from: Pt = first;
    let i = 1;
    const n = wall.length;
    // walk the closed line and drop a point every block length
    for (let guard = 0; guard < n * 4 && i <= n; guard++) {
      const to = wall[i % n];
      if (!to) break;
      const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (d < BARRIER_LENGTH) {
        i++;
        continue;
      }
      const dx = (to[0] - from[0]) / d;
      const dy = (to[1] - from[1]) / d;
      const end: Pt = [from[0] + dx * BARRIER_LENGTH, from[1] + dy * BARRIER_LENGTH];
      this.add(
        'barrier',
        [(from[0] + end[0]) / 2, (from[1] + end[1]) / 2],
        Math.atan2(dy, dx) + turn,
        this.placements.length,
      );
      from = end;
    }
  }

  private addLampsAndMarshals(): void {
    const t = this.track;
    for (let d = 0, k = 0; d < t.length - LAMP_SPACING / 2; d += LAMP_SPACING, k++) {
      const side = k % 2 === 0 ? 1 : -1;
      this.addBeside('lamp', d, side * (t.widthAt(d) / 2 + BARRIER_SETBACK + 1.3), Math.PI / 2, k);
    }
    for (let d = MARSHAL_SPACING / 2; d < t.length; d += MARSHAL_SPACING)
      this.addBeside('marshal', d, -(t.widthAt(d) / 2 + BARRIER_SETBACK + 1.6), 0, 0);
  }

  /** 150, 100 and 50 m boards on the outside of the track before every real braking corner. */
  private addBrakeBoards(): void {
    const t = this.track;
    for (const c of t.corners) {
      if (Math.abs(c.angle) < 50) continue;
      const side = c.dir === 'L' ? 1 : -1;
      for (const [kind, before] of [
        ['board150', 150],
        ['board100', 100],
        ['board50', 50],
      ] as const) {
        const d = c.at - 25 - before;
        this.addBeside(kind, d, side * (t.widthAt(d) / 2 + BARRIER_SETBACK + 1.2), Math.PI / 2, 0);
      }
    }
  }

  private addTrees(): void {
    const w = this.world;
    for (const tree of w.trees) this.addTree(tree.p[0], tree.p[1]);
    for (const row of w.treeRows) this.addTreeRow(row);
    w.parks.forEach((park, i) => {
      this.scatterInPark(park, i);
    });
  }

  private addTreeRow(row: readonly Pt[]): void {
    for (let i = 0; i + 1 < row.length; i++) {
      const a = row[i];
      const b = row[i + 1];
      if (!a || !b) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const count = Math.max(1, Math.round(len / 8));
      for (let k = 0; k < count; k++)
        this.addTree(a[0] + ((b[0] - a[0]) * k) / count, a[1] + ((b[1] - a[1]) * k) / count);
    }
  }

  /** Trees on a jittered grid inside a park, with gaps, plus the odd bush. */
  private scatterInPark(park: readonly Pt[], parkIndex: number): void {
    const inside = new PolygonIndex([park]);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of park) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    const s = PARK_TREE_SPACING;
    for (let gy = Math.floor(y0 / s); gy <= Math.floor(y1 / s); gy++)
      for (let gx = Math.floor(x0 / s); gx <= Math.floor(x1 / s); gx++) {
        const pick = hashf(gx, gy, this.seed + 11);
        if (pick > 0.62) continue;
        const x = (gx + 0.15 + 0.7 * hashf(gx, gy, this.seed + 12)) * s;
        const y = (gy + 0.15 + 0.7 * hashf(gx, gy, this.seed + 13)) * s;
        if (!inside.contains(x, y)) continue;
        if (pick < 0.1) this.addIfFree('bush', x, y, gx * 31 + gy + parkIndex);
        else this.addTree(x, y);
      }
  }

  private addTree(x: number, y: number): void {
    const h = hashf(Math.round(x * 3), Math.round(y * 3), this.seed + 21);
    const nearSea = this.world.coastline.some((line) => distanceToPolyline(x, y, line) < PALM_BELT);
    const kind: DressingKind = nearSea && h < 0.55 ? 'palm' : h < 0.82 ? 'broadleaf' : 'cypress';
    this.addIfFree(kind, x, y, Math.floor(h * 1000));
  }

  /** Nothing grows on the track, inside a building or in the water. */
  private addIfFree(kind: DressingKind, x: number, y: number, variant: number): void {
    if (this.buildings.contains(x, y) || this.open.contains(x, y)) return;
    const p = this.track.locate(x, y);
    if (Math.abs(p.offset) < this.track.widthAt(p.d) / 2 + BARRIER_SETBACK + 2) return;
    this.add(
      kind,
      [x, y],
      hashf(Math.round(x), Math.round(y), this.seed + 5) * Math.PI * 2,
      variant,
    );
  }

  /** Place something beside the track; `turn` is added to the track direction. Skipped inside a building. */
  private addBeside(
    kind: DressingKind,
    d: number,
    offset: number,
    turn: number,
    variant: number,
  ): void {
    const p = this.track.pointBeside(d, offset);
    if (this.buildings.contains(p[0], p[1])) return;
    this.add(kind, p, this.track.headingAt(d) + turn, variant);
  }

  private add(kind: DressingKind, p: Pt, angle: number, variant: number): void {
    this.placements.push({ kind, x: p[0], y: p[1], angle, variant });
  }
}
