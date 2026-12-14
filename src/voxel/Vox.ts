import type { Rgb } from '@/core/color';
import { lerp } from '@/core/math';

/** A colour, or a function that picks one per voxel (return null to leave the voxel alone). */
export type Paint = Rgb | ((x: number, y: number, z: number) => Rgb | null);

/** How a voxel takes light. */
export const enum VoxKind {
  Empty = 0,
  Solid = 1,
  /** never shaded: lamps, screens */
  Emissive = 2,
  /** no side shading: thin flat things such as wings and signs */
  Flat = 3,
}

/**
 * A small 3D grid of coloured voxels with drawing primitives. Pure data, no canvas.
 * Model space: x runs along the object, y across, z up.
 */
export class Vox {
  readonly colour: Uint32Array;
  readonly kind: Uint8Array;
  /**
   * Shading hint read by shadeVox. When false, gentle slopes built as one-voxel stairs shade as one smooth
   * panel: a top face next to a neighbour only one voxel higher gets no contact shadow (steps of two or more
   * keep it), and a buried voxel, which a sprite stack shows only as the riser under a step, takes the light
   * of the surface above it. Default true: the classic look.
   */
  stepShadow = true;

  constructor(
    readonly sx: number,
    readonly sy: number,
    readonly sz: number,
  ) {
    this.colour = new Uint32Array(sx * sy * sz);
    this.kind = new Uint8Array(sx * sy * sz);
  }

  inside(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }

  index(x: number, y: number, z: number): number {
    return x + this.sx * (y + this.sy * z);
  }

  kindAt(x: number, y: number, z: number): VoxKind {
    return this.inside(x, y, z)
      ? ((this.kind[this.index(x, y, z)] ?? 0) as VoxKind)
      : VoxKind.Empty;
  }

  colourAt(x: number, y: number, z: number): Rgb {
    return this.inside(x, y, z) ? (this.colour[this.index(x, y, z)] ?? 0) : 0;
  }

  set(x: number, y: number, z: number, paint: Paint, kind: VoxKind = VoxKind.Solid): this {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    if (!this.inside(xi, yi, zi)) return this;
    const c = typeof paint === 'function' ? paint(xi, yi, zi) : paint;
    if (c === null) return this;
    const i = this.index(xi, yi, zi);
    this.colour[i] = c;
    this.kind[i] = kind;
    return this;
  }

  clear(x: number, y: number, z: number): this {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    if (this.inside(xi, yi, zi)) this.kind[this.index(xi, yi, zi)] = VoxKind.Empty;
    return this;
  }

  /** Filled box, upper bounds exclusive. */
  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    paint: Paint,
    kind: VoxKind = VoxKind.Solid,
  ): this {
    for (let z = z0; z < z1; z++)
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.set(x, y, z, paint, kind);
    return this;
  }

  /** Remove a box, upper bounds exclusive. */
  cut(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): this {
    for (let z = z0; z < z1; z++)
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.clear(x, y, z);
    return this;
  }

  ellipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    paint: Paint,
    kind: VoxKind = VoxKind.Solid,
  ): this {
    for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++)
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x + 0.5 - cx) / rx;
          const dy = (y + 0.5 - cy) / ry;
          const dz = (z + 0.5 - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1) this.set(x, y, z, paint, kind);
        }
    return this;
  }

  /** Vertical cylinder or cone from z0 (inclusive) to z1 (exclusive). The radius may vary with t = 0..1 up the shape. */
  cylinder(
    cx: number,
    cy: number,
    z0: number,
    z1: number,
    radius: number | ((t: number) => number),
    paint: Paint,
    kind: VoxKind = VoxKind.Solid,
  ): this {
    for (let z = z0; z < z1; z++) {
      const t = z1 - z0 > 1 ? (z - z0) / (z1 - z0 - 1) : 0;
      const r = typeof radius === 'function' ? radius(t) : radius;
      if (r <= 0) continue;
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          if (dx * dx + dy * dy <= r * r) this.set(x, y, z, paint, kind);
        }
    }
    return this;
  }

  line(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    paint: Paint,
    kind: VoxKind = VoxKind.Solid,
  ): this {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), 1) * 2;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      this.set(
        Math.round(lerp(x0, x1, t)),
        Math.round(lerp(y0, y1, t)),
        Math.round(lerp(z0, z1, t)),
        paint,
        kind,
      );
    }
    return this;
  }

  /** Repaint the voxels that can be seen. fn returns a new colour or null to keep the old one. */
  repaint(fn: (x: number, y: number, z: number, c: Rgb, top: boolean) => Rgb | null): this {
    for (let z = 0; z < this.sz; z++)
      for (let y = 0; y < this.sy; y++)
        for (let x = 0; x < this.sx; x++) {
          const i = this.index(x, y, z);
          if (!this.kind[i]) continue;
          const top = !this.kindAt(x, y, z + 1);
          const side =
            !this.kindAt(x - 1, y, z) ||
            !this.kindAt(x + 1, y, z) ||
            !this.kindAt(x, y - 1, z) ||
            !this.kindAt(x, y + 1, z);
          if (!top && !side) continue;
          const c = fn(x, y, z, this.colour[i] ?? 0, top);
          if (c !== null) this.colour[i] = c;
        }
    return this;
  }

  /** Highest filled level + 1. */
  filledHeight(): number {
    for (let z = this.sz - 1; z >= 0; z--) {
      const base = this.sx * this.sy * z;
      for (let i = 0; i < this.sx * this.sy; i++) if (this.kind[base + i]) return z + 1;
    }
    return 0;
  }
}
