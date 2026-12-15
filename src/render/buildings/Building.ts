import { PX_PER_M } from '@/core/units';
import type { Building as RawBuilding } from '@/world/types';
import type { SceneItem, ScreenBox } from '../Scene';
import { planBuilding, type BuildingPlan } from './BuildingPlan';
import {
  cellDepth,
  cutRing,
  gridOver,
  longestEdgeAngle,
  makeFrame,
  ringBox,
  ringCentroid,
  ringFromPoints,
  ringPerimeter,
  ringToLocal,
  segmentNearRing,
  signedArea,
  toLocalX,
  toLocalY,
  type CellCut,
  type CutGrid,
  type Frame,
  type Ring,
} from './geometry';
import { massBuilding } from './massing';
import { Prism, type LocalMatrix } from './Prism';
import { ROOF_TEXELS_PER_M } from './RoofPainter';
import type { PrismPainter } from './PrismPainter';
import type { ViewFrame } from './ViewFrame';

/** Footprints are cut into pieces of about this size for depth sorting, metres. */
const CELL_M = 12;
/** A car this close to a building in front of it counts as covered, metres. */
const REVEAL_MARGIN = 1.6;
/** Below this the building is drawn as one see-through piece. */
const SOLID_ALPHA = 0.995;

/** Screen pixels added around a box for the outlines. */
const BOX_PAD = 3;

/** Grow `box` to hold a prism as projected this frame: its foot and its top. */
function addPrismBox(box: ScreenBox, p: Prism): void {
  for (let i = 0; i < p.n; i++) {
    const x = p.sx[i] ?? 0;
    const y = p.sy[i] ?? 0;
    box.x0 = Math.min(box.x0, x - BOX_PAD);
    box.x1 = Math.max(box.x1, x + BOX_PAD);
    box.y0 = Math.min(box.y0, y - p.topPx - BOX_PAD);
    box.y1 = Math.max(box.y1, y - p.basePx + BOX_PAD);
  }
}

function clearBox(box: ScreenBox): void {
  box.x0 = box.y0 = Infinity;
  box.x1 = box.y1 = -Infinity;
}

/**
 * One piece of a building's main block: the walls that run through one grid cell of its footprint and the
 * part of the roof over that cell. Pieces are sorted on their own, so a long building can stand both behind
 * one tree and in front of another.
 */
class CellItem implements SceneItem {
  depth = 0;
  /** screen area of the walls and roof of this cell: its grid square at foot and top level */
  readonly box: ScreenBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  /** screen position of the anchor at ground level, this frame */
  ax = 0;
  ay = 0;
  /** the piece that draws the shadow of the whole building this frame */
  castsShadow = false;
  private readonly order: Uint8Array;

  constructor(
    private readonly owner: Building,
    readonly cut: CellCut,
  ) {
    this.order = new Uint8Array(cut.pieces.length);
  }

  /** Depth for this frame, and the order to draw the walls in (far to near). */
  place(m: LocalMatrix): void {
    const { cut, order } = this;
    const p = this.owner.base;
    this.ax = m.m11 * cut.anchorX + m.m21 * cut.anchorY + m.tx;
    this.ay = m.m12 * cut.anchorX + m.m22 * cut.anchorY + m.ty;
    this.depth = cellDepth(cut.pieces, p.facing, p.sy, this.ay);
    const g = this.owner.grid;
    const box = this.box;
    clearBox(box);
    for (let k = 0; k < 4; k++) {
      const lx = g.x0 + (cut.ix + (k & 1)) * g.cellX;
      const ly = g.y0 + (cut.iy + (k >> 1)) * g.cellY;
      const x = m.m11 * lx + m.m21 * ly + m.tx;
      const y = m.m12 * lx + m.m22 * ly + m.ty;
      box.x0 = Math.min(box.x0, x - BOX_PAD);
      box.x1 = Math.max(box.x1, x + BOX_PAD);
      box.y0 = Math.min(box.y0, y - p.topPx - BOX_PAD);
      box.y1 = Math.max(box.y1, y - p.basePx + BOX_PAD);
    }
    const pieces = cut.pieces;
    for (let i = 0; i < pieces.length; i++) {
      let k = i;
      const d = CellItem.pieceY(p, i, pieces);
      while (k > 0 && CellItem.pieceY(p, order[k - 1] ?? 0, pieces) > d) {
        order[k] = order[k - 1] ?? 0;
        k--;
      }
      order[k] = i;
    }
  }

  private static pieceY(p: Prism, index: number, pieces: CellCut['pieces']): number {
    const piece = pieces[index];
    if (!piece) return 0;
    const a = p.sy[piece.edge] ?? 0;
    const b = p.sy[piece.edge + 1 === p.n ? 0 : piece.edge + 1] ?? 0;
    return a + (b - a) * ((piece.t0 + piece.t1) / 2);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const b = this.owner;
    const p = b.base;
    const painter = b.painter;
    const pieces = this.cut.pieces;
    ctx.imageSmoothingEnabled = false;
    for (let k = 0; k < pieces.length; k++) {
      const piece = pieces[this.order[k] ?? 0];
      if (piece && p.facing[piece.edge] === 1) painter.wall(ctx, p, piece.edge, piece.t0, piece.t1);
    }
    this.drawRoof(ctx);
    for (const piece of pieces) painter.topLine(ctx, p, piece.edge, piece.t0, piece.t1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** The part of the roof image over this cell, one texel wider on the sides that go on. */
  private drawRoof(ctx: CanvasRenderingContext2D): void {
    const b = this.owner;
    const roof = b.base.roof;
    if (!roof) return;
    const g = b.grid;
    const { ix, iy } = this.cut;
    const w = roof.canvas.width;
    const h = roof.canvas.height;
    const x0 = ix === 0 ? 0 : Math.floor((g.x0 + ix * g.cellX) * ROOF_TEXELS_PER_M - roof.x0) - 1;
    const x1 =
      ix === g.nx - 1
        ? w
        : Math.ceil((g.x0 + (ix + 1) * g.cellX) * ROOF_TEXELS_PER_M - roof.x0) + 1;
    const y0 = iy === 0 ? 0 : Math.floor((g.y0 + iy * g.cellY) * ROOF_TEXELS_PER_M - roof.y0) - 1;
    const y1 =
      iy === g.ny - 1
        ? h
        : Math.ceil((g.y0 + (iy + 1) * g.cellY) * ROOF_TEXELS_PER_M - roof.y0) + 1;
    b.painter.roof(ctx, b, b.base, x0, y0, Math.min(w, x1) - x0, Math.min(h, y1) - y0);
  }

  drawShadow(ctx: CanvasRenderingContext2D): void {
    if (this.castsShadow) this.owner.drawShadow(ctx);
  }
}

/** A block that stands on the main block: a dome tier, a turret, a plant floor, an upper part of a tower. */
class CrownItem implements SceneItem {
  depth = 0;
  readonly box: ScreenBox = { x0: 0, y0: 0, x1: 0, y1: 0 };

  constructor(
    private readonly owner: Building,
    readonly prism: Prism,
    /** the cells of the main block this prism stands over */
    private readonly under: readonly CellItem[],
    private readonly rank: number,
  ) {}

  /** After every piece of the main block it stands on, and after the blocks below it. */
  place(): void {
    let depth = -Infinity;
    for (const cell of this.under) depth = Math.max(depth, cell.depth);
    if (depth === -Infinity) depth = this.prism.sy[0] ?? 0;
    this.depth = depth + 0.01 * (1 + this.rank);
    clearBox(this.box);
    addPrismBox(this.box, this.prism);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.imageSmoothingEnabled = false;
    this.owner.painter.whole(ctx, this.owner, this.prism);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}

/** The whole building in one faint piece, for when it stands between a car and the viewer. */
class GhostItem implements SceneItem {
  depth = 0;
  /** the whole building */
  readonly box: ScreenBox = { x0: 0, y0: 0, x1: 0, y1: 0 };

  constructor(private readonly owner: Building) {}

  draw(ctx: CanvasRenderingContext2D): void {
    const b = this.owner;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = b.alpha;
    for (const p of b.prisms) b.painter.whole(ctx, b, p);
    // the footprint stays readable on the ground
    ctx.globalAlpha = Math.max(b.alpha, 0.55);
    for (let i = 0; i < b.base.n; i++) b.painter.footLine(ctx, b.base, i);
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  drawShadow(ctx: CanvasRenderingContext2D): void {
    this.owner.drawShadow(ctx);
  }
}

/**
 * One building of the city: what it is made of and the scene items that draw it. It keeps its outline in a
 * local frame turned along its longest wall, so roof patterns run square to the building.
 */
export class Building implements LocalMatrix {
  readonly plan: BuildingPlan;
  readonly prisms: Prism[];
  /** the block that stands on the ground */
  readonly base: Prism;
  readonly grid: CutGrid;
  /** centre and reach of the footprint, world metres */
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  /** height of the highest point, metres */
  readonly maxZ: number;
  /** local metres to screen pixels, this frame */
  m11 = 1;
  m12 = 0;
  m21 = 0;
  m22 = 1;
  tx = 0;
  ty = 0;
  /** 1 = solid; lower while the building is in front of a car */
  alpha = 1;
  /** frame bookkeeping of the renderer */
  seenFrame = -1;
  aheadFrame = -1;
  /** screen pixels between the building and the picture, while it waits to be painted ahead of time */
  aheadGap = 0;
  usedFrame = -1;
  textureBytes = 0;
  private readonly frame: Frame;
  private readonly cells: CellItem[];
  private readonly crowns: CrownItem[];
  private readonly ghost: GhostItem;
  private readonly cellReach: number;

  private constructor(
    readonly name: string | null,
    readonly id: string | null,
    ring: Ring,
    kind: string,
    h: number | null,
    readonly painter: PrismPainter,
  ) {
    const [cx, cy] = ringCentroid(ring);
    this.cx = cx;
    this.cy = cy;
    this.plan = planBuilding({
      id,
      name,
      kind,
      h,
      area: Math.abs(signedArea(ring)),
      perimeter: ringPerimeter(ring),
      cx,
      cy,
    });
    this.frame = makeFrame(cx, cy, longestEdgeAngle(ring));
    const local = ringToLocal(ring, this.frame);
    this.prisms = massBuilding(this.plan, local).map(
      (s, i) => new Prism(s.ring, s.z0, s.z1, s.skin, this.plan.seed + i * 7919),
    );
    const base = this.prisms[0];
    if (!base) throw new Error('a building needs a main block');
    this.base = base;
    let radius = 0;
    let maxZ = 0;
    for (let i = 0; i < local.length; i += 2)
      radius = Math.max(radius, Math.hypot(local[i] ?? 0, local[i + 1] ?? 0));
    for (const p of this.prisms) maxZ = Math.max(maxZ, p.z1);
    this.radius = radius;
    this.maxZ = maxZ;
    this.grid = gridOver(ringBox(local), CELL_M);
    this.cellReach = (Math.hypot(this.grid.cellX, this.grid.cellY) / 2) * PX_PER_M + 4;
    this.cells = cutRing(local, this.grid).map((cut) => new CellItem(this, cut));
    this.crowns = this.prisms.slice(1).map((p, i) => new CrownItem(this, p, this.cellsUnder(p), i));
    this.ghost = new GhostItem(this);
  }

  /** Null for footprints without an area. */
  static from(raw: RawBuilding, painter: PrismPainter): Building | null {
    const ring = ringFromPoints(raw.poly);
    if (!ring) return null;
    const b = new Building(raw.name, raw.id, ring, raw.kind, raw.h, painter);
    return b.cells.length > 0 ? b : null;
  }

  private cellsUnder(p: Prism): CellItem[] {
    const box = ringBox(p.ring);
    const g = this.grid;
    const hit = this.cells.filter(
      ({ cut }) =>
        g.x0 + cut.ix * g.cellX < box.x1 &&
        g.x0 + (cut.ix + 1) * g.cellX > box.x0 &&
        g.y0 + cut.iy * g.cellY < box.y1 &&
        g.y0 + (cut.iy + 1) * g.cellY > box.y0,
    );
    return hit.length > 0 ? hit : this.cells;
  }

  /** Work out where everything is on screen this frame. */
  place(view: ViewFrame): void {
    const { cos, sin, ox, oy } = this.frame;
    this.m11 = view.a * cos + view.c * sin;
    this.m21 = -view.a * sin + view.c * cos;
    this.m12 = view.b * cos + view.d * sin;
    this.m22 = -view.b * sin + view.d * cos;
    this.tx = view.a * ox + view.c * oy + view.e;
    this.ty = view.b * ox + view.d * oy + view.f;
    for (const p of this.prisms) p.project(this);
    for (const cell of this.cells) cell.place(this);
    for (const crown of this.crowns) crown.place();
  }

  /** Does every block have its textures? */
  get baked(): boolean {
    for (const p of this.prisms) if (!p.strip || !p.roof) return false;
    return true;
  }

  /** Paint missing textures. Returns the bytes added. */
  bake(): number {
    let bytes = 0;
    for (const p of this.prisms) bytes += this.painter.bake(p);
    this.textureBytes += bytes;
    return bytes;
  }

  /**
   * Paint a part of the textures that are missing (about `texels` facade columns, or one roof), so a big
   * building can be painted over several frames before it comes into view. Returns the bytes added.
   */
  bakeStep(texels: number): number {
    for (const p of this.prisms) {
      if (p.strip && p.roof) continue;
      const bytes = this.painter.bakeStep(p, texels);
      this.textureBytes += bytes;
      return bytes;
    }
    return 0;
  }

  /** Drop the textures; they are painted again when the building next comes into view. */
  release(): number {
    const bytes = this.textureBytes;
    for (const p of this.prisms) {
      p.strip = p.roof = null;
      p.stripJob = null;
      p.roofJob = null;
    }
    this.textureBytes = 0;
    return bytes;
  }

  /**
   * Does the building hide a point on the ground from the viewer? It does when the footprint lies on the
   * line from the point towards the viewer, no farther than the roof reaches.
   */
  covers(wx: number, wy: number, view: ViewFrame): boolean {
    const reachPx = this.maxZ * PX_PER_M;
    const reach = reachPx * Math.hypot(view.downX, view.downY);
    if (Math.hypot(wx - this.cx, wy - this.cy) > this.radius + reach + 2 * REVEAL_MARGIN)
      return false;
    const f = this.frame;
    const unit = REVEAL_MARGIN / Math.hypot(view.downX, view.downY);
    // start a little towards the viewer: a wall right behind the car hides nothing
    const ax = wx + view.downX * unit;
    const ay = wy + view.downY * unit;
    const bx = wx + view.downX * Math.max(unit, reachPx);
    const by = wy + view.downY * Math.max(unit, reachPx);
    return segmentNearRing(
      this.base.ring,
      toLocalX(f, ax, ay),
      toLocalY(f, ax, ay),
      toLocalX(f, bx, by),
      toLocalY(f, bx, by),
      REVEAL_MARGIN,
    );
  }

  /** Push the pieces that can be seen on the screen of this frame. */
  collect(view: ViewFrame, out: SceneItem[]): void {
    if (this.alpha < SOLID_ALPHA) {
      let depth = -Infinity;
      for (const cell of this.cells) depth = Math.max(depth, cell.depth);
      this.ghost.depth = depth + 1;
      clearBox(this.ghost.box);
      for (const p of this.prisms) addPrismBox(this.ghost.box, p);
      out.push(this.ghost);
      return;
    }
    const reach = this.cellReach;
    const lift = this.base.topPx;
    let shadowGiven = false;
    for (const cell of this.cells) {
      if (
        cell.ax < -reach ||
        cell.ax > view.width + reach ||
        cell.ay < -reach ||
        cell.ay - lift > view.height + reach
      )
        continue;
      cell.castsShadow = !shadowGiven;
      shadowGiven = true;
      out.push(cell);
    }
    if (!shadowGiven) {
      // only the shadow reaches into the picture
      const first = this.cells[0];
      if (first) {
        first.castsShadow = true;
        out.push(first);
      }
    }
    for (const crown of this.crowns) out.push(crown);
  }

  drawShadow(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#000';
    ctx.beginPath();
    for (const p of this.prisms) this.painter.shadowPath(ctx, p);
    ctx.fill();
  }
}
