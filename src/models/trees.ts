import { mix } from '@/core/color';
import { TAU } from '@/core/math';
import { hashf, mulberry32, type Rng } from '@/core/rng';
import { vx } from '@/core/units';
import { Vox } from '@/voxel/Vox';
import { leaves, speck, sunlit, type VoxelPaint } from './paint';

/**
 * Street and park trees of Baku at real size. Every builder takes a variant number: the same number always
 * gives the same tree. Trees are round props: the trunk stands on the model centre.
 */

export const TREE_VARIANTS = 3;

const between = (rnd: Rng, lo: number, hi: number): number => lo + rnd() * (hi - lo);

/** Date palm of the seaside boulevard: a slim ringed trunk and a crown of arching feather fronds. */
export function buildDatePalm(variant: number): Vox {
  const rnd = mulberry32(1301 + variant * 97);
  const h = vx(between(rnd, 6.2, 8.2));
  const reach = vx(3.4);
  const S = 2 * reach + 6;
  const c = S / 2;
  const v = new Vox(S, S, h + vx(1.9));
  const lean = between(rnd, 0, 5);
  const leanDir = rnd() * TAU;
  const at = (z: number): { x: number; y: number } => {
    const t = z / h;
    return { x: c + Math.cos(leanDir) * lean * t * t, y: c + Math.sin(leanDir) * lean * t * t };
  };
  for (let z = 0; z < h; z++) {
    const p = at(z);
    // old leaf bases leave a diamond pattern of rings
    const bark = z % 3 === 0 ? 0x6f5334 : hashf(z, variant, 3) < 0.5 ? 0x94744a : 0x86683f;
    v.cylinder(p.x, p.y, z, z + 1, z < 3 ? 2.6 : 1.9, bark);
  }
  const head = at(h);
  v.ellipsoid(head.x, head.y, h - 1, 3.2, 3.2, 4, 0x7a5a36);
  const fronds = 18 + Math.floor(rnd() * 4);
  for (let i = 0; i < fronds; i++) {
    const tier = i % 3;
    const dead = tier === 2 && rnd() < 0.2;
    frond(v, head.x, head.y, h, {
      dir: (i / fronds) * TAU + between(rnd, -0.12, 0.12),
      length: reach * between(rnd, 0.95, 1.15) * (tier === 0 ? 0.85 : 1),
      // the young fronds in the middle stand up, the old outer ones hang
      elevation: dead ? -0.4 : ([1.25, 0.75, 0.3][tier] ?? 0.5),
      bend: dead ? 0.8 : between(rnd, 1.1, 1.4),
      dead,
    });
  }
  // clusters of dates under the crown
  for (let i = 0; i < 3; i++) {
    const a = rnd() * TAU;
    v.ellipsoid(
      head.x + Math.cos(a) * 3.5,
      head.y + Math.sin(a) * 3.5,
      h - 4,
      1.5,
      1.5,
      2,
      0xc9822a,
    );
  }
  return v;
}

interface Frond {
  dir: number;
  /** length along the curve, voxels */
  length: number;
  /** angle above the horizon where the frond leaves the trunk, radians */
  elevation: number;
  /** how far it bends down over its length, radians */
  bend: number;
  dead: boolean;
}

/** One feather frond: a curved midrib with a comb of leaflets on both sides. */
function frond(v: Vox, x0: number, y0: number, z0: number, f: Frond): void {
  const cx = Math.cos(f.dir);
  const cy = Math.sin(f.dir);
  const steps = Math.round(f.length * 2);
  let d = 0;
  let z = z0;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const slope = f.elevation - f.bend * t;
    d += Math.cos(slope) * 0.5;
    z += Math.sin(slope) * 0.5;
    const x = x0 + cx * d;
    const y = y0 + cy * d;
    v.set(x, y, z, f.dead ? 0x8a7444 : 0x3f6f3c);
    if (t < 0.12 || k % 4 > 1) continue;
    const green = f.dead ? 0x9a8450 : t > 0.8 ? 0x8fae5a : k % 8 < 4 ? 0x4a8246 : 0x5c9450;
    const half = t > 0.85 ? 1 : 3;
    for (let w = 1; w <= half; w++) {
      // leaflets hang a little below the midrib
      v.set(x - cy * w, y + cx * w, z - (w >> 1), green);
      v.set(x + cy * w, y - cx * w, z - (w >> 1), green);
    }
  }
}

/** Oriental plane, the big street tree of Baku: mottled pale bark, heavy limbs, a wide domed crown. */
export function buildPlaneTree(variant: number): Vox {
  const rnd = mulberry32(2203 + variant * 131);
  const h = vx(between(rnd, 10, 12.5));
  const r = vx(between(rnd, 3.6, 4.4));
  const S = 2 * r + 10;
  const c = S / 2;
  const v = new Vox(S, S, h + 2);
  const trunkTop = vx(between(rnd, 3.2, 4));
  const bark = speck(
    [
      [0xa39a82, 4],
      [0xc6bfa6, 3],
      [0x7d7a60, 2],
      [0x8d8468, 2],
    ],
    17 + variant,
  );
  v.cylinder(c, c, 0, trunkTop + 6, (t) => 3.4 - t * 1, bark);
  v.cylinder(c, c, 0, 2, 4.4, bark);
  const crown = h - trunkTop;
  const foliage = sunlit(
    planeFoliage(variant, trunkTop, h),
    { x: c, y: c, z: h - (h - trunkTop) * 0.5, radius: r },
    0.2,
  );
  const limbs = 5;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * TAU + between(rnd, -0.3, 0.3);
    const d = r * between(rnd, 0.45, 0.65);
    const bx = c + Math.cos(a) * d;
    const by = c + Math.sin(a) * d;
    const bz = trunkTop + crown * between(rnd, 0.3, 0.5);
    for (const o of [0, 1]) v.line(c + o, c, trunkTop, bx + o, by, bz, 0x8d8468);
    const rr = r * between(rnd, 0.5, 0.62);
    v.ellipsoid(bx, by, bz + 2, rr, rr, crown * between(rnd, 0.3, 0.4), toned(foliage, rnd));
  }
  v.ellipsoid(c, c, h - crown * 0.42, r * 0.78, r * 0.78, crown * 0.42, foliage);
  // smaller clumps break up the outline; each has its own tone so the crown is not one flat green
  for (let i = 0; i < 6; i++) {
    const a = rnd() * TAU;
    const d = r * between(rnd, 0.25, 0.6);
    const rr = r * between(rnd, 0.35, 0.5);
    const clump = toned(foliage, rnd);
    v.ellipsoid(c + Math.cos(a) * d, c + Math.sin(a) * d, h - rr * 0.8, rr, rr, rr * 0.8, clump);
  }
  return v;
}

/** The same foliage a little darker or lighter, for one clump of a crown. */
function toned(paint: VoxelPaint, rnd: Rng): VoxelPaint {
  const k = between(rnd, -0.16, 0.14);
  return (x, y, z) => mix(paint(x, y, z), k < 0 ? 0x1f3d1c : 0xa8c45e, Math.abs(k));
}

/** Plane leaves: lighter and yellower towards the top of the crown where the sun reaches. */
function planeFoliage(variant: number, z0: number, z1: number): VoxelPaint {
  const base = leaves(0x3c6b2e, 0x4f8638, 0x6ea045, 31 + variant);
  return (x, y, z) => {
    const t = (z - z0) / (z1 - z0);
    return mix(
      mix(base(x, y, z), 0x24451f, 0.35 * (1 - t)),
      0x9dbb55,
      t > 0.7 ? (t - 0.7) * 0.5 : 0,
    );
  };
}

/** Mediterranean cypress: a dark, narrow flame on a short trunk. */
export function buildCypress(variant: number): Vox {
  const rnd = mulberry32(3307 + variant * 59);
  const h = vx(between(rnd, 8, 11.5));
  const r = vx(between(rnd, 0.85, 1.15));
  const S = 2 * r + 6;
  const c = S / 2;
  const v = new Vox(S, S, h + 1);
  v.cylinder(c, c, 0, 6, 1.6, 0x5c4630);
  const foliage = sunlit(
    leaves(0x1c3a26, 0x27502f, 0x366a3b, 53 + variant),
    { x: c, y: c, z: h * 0.45, radius: r * 1.6 },
    0.34,
  );
  const skew = between(rnd, -0.8, 0.8);
  for (let z = 4; z < h; z++) {
    const t = (z - 4) / (h - 4);
    // widest a quarter of the way up, then a long taper to the tip
    const profile = t < 0.25 ? 0.7 + 1.2 * t : Math.pow(1 - (t - 0.25) / 0.75, 0.75);
    const wobble = 1 + 0.12 * (hashf(z >> 2, variant, 6) - 0.5);
    const rz = Math.max(0.8, r * profile * wobble);
    v.cylinder(c + skew * t, c, z, z + 1, rz, (x, y, zz) =>
      mix(foliage(x, y, zz), 0x4c7f43, t * 0.25),
    );
  }
  return v;
}

/**
 * Eldar (stone) pine, the common park and roadside pine of Baku: a bare reddish trunk that often leans, limbs
 * that fan out at the top and a dark, flat-bottomed umbrella crown.
 */
export function buildStonePine(variant: number): Vox {
  const rnd = mulberry32(5501 + variant * 113);
  const h = vx(between(rnd, 9, 12));
  const r = vx(between(rnd, 3.3, 4.3));
  const depth = vx(between(rnd, 1.9, 2.4));
  const S = 2 * r + 4;
  const c = S / 2;
  const v = new Vox(S, S, h + 2);
  const base = h - depth;
  const lean = between(rnd, 0, 6);
  const leanDir = rnd() * TAU;
  // the trunk leans across the model centre, so foot and crown are each half the lean away from it
  const at = (z: number): { x: number; y: number } => {
    const t = z / base;
    const off = lean * (t * t - 0.5);
    return { x: c + Math.cos(leanDir) * off, y: c + Math.sin(leanDir) * off };
  };
  const top = at(base);
  const foliage = sunlit(
    leaves(0x1d4429, 0x2a5a34, 0x3d7543, 91 + variant),
    { x: top.x, y: top.y, z: base + depth * 0.35, radius: r * 0.7 },
    0.5,
  );
  // the crown: a thin, wide plate with a ring of cushions on its rim and a few on top, flat underneath
  v.ellipsoid(top.x, top.y, base + 1, r * 0.8, r * 0.8, depth * 0.6, foliage);
  for (let i = 0; i < 10; i++) {
    const onRim = i < 7;
    const a = (i / (onRim ? 7 : 3)) * TAU + between(rnd, -0.3, 0.3);
    const d = r * (onRim ? between(rnd, 0.62, 0.72) : between(rnd, 0.1, 0.35));
    const rr = r * between(rnd, 0.26, 0.34);
    const lift = (onRim ? between(rnd, 0, 0.25) : between(rnd, 0.35, 0.5)) * depth;
    const x = top.x + Math.cos(a) * d;
    const y = top.y + Math.sin(a) * d;
    v.ellipsoid(x, y, base + lift, rr, rr, depth * 0.55, foliage);
  }
  v.cut(0, 0, 0, S, S, base - 1);
  v.repaint((_x, _y, z, col) => (z < base + 1 ? mix(col, 0x0f2416, 0.45) : null));
  const bark = speck(
    [
      [0x8a5a3c, 4],
      [0x6f4630, 3],
      [0xa87450, 2],
    ],
    19 + variant,
  );
  for (let z = 0; z <= base; z++) {
    const p = at(z);
    v.cylinder(p.x, p.y, z, z + 1, z < 3 ? 3 : 2.4 - z / base, (x, y) =>
      bark(x >> 1, y >> 1, z >> 1),
    );
  }
  // limbs fan out under the crown
  const fork = Math.round(base * 0.72);
  const from = at(fork);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + between(rnd, -0.3, 0.3);
    const d = r * between(rnd, 0.4, 0.6);
    for (const o of [0, 1])
      v.line(
        from.x + o,
        from.y,
        fork,
        top.x + Math.cos(a) * d + o,
        top.y + Math.sin(a) * d,
        base,
        0x6f4630,
      );
  }
  return v;
}

/** Olive: a short, thick, twisted trunk and a loose round crown of grey-green leaves. */
export function buildOlive(variant: number): Vox {
  const rnd = mulberry32(6607 + variant * 151);
  const h = vx(between(rnd, 4.2, 5.4));
  const r = vx(between(rnd, 1.9, 2.4));
  const S = 2 * r + 6;
  const c = S / 2;
  const v = new Vox(S, S, h + 2);
  const fork = vx(between(rnd, 1.2, 1.6));
  const bark = speck(
    [
      [0x6b6152, 4],
      [0x857a68, 3],
      [0x4f473c, 2],
    ],
    23 + variant,
  );
  const twist = rnd() * TAU;
  for (let z = 0; z < fork + 3; z++) {
    const wob = Math.sin(z * 0.5 + twist) * 1.1;
    v.cylinder(c + wob, c - wob * 0.6, z, z + 1, z < 2 ? 3.4 : 2.6, bark);
  }
  const crown = h - fork;
  const foliage = sunlit(
    leaves(0x4f6846, 0x6b8659, 0x97ad84, 97 + variant),
    { x: c, y: c, z: fork + crown * 0.55, radius: r },
    0.36,
  );
  const clumps = 6;
  for (let i = 0; i < clumps; i++) {
    const a = (i / clumps) * TAU + between(rnd, -0.4, 0.4);
    const d = i === 0 ? 0 : r * between(rnd, 0.35, 0.55);
    const bx = c + Math.cos(a) * d;
    const by = c + Math.sin(a) * d;
    const bz = fork + crown * between(rnd, 0.45, 0.68);
    for (const o of [0, 1]) v.line(c + o, c, fork, bx + o, by, bz - 2, 0x5a5144);
    const rr = r * between(rnd, 0.48, 0.62);
    v.ellipsoid(bx, by, bz, rr, rr, crown * between(rnd, 0.3, 0.4), foliage);
  }
  return v;
}

/** Clipped evergreen shrub, about a metre high. */
export function buildBush(variant: number): Vox {
  const rnd = mulberry32(4409 + variant * 71);
  const r = vx(between(rnd, 0.55, 0.8));
  const h = vx(between(rnd, 0.8, 1.15));
  const S = 2 * r + 6;
  const c = S / 2;
  const v = new Vox(S, S, h + 2);
  const foliage = leaves(0x2c5a2a, 0x3d7434, 0x57923f, 71 + variant);
  v.ellipsoid(c, c, h * 0.45, r, r, h * 0.6, foliage);
  for (let i = 0; i < 3; i++) {
    const a = rnd() * TAU;
    v.ellipsoid(
      c + Math.cos(a) * r * 0.45,
      c + Math.sin(a) * r * 0.45,
      h * 0.5,
      r * 0.6,
      r * 0.6,
      h * 0.5,
      foliage,
    );
  }
  if (variant % 2 === 1)
    v.repaint((x, y, z, _c, top) => (top && hashf(x, y, z + 3) < 0.12 ? 0xe9e2f0 : null));
  return v;
}

export const HEDGE_WIDTH_M = 0.875;
export const HEDGE_HEIGHT_M = 1;

/** A straight piece of clipped hedge along model x. Pieces tile end to end. */
export function buildHedge(lengthM = 2): Vox {
  const L = vx(lengthM);
  const W = vx(HEDGE_WIDTH_M);
  const H = vx(HEDGE_HEIGHT_M);
  const v = new Vox(L, W, H);
  const side = leaves(0x2a5628, 0x386e31, 0x4c8a3a, 83);
  const topPaint = leaves(0x386e31, 0x4c8a3a, 0x65a245, 84);
  v.box(0, 0, 0, L, W, H - 1, side);
  v.box(0, 1, H - 1, L, W - 1, H, topPaint);
  // bare stems show at the foot
  v.repaint((x, y, z) => (z === 0 && hashf(x, y, 5) < 0.3 ? 0x4a3a26 : null));
  return v;
}
