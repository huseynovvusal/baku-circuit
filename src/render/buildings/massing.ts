import { chance, type BuildingPlan } from './BuildingPlan';
import {
  boxRing,
  circleRing,
  cornerPoints,
  isConvex,
  pointInRing,
  ringBox,
  ringCentroid,
  scaleRing,
  type Ring,
} from './geometry';
import {
  DOME_GREY,
  DOME_STONE,
  DOME_TURQUOISE,
  PLANT_GREY,
  plainSkin,
  skinFor,
  type Skin,
} from './skins';

/** One extruded block: an outline (in the building's local frame) between two heights, metres. */
export interface PrismSpec {
  readonly ring: Ring;
  readonly z0: number;
  readonly z1: number;
  readonly skin: Skin;
}

/**
 * The blocks a building is made of, lowest first. Most buildings are a single block; landmarks and domes
 * are stacks of them, like the slices of the voxel models.
 */
export function massBuilding(plan: BuildingPlan, ring: Ring): PrismSpec[] {
  const skin = skinFor(plan);
  const h = plan.height;
  const body: PrismSpec = { ring, z0: 0, z1: h, skin };
  switch (plan.landmark) {
    case 'flameTower':
      return flame(ring, h, skin);
    case 'governmentHouse':
      return [body, ...turrets(ring, h, skin.facade.wall, 30)];
    case 'philharmonic': {
      const out = [body, ...centreDome(ring, h, 0.2, DOME_GREY, skin.facade.wall)];
      const corners = cornerPoints(ring, 5, 100);
      for (let i = 0; i + 1 < corners.length && i < 8; i += 2)
        out.push(
          ...dome(corners[i] ?? 0, corners[i + 1] ?? 0, 2.6, h, DOME_GREY, skin.facade.wall),
        );
      return out;
    }
    default:
  }
  if (plan.style === 'mosque') {
    const tone = chance(plan.seed, 31) < 0.5 ? DOME_TURQUOISE : DOME_STONE;
    const out = [body, ...centreDome(ring, h, 0.3, tone, skin.facade.wall)];
    const box = ringBox(ring);
    if ((box.x1 - box.x0) * (box.y1 - box.y0) > 300)
      out.push(...minaret(ring, h, skin.facade.wall));
    return out;
  }
  if (plan.style === 'glass' && h >= 45 && isConvex(ring) && chance(plan.seed, 32) < 0.7) {
    // plant floor set back from the edge
    const [cx, cy] = ringCentroid(ring);
    return [
      body,
      { ring: scaleRing(ring, cx, cy, 0.7), z0: h, z1: h + 4.5, skin: plainSkin(PLANT_GREY) },
    ];
  }
  return [body];
}

/** A drum and a stepped dome of the given radius standing at height `base`. */
function dome(
  cx: number,
  cy: number,
  radius: number,
  base: number,
  tone: number,
  drumTone: number,
): PrismSpec[] {
  const out: PrismSpec[] = [];
  const drum = Math.max(0.8, radius * 0.3);
  out.push({
    ring: circleRing(cx, cy, radius, 12),
    z0: base,
    z1: base + drum,
    skin: plainSkin(drumTone),
  });
  const steps = radius > 4 ? 6 : 4;
  for (let k = 0; k < steps; k++) {
    const a0 = (k / steps) * (Math.PI / 2);
    const a1 = ((k + 1) / steps) * (Math.PI / 2);
    out.push({
      ring: circleRing(cx, cy, radius * 0.96 * Math.cos(a0), 12),
      z0: base + drum + radius * 0.9 * Math.sin(a0),
      z1: base + drum + radius * 0.9 * Math.sin(a1),
      skin: plainSkin(tone),
    });
  }
  return out;
}

/** A dome over the middle of a hall, sized from the footprint. Nothing when the middle is not roofed. */
function centreDome(
  ring: Ring,
  base: number,
  share: number,
  tone: number,
  drumTone: number,
): PrismSpec[] {
  const [cx, cy] = ringCentroid(ring);
  if (!pointInRing(ring, cx, cy)) return [];
  const box = ringBox(ring);
  const radius = Math.min(9, Math.max(1.5, Math.min(box.x1 - box.x0, box.y1 - box.y0) * share));
  return dome(cx, cy, radius, base, tone, drumTone);
}

/** A slim round tower with a gallery and a pointed cap, at the first outward corner. */
function minaret(ring: Ring, base: number, tone: number): PrismSpec[] {
  const corners = cornerPoints(ring, 2.4, 110);
  const cx = corners[0];
  const cy = corners[1];
  if (cx === undefined || cy === undefined) return [];
  const top = base + 9;
  const skin = plainSkin(tone);
  return [
    { ring: circleRing(cx, cy, 1.3, 8), z0: base, z1: top, skin },
    { ring: circleRing(cx, cy, 1.9, 8), z0: top, z1: top + 0.8, skin },
    { ring: circleRing(cx, cy, 1.1, 8), z0: top + 0.8, z1: top + 3, skin },
    {
      ring: circleRing(cx, cy, 0.7, 8),
      z0: top + 3,
      z1: top + 4.2,
      skin: plainSkin(DOME_TURQUOISE),
    },
    {
      ring: circleRing(cx, cy, 0.3, 6),
      z0: top + 4.2,
      z1: top + 5.4,
      skin: plainSkin(DOME_TURQUOISE),
    },
  ];
}

/** Small roof pavilions with a pinnacle on the outward corners (the skyline of Government House). */
function turrets(ring: Ring, base: number, tone: number, max: number): PrismSpec[] {
  const corners = cornerPoints(ring, 2.6, 110);
  const out: PrismSpec[] = [];
  const skin = plainSkin(tone);
  for (let i = 0; i + 1 < corners.length && i < max * 2; i += 2) {
    const x = corners[i] ?? 0;
    const y = corners[i + 1] ?? 0;
    out.push({ ring: boxRing(x - 1.6, y - 1.6, x + 1.6, y + 1.6), z0: base, z1: base + 3.2, skin });
    out.push({
      ring: boxRing(x - 0.9, y - 0.9, x + 0.9, y + 0.9),
      z0: base + 3.2,
      z1: base + 5.4,
      skin,
    });
    out.push({
      ring: boxRing(x - 0.3, y - 0.3, x + 0.3, y + 0.3),
      z0: base + 5.4,
      z1: base + 7.4,
      skin,
    });
  }
  return out;
}

/** Height shares and widths of the tiers of a Flame Tower: a tall body that curls in to a tip. */
const FLAME_PROFILE: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.34, 0.96],
  [0.52, 0.88],
  [0.66, 0.77],
  [0.77, 0.63],
  [0.86, 0.47],
  [0.93, 0.3],
  [0.98, 0.14],
  [1, 0],
];

function flame(ring: Ring, h: number, skin: Skin): PrismSpec[] {
  const [cx, cy] = ringCentroid(ring);
  // lean towards the corner farthest from the middle, as the real towers curl to one side
  let tipX = cx;
  let tipY = cy;
  let far = -1;
  for (let i = 0; i < ring.length; i += 2) {
    const d = Math.hypot((ring[i] ?? 0) - cx, (ring[i + 1] ?? 0) - cy);
    if (d > far) {
      far = d;
      tipX = cx + ((ring[i] ?? 0) - cx) * 0.6;
      tipY = cy + ((ring[i + 1] ?? 0) - cy) * 0.6;
    }
  }
  const out: PrismSpec[] = [];
  // the tiers above the first have no street level
  const upper: Skin = { ...skin, facade: { ...skin.facade, minGroundPx: 0, ground: 'plain' } };
  for (let k = 0; k + 1 < FLAME_PROFILE.length; k++) {
    const [f0, width] = FLAME_PROFILE[k] ?? [0, 1];
    const [f1] = FLAME_PROFILE[k + 1] ?? [1, 0];
    out.push({
      ring: scaleRing(ring, tipX, tipY, width),
      z0: h * f0,
      z1: h * f1,
      skin: k === 0 ? skin : upper,
    });
  }
  return out;
}
