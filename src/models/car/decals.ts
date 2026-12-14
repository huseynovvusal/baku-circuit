import { sponsorById, type Sponsor } from '@/brands/brands';
import { EMBLEMS, PICTOGRAMS, rasterize } from '@/brands/emblems';
import { glyphOf, glyphWidth, lineWidth } from '@/brands/glyphs';
import type { TeamSponsors } from '@/brands/placement';
import type { Rgb } from '@/core/color';
import { VoxKind, type Vox } from '@/voxel/Vox';
import { MID } from './frame';

/*
 * Sponsor decals on a car, painted onto the bodywork after it is built: each decal is a small flat picture
 * (a name in the 3 x 5 logo font on the sponsor's own colour, or a badge: its emblem, pictogram or initial)
 * laid onto the top surface or onto a side plate, one voxel per pixel. Real cars carry them the same way: the
 * title sponsor big on the engine cover and the rear wing, the second on the sidepods, the third on the nose
 * and the endplates. At 16 voxels per metre a name is 31 cm tall, as on a real sidepod.
 */

/** A flat picture, row-major, top row first. */
interface Picture {
  readonly w: number;
  readonly h: number;
  readonly px: readonly Rgb[];
}

/** The sponsor's name in the small logo font, ink on field, no margin; accents left out (no room). */
function namePicture(s: Sponsor): Picture {
  const w = lineWidth(s.name, 'small');
  const h = 5;
  const px = new Array<Rgb>(w * h).fill(s.field);
  let x = 0;
  for (const ch of s.name) {
    const glyph = glyphOf(ch, 'small');
    glyph?.body.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) if (row[c] === '#') px[r * w + x + c] = s.ink;
    });
    x += glyphWidth(ch, 'small') + 1;
  }
  return { w, h, px };
}

/** An n x n badge: the sponsor's emblem, else its pictogram on the mark colour, else its initial. */
function badgePicture(s: Sponsor, n: number): Picture {
  const emblem = EMBLEMS[s.id];
  const pictogram = PICTOGRAMS[s.id];
  const spec = emblem ?? pictogram;
  if (spec) {
    const ground = emblem ? s.field : s.mark;
    const px = rasterize(spec, n, n).map((p) =>
      p === 'mark' ? s.mark : p === 'ink' ? s.ink : p === 'field' ? s.field : ground,
    );
    return { w: n, h: n, px };
  }
  const px = new Array<Rgb>(n * n).fill(s.field);
  const ch = [...s.name][0] ?? '';
  const glyph = glyphOf(ch, 'small');
  const gw = glyphWidth(ch, 'small');
  const ox = Math.floor((n - gw) / 2);
  const oy = Math.floor((n - 5) / 2);
  glyph?.body.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) if (row[c] === '#') px[(oy + r) * n + ox + c] = s.ink;
  });
  return { w: n, h: n, px };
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

/**
 * Lay a picture onto the top surface: its columns along x from `x0` (reading towards the nose), its rows
 * across the car from row `y0` towards +y. Only bodywork at or above `minZ` takes paint, so a decal never
 * spills onto the floor.
 */
function onTopAlong(
  v: Vox,
  p: Picture,
  x0: number,
  y0: number,
  minZ: number,
  keep: readonly Rgb[],
): void {
  for (let r = 0; r < p.h; r++)
    for (let c = 0; c < p.w; c++) {
      const colour = p.px[r * p.w + c];
      const x = x0 + c;
      const y = y0 + r;
      const z = topAt(v, x, y, minZ);
      if (colour !== undefined && z >= 0) repaint(v, x, y, z, colour, keep);
    }
}

/**
 * Lay a badge onto the top surface so it reads from behind the car: its top row furthest forward, at x
 * `xTop`, its columns across the car from row `y0`.
 */
function onTopFacingBack(
  v: Vox,
  p: Picture,
  xTop: number,
  y0: number,
  minZ: number,
  keep: readonly Rgb[],
): void {
  for (let r = 0; r < p.h; r++)
    for (let c = 0; c < p.w; c++) {
      const colour = p.px[r * p.w + c];
      const x = xTop - r;
      const y = y0 + c;
      const z = topAt(v, x, y, minZ);
      if (colour !== undefined && z >= 0) repaint(v, x, y, z, colour, keep);
    }
}

/** Paint a badge onto the plate in row `y`: columns along x from `x0` (or back from it), rows down from `zTop`. */
function onPlate(v: Vox, p: Picture, x0: number, y: number, zTop: number, mirrored: boolean): void {
  for (let r = 0; r < p.h; r++)
    for (let c = 0; c < p.w; c++) {
      const colour = p.px[r * p.w + c];
      if (colour !== undefined)
        repaint(v, mirrored ? x0 + p.w - 1 - c : x0 + c, y, zTop - r, colour, []);
    }
}

/** Where the decals go, in the car's voxels (see body.ts for the shapes they sit on). */
const SPOTS = {
  /** engine cover spine, from the end of the narrow tail to the airbox intake; five rows wide */
  cover: { x0: 20, x1: 49, y0: MID - 3, minZ: 6 },
  /** sidepod tops, outside the engine cover, five rows: rows k 5..9 out from the centre line */
  sidepod: { x0: 30, x1: 53, k: 5, minZ: 4 },
  /** rear wing main plane: the part the flap does not cover */
  wing: { xTop: 9, size: 6, minZ: 12 },
  /** nose, just ahead of the front bulkhead */
  nose: { xTop: 72, size: 6, minZ: 5 },
  /** rear wing endplates, the panel above the carbon foot */
  endplate: { x0: 2, zTop: 14, size: 7, k: 8 },
} as const;

/** Centre a name in a run of `room` voxels starting at `x0`, or null if it does not fit. */
function fit(p: Picture, x0: number, x1: number): number | null {
  const room = x1 - x0;
  return p.w <= room ? x0 + Math.floor((room - p.w) / 2) : null;
}

/**
 * Paint a team's sponsors on a car: title on the engine cover and the rear wing main plane, second on both
 * sidepods, third on the nose and both endplates. A name too long for its spot becomes the sponsor's badge.
 * `keep` lists colours never painted over (the camera pod that tells a team's two cars apart).
 */
export function paintSponsors(v: Vox, ids: TeamSponsors, keep: readonly Rgb[]): void {
  const [title, second, third] = ids.map((id) => sponsorById(id));
  if (title) {
    const { x0, x1, y0, minZ } = SPOTS.cover;
    const name = namePicture(title);
    const at = fit(name, x0, x1);
    if (at !== null) onTopAlong(v, name, at, y0, minZ, keep);
    else onTopFacingBack(v, badgePicture(title, 5), x0 + 14, y0, minZ, keep);
    const w = SPOTS.wing;
    onTopFacingBack(v, badgePicture(title, w.size), w.xTop, MID - w.size / 2, w.minZ, keep);
  }
  if (second) {
    const { x0, x1, k, minZ } = SPOTS.sidepod;
    const name = namePicture(second);
    const at = fit(name, x0, x1);
    for (const y0 of [MID + k, MID - k - 5]) {
      if (at !== null) onTopAlong(v, name, at, y0, minZ, keep);
      else onTopFacingBack(v, badgePicture(second, 5), x0 + 14, y0, minZ, keep);
    }
  }
  if (third) {
    const n = SPOTS.nose;
    onTopFacingBack(v, badgePicture(third, n.size), n.xTop, MID - n.size / 2, n.minZ, keep);
    const e = SPOTS.endplate;
    const badge = badgePicture(third, e.size);
    onPlate(v, badge, e.x0, MID + e.k, e.zTop, false);
    onPlate(v, badge, e.x0, MID - 1 - e.k, e.zTop, true);
  }
}
