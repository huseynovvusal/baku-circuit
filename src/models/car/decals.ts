import { sponsorById, type Sponsor } from '@/brands/brands';
import { EMBLEMS, PICTOGRAMS, rasterize } from '@/brands/emblems';
import { glyphOf, glyphWidth } from '@/brands/glyphs';
import type { TeamSponsors } from '@/brands/placement';
import type { Rgb } from '@/core/color';
import { VoxKind, type Vox } from '@/voxel/Vox';
import { MID } from './frame';
import { CARBON, LOGO_DARK, LOGO_LIGHT } from './palette';

/*
 * Sponsor marks on a car, painted onto the bodywork after it is built. At race zoom a car is about 1.5 screen
 * pixels per voxel, so a name in a 3 x 5 font turns into noise and hides the team colour. Each mark is therefore
 * one clean shape, never smaller than MIN_MARK voxels: the sponsor's emblem (or pictogram, or initial) as a
 * one-colour silhouette straight on the team paint, the way real cars carry white or black logos, plus a solid
 * bar for the wordmark. Only the rear wing carries a full sponsor panel, as on a real car.
 *
 *   title   both sidepod tops (emblem and wordmark bar) and the rear wing main plane (panel with emblem)
 *   second  the engine cover in front of the airbox, both rear wing endplates
 *   third   the halo, both front wing endplates (a sticker: field block with a wordmark stroke)
 */

/** Smallest emblem on a car, in voxels: below this an emblem stops reading as a shape at race zoom. */
export const MIN_MARK = 7;

/** A one-bit picture, row-major, top row first: true where the mark is. */
interface Stencil {
  readonly w: number;
  readonly h: number;
  readonly on: readonly boolean[];
}

/** The sponsor's emblem, else its pictogram, else its initial, as an n x n silhouette. */
export function markStencil(s: Sponsor, n: number): Stencil {
  const spec = EMBLEMS[s.id] ?? PICTOGRAMS[s.id];
  if (spec) {
    const raster = rasterize(spec, n, n);
    // a pictogram is drawn in field on a mark tile: its figure is the field paint
    const figure = EMBLEMS[s.id]
      ? (p: unknown): boolean => p === 'mark' || p === 'ink'
      : (p: unknown): boolean => p === 'field';
    return { w: n, h: n, on: raster.map(figure) };
  }
  return letterStencil([...s.name][0] ?? '', n);
}

/** A character of the small font, every font pixel doubled when there is room, centred in n x n. */
function letterStencil(ch: string, n: number): Stencil {
  const on = new Array<boolean>(n * n).fill(false);
  const glyph = glyphOf(ch, 'small');
  const gw = glyphWidth(ch, 'small');
  const k = n >= 10 ? 2 : 1;
  const ox = Math.floor((n - gw * k) / 2);
  const oy = Math.floor((n - 5 * k) / 2);
  glyph?.body.forEach((row, r) => {
    for (let c = 0; c < row.length; c++)
      if (row[c] === '#')
        for (let i = 0; i < k; i++)
          for (let j = 0; j < k; j++) on[(oy + r * k + i) * n + ox + c * k + j] = true;
  });
  return { w: n, h: n, on };
}

/** Plain RGB distance. */
function distance(a: Rgb, b: Rgb): number {
  const ch = (c: Rgb, s: number): number => (c >> s) & 255;
  return Math.hypot(ch(a, 16) - ch(b, 16), ch(a, 8) - ch(b, 8), ch(a, 0) - ch(b, 0));
}

function luma(c: Rgb): number {
  return 0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255);
}

/**
 * The colour a mark is printed in on `paint`: one of the sponsor's own colours if it stands well clear of the
 * paint in both hue and lightness, else plain white or black, whichever is further from the paint.
 */
export function inkOn(s: Sponsor, paint: Rgb): Rgb {
  for (const c of [s.ink, s.mark, s.field])
    if (distance(c, paint) > 170 && Math.abs(luma(c) - luma(paint)) > 70) return c;
  return luma(paint) < 128 ? LOGO_LIGHT : LOGO_DARK;
}

/** The top voxel of column (x, y) at or above level `minZ`, or -1. */
function topAt(v: Vox, x: number, y: number, minZ: number): number {
  for (let z = v.sz - 1; z >= minZ; z--) if (v.kindAt(x, y, z) !== VoxKind.Empty) return z;
  return -1;
}

/** Repaint a voxel, keeping how it takes light, unless it is empty or one of the colours to keep. */
function repaint(v: Vox, x: number, y: number, z: number, c: Rgb, keep: readonly Rgb[]): void {
  const kind = v.kindAt(x, y, z);
  if (kind === VoxKind.Empty || keep.includes(v.colourAt(x, y, z))) return;
  v.set(x, y, z, c, kind);
}

/** The colour most of the given voxels carry now (the paint a decal goes onto). */
function groundOf(v: Vox, cells: readonly (readonly [number, number, number])[]): Rgb {
  const votes = new Map<Rgb, number>();
  for (const [x, y, z] of cells) {
    if (z < 0 || v.kindAt(x, y, z) === VoxKind.Empty) continue;
    const c = v.colourAt(x, y, z);
    votes.set(c, (votes.get(c) ?? 0) + 1);
  }
  let best = CARBON;
  let most = 0;
  for (const [c, n] of votes)
    if (n > most) {
      most = n;
      best = c;
    }
  return best;
}

/**
 * Print a mark on the top surface so it reads from behind the car (the chase camera): its top row furthest
 * forward, at x `xTop`, its columns across the car from row `y0`. The square under it is first evened out to
 * the paint most of it carries, so a fin line or a seam never shows through the gaps of the mark.
 */
function markOnTop(
  v: Vox,
  s: Sponsor,
  st: Stencil,
  xTop: number,
  y0: number,
  minZ: number,
  keep: readonly Rgb[],
): void {
  const cells: [number, number, number, boolean][] = [];
  for (let r = 0; r < st.h; r++)
    for (let c = 0; c < st.w; c++) {
      const x = xTop - r;
      const y = y0 + c;
      cells.push([x, y, topAt(v, x, y, minZ), st.on[r * st.w + c] ?? false]);
    }
  const ground = groundOf(
    v,
    cells.map(([x, y, z]) => [x, y, z] as const),
  );
  const ink = inkOn(s, ground);
  for (const [x, y, z, on] of cells) if (z >= 0) repaint(v, x, y, z, on ? ink : ground, keep);
}

/**
 * Print a mark on the side plate in row `y`: columns along x from `x0` (towards the tail when `mirrored`, so it
 * reads the right way round from either side), rows down from `zTop`.
 */
function markOnPlate(
  v: Vox,
  s: Sponsor,
  st: Stencil,
  x0: number,
  y: number,
  zTop: number,
  mirrored: boolean,
): void {
  const cells: [number, number, number, boolean][] = [];
  for (let r = 0; r < st.h; r++)
    for (let c = 0; c < st.w; c++)
      cells.push([
        mirrored ? x0 + st.w - 1 - c : x0 + c,
        y,
        zTop - r,
        st.on[r * st.w + c] ?? false,
      ]);
  const ground = groundOf(
    v,
    cells.map(([x, yy, z]) => [x, yy, z] as const),
  );
  const ink = inkOn(s, ground);
  for (const [x, yy, z, on] of cells) repaint(v, x, yy, z, on ? ink : ground, []);
}

/** A wordmark bar on the top surface: x0..x1 along the car, rows y0..y1, the four corners left off. */
function barOnTop(
  v: Vox,
  s: Sponsor,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  minZ: number,
): void {
  const cells: [number, number, number][] = [];
  for (let x = x0; x < x1; x++)
    for (let y = y0; y < y1; y++) {
      const corner = (x === x0 || x === x1 - 1) && (y === y0 || y === y1 - 1);
      if (!corner) cells.push([x, y, topAt(v, x, y, minZ)]);
    }
  const ink = inkOn(s, groundOf(v, cells));
  for (const [x, y, z] of cells) if (z >= 0) repaint(v, x, y, z, ink, []);
}

/** Where the marks go, in the car's voxels (see body.ts and running.ts for the shapes they sit on). */
export const SPOTS = {
  /** sidepod tops where the pod is widest, rows k 5..11 out from the centre line, just behind the intake */
  sidepod: { xTop: 49, k: 5, size: MIN_MARK, minZ: 4 },
  /** the wordmark bar on the sloping rear of each sidepod, rows k 6..8 */
  sidepodBar: { x0: 29, x1: 41, k0: 6, k1: 9, minZ: 4 },
  /** engine cover in front of the airbox, the full width of the cover */
  cover: { xTop: 39, size: 8, minZ: 6 },
  /** rear wing main plane, the part the flap does not cover */
  wing: { x0: 4, x1: 10, half: 8, size: 6, minZ: 12 },
  /** rear wing endplates, the panel above the carbon foot */
  endplate: { x0: 2, zTop: 14, size: MIN_MARK, k: 8 },
  /** front wing endplates: the outer face above the foot */
  frontPlate: { x0: 80, x1: 89, z0: 2, z1: 5 },
  /** the halo's two arms from the headrest to the front pillar */
  halo: { x0: 50, x1: 60, minZ: 11 },
} as const;

/**
 * Paint a team's sponsors on a car (see the table at the top of the file). `keep` lists colours never painted
 * over (the camera pod that tells a team's two cars apart).
 */
export function paintSponsors(v: Vox, ids: TeamSponsors, keep: readonly Rgb[]): void {
  const [title, second, third] = ids.map((id) => sponsorById(id));
  if (title) {
    const p = SPOTS.sidepod;
    const st = markStencil(title, p.size);
    const b = SPOTS.sidepodBar;
    for (const side of [1, -1] as const) {
      const y0 = side > 0 ? MID + p.k : MID - p.k - p.size;
      markOnTop(v, title, st, p.xTop, y0, p.minZ, keep);
      const [r0, r1] = side > 0 ? [MID + b.k0, MID + b.k1] : [MID - b.k1, MID - b.k0];
      barOnTop(v, title, b.x0, b.x1, r0, r1, b.minZ);
    }
    // rear wing: a panel in the sponsor's field the width of the plane, the emblem in its own colours
    const w = SPOTS.wing;
    for (let x = w.x0; x < w.x1; x++)
      for (let y = MID - w.half; y < MID + w.half; y++) {
        const z = topAt(v, x, y, w.minZ);
        if (z >= 0) repaint(v, x, y, z, title.field, keep);
      }
    markOnTop(v, title, markStencil(title, w.size), w.x1 - 1, MID - w.size / 2, w.minZ, keep);
  }
  if (second) {
    const c = SPOTS.cover;
    markOnTop(v, second, markStencil(second, c.size), c.xTop, MID - c.size / 2, c.minZ, keep);
    const e = SPOTS.endplate;
    const st = markStencil(second, e.size);
    markOnPlate(v, second, st, e.x0, MID + e.k, e.zTop, false);
    markOnPlate(v, second, st, e.x0, MID - 1 - e.k, e.zTop, true);
  }
  if (third) {
    const h = SPOTS.halo;
    for (let x = h.x0; x < h.x1; x++)
      for (let y = 0; y < v.sy; y++)
        for (let z = h.minZ; z < v.sz; z++)
          if (v.kindAt(x, y, z) !== VoxKind.Empty && v.colourAt(x, y, z) === CARBON)
            v.set(x, y, z, third.field, v.kindAt(x, y, z));
    const f = SPOTS.frontPlate;
    for (const y of [0, v.sy - 1])
      for (let x = f.x0; x < f.x1; x++)
        for (let z = f.z0; z < f.z1; z++) {
          const stroke = z === f.z0 + 1 && x > f.x0 && x < f.x1 - 1;
          repaint(v, x, y, z, stroke ? inkOn(third, third.field) : third.field, []);
        }
  }
}
