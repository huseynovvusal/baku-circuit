import type { Rgb } from '@/core/color';
import { boxRing, edgeLength, pointInRing, type Ring } from './geometry';
import type { PrismSpec } from './massing';
import type { FacadeSpec, RoofSpec, Skin } from './skins';

/**
 * Hökumət Evi (Government House), Baku, 1936-1952: a U-shaped block of pale Absheron sandstone round a court
 * of honour that opens to the square and the sea. Its outline comes from the map (way/152809510); the rest
 * is built here from what the photographs show:
 *   - the main block and the two wings: tall arched windows between pilasters over a rusticated arcade;
 *   - the centre of the back range: a portal block a storey above the roofs, opened by a giant colonnade
 *     of arches several storeys high, with a tower on it that steps back in three tiers to a lantern, a
 *     short spire and a flagpole;
 *   - the end of each wing towards the square: a portal pavilion with the same giant arches;
 *   - small stone pavilions with finials on the roof corners of the portals.
 * Heights: the cornice from the map (32 m); the portals a storey higher; the tower to about 58 m and the
 * flagpole to about 66 m (estimates from photographs, not surveyed).
 *
 * Everything is placed relative to the court face of the back range, the longest wall of the outline: the
 * local frame of a building runs along its longest wall, so these blocks are square to the axes.
 */

const STONE: Rgb = 0xdcc497;
const STONE_TRIM: Rgb = 0xf3e7c6;
const STONE_DARK: Rgb = 0x8a7350;
const ROOF_STONE: RoofSpec['field'] = [0xa9a08c, 0xb7ad97, 0xc3b9a2];
const GLASS: readonly Rgb[] = [0x3d4550, 0x48505b, 0x36404a, 0x55606c];
const DOOR: Rgb = 0x6b4a32;
const SPIRE: Rgb = 0xcbb27a;
const FLAGPOLE: Rgb = 0xd8dadc;

const BASE_FACADE: FacadeSpec = {
  wall: STONE,
  trim: STONE_TRIM,
  dark: STONE_DARK,
  glass: GLASS,
  accent: DOOR,
  storeyPx: 26,
  bayPx: 26,
  cornicePx: 10,
  minGroundPx: 46,
  windows: 'arch',
  ground: 'arcade',
  pilasters: true,
  courses: true,
  fill: 1,
};

const ROOF: RoofSpec = {
  field: ROOF_STONE,
  parapet: STONE_TRIM,
  parapetPx: 5,
  pattern: 'slab',
  details: 'none',
};

/** The main block and the wings. */
export const GOVERNMENT_HOUSE_SKIN: Skin = {
  facade: BASE_FACADE,
  roof: { ...ROOF, details: 'skylights' },
};

/** Giant arches over the whole height of the wall: the portals and the tiers of the tower. */
const portalSkin = (bayPx: number, storeyPx: number): Skin => ({
  facade: {
    ...BASE_FACADE,
    windows: 'loggia',
    ground: 'plain',
    bayPx,
    storeyPx,
    cornicePx: 12,
    minGroundPx: 0,
    pilasters: false,
  },
  roof: ROOF,
});

/** Plain dressed stone: finials, the cap of the tower. */
const plain = (wall: Rgb): Skin => ({
  facade: {
    ...BASE_FACADE,
    wall,
    windows: 'none',
    ground: 'plain',
    cornicePx: 0,
    minGroundPx: 0,
    pilasters: false,
    courses: false,
  },
  roof: { ...ROOF, field: [wall, wall, wall], parapetPx: 0 },
});

/** The court face: the longest wall, the way into the building from it, and how deep the range behind it is. */
interface CourtFace {
  /** middle of the wall */
  readonly mx: number;
  readonly my: number;
  /** unit vector along the wall, and the one into the building */
  readonly tx: number;
  readonly ty: number;
  readonly nx: number;
  readonly ny: number;
  /** depth of the range behind the wall, metres */
  readonly depth: number;
}

function courtFace(ring: Ring): CourtFace | null {
  const n = ring.length >> 1;
  let best = -1;
  let longest = 0;
  for (let i = 0; i < n; i++) {
    const len = edgeLength(ring, i);
    if (len > longest) {
      longest = len;
      best = i;
    }
  }
  if (best < 0 || longest < 20) return null;
  const j = (best + 1) % n;
  const ax = ring[2 * best] ?? 0;
  const ay = ring[2 * best + 1] ?? 0;
  const bx = ring[2 * j] ?? 0;
  const by = ring[2 * j + 1] ?? 0;
  const tx = (bx - ax) / longest;
  const ty = (by - ay) / longest;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  // the side of the wall the building is on
  let nx = -ty;
  let ny = tx;
  if (!pointInRing(ring, mx + nx, my + ny)) {
    nx = -nx;
    ny = -ny;
  }
  let depth = 0;
  while (depth < 60 && pointInRing(ring, mx + nx * (depth + 0.5), my + ny * (depth + 0.5)))
    depth += 0.5;
  if (depth < 6) return null;
  return { mx, my, tx, ty, nx, ny, depth };
}

/** An upright box given along the court face (u) and into the building (v), as a local ring. */
function block(f: CourtFace, u0: number, u1: number, v0: number, v1: number): Ring {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const u of [u0, u1])
    for (const v of [v0, v1]) {
      const x = f.mx + f.tx * u + f.nx * v;
      const y = f.my + f.ty * u + f.ny * v;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return boxRing(x0, y0, x1, y1);
}

/** The ends of the two wings: walls parallel to the court face, well out in front of it. */
function wingEnds(ring: Ring, f: CourtFace): [number, number, number][] {
  const n = ring.length >> 1;
  const out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = ring[2 * i] ?? 0;
    const ay = ring[2 * i + 1] ?? 0;
    const bx = ring[2 * j] ?? 0;
    const by = ring[2 * j + 1] ?? 0;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 12 || len > 32) continue;
    // parallel to the court face
    if (Math.abs(((bx - ax) * f.ty - (by - ay) * f.tx) / len) > 0.12) continue;
    const ua = (ax - f.mx) * f.tx + (ay - f.my) * f.ty;
    const ub = (bx - f.mx) * f.tx + (by - f.my) * f.ty;
    const v = ((ax + bx) / 2 - f.mx) * f.nx + ((ay + by) / 2 - f.my) * f.ny;
    // in front of the court face, where the wings reach towards the square
    if (v > -25) continue;
    out.push([Math.min(ua, ub), Math.max(ua, ub), v]);
  }
  return out;
}

/** A small stone pavilion with a finial, standing on a roof at height z. */
function finial(f: CourtFace, u: number, v: number, z: number): PrismSpec[] {
  return [
    { ring: block(f, u - 1.1, u + 1.1, v - 1.1, v + 1.1), z0: z, z1: z + 2.6, skin: plain(STONE) },
    {
      ring: block(f, u - 0.7, u + 0.7, v - 0.7, v + 0.7),
      z0: z + 2.6,
      z1: z + 3.4,
      skin: plain(STONE_TRIM),
    },
    {
      ring: block(f, u - 0.3, u + 0.3, v - 0.3, v + 0.3),
      z0: z + 3.4,
      z1: z + 5,
      skin: plain(SPIRE),
    },
  ];
}

/**
 * The blocks of Government House over the main block `ring` (local metres) of cornice height `h`, main
 * block first. Falls back to the main block alone for an outline it cannot read.
 */
export function governmentHouse(ring: Ring, h: number): PrismSpec[] {
  const body: PrismSpec = { ring, z0: 0, z1: h, skin: GOVERNMENT_HOUSE_SKIN };
  const f = courtFace(ring);
  if (!f) return [body];
  const D = f.depth;
  const portal = h + 4.5;
  const out: PrismSpec[] = [body];
  // the centre portal stands a little out into the court and reaches the back of the range
  out.push({ ring: block(f, -15, 15, -2.5, D), z0: 0, z1: portal, skin: portalSkin(40, 26) });
  // the tower: three tiers stepping back, a lantern, a cap, the spire and the flagpole
  const tiers: readonly (readonly [number, number, number, Skin])[] = [
    [10.5, 1, 9, portalSkin(28, 24)],
    [7, 2.5, 6.5, portalSkin(22, 24)],
    [4.2, 4, 4.5, portalSkin(16, 20)],
  ];
  let z = portal;
  for (const [half, inset, tall, skin] of tiers) {
    out.push({ ring: block(f, -half, half, inset, D - inset), z0: z, z1: z + tall, skin });
    z += tall;
  }
  const mid = D / 2;
  out.push({
    ring: block(f, -2.6, 2.6, mid - 2.6, mid + 2.6),
    z0: z,
    z1: z + 1.2,
    skin: plain(STONE_TRIM),
  });
  z += 1.2;
  out.push({ ring: block(f, -1, 1, mid - 1, mid + 1), z0: z, z1: z + 5, skin: plain(SPIRE) });
  z += 5;
  out.push({
    ring: block(f, -0.2, 0.2, mid - 0.2, mid + 0.2),
    z0: z,
    z1: z + 8,
    skin: plain(FLAGPOLE),
  });
  // finials on the corners of the centre portal
  for (const u of [-13.5, 13.5])
    for (const v of [-1, D - 1.5]) out.push(...finial(f, u, v, portal));
  // the portal pavilions at the ends of the wings, and their finials
  for (const [u0, u1, v] of wingEnds(ring, f)) {
    out.push({
      ring: block(f, u0 + 0.5, u1 - 0.5, v - 1, v + 11),
      z0: 0,
      z1: h + 2.5,
      skin: portalSkin(36, 26),
    });
    for (const u of [u0 + 2, u1 - 2]) out.push(...finial(f, u, v + 0.5, h + 2.5));
  }
  return out;
}
