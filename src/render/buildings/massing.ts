import { chance, type BuildingPlan } from './BuildingPlan';
import { governmentHouse } from './governmentHouse';
import {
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
      return governmentHouse(ring, h);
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

/** Tiers of a Flame Tower: many short ones so the curl reads as a curve, not as a stack of boxes. */
const FLAME_TIERS = 12;

/** Width share of a Flame Tower at height share `f`: a tall body that curls in to a tip. */
export function flameWidth(f: number): number {
  const t = Math.min(1, Math.max(0, f));
  return Math.pow(1 - Math.pow(t, 2.2), 0.6);
}

/** Height share of the bottom of tier `k`: tiers get shorter towards the tip, where the curve is steepest. */
function flameTierBase(k: number): number {
  return 1 - Math.pow(1 - k / FLAME_TIERS, 1.25);
}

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
  for (let k = 0; k < FLAME_TIERS; k++) {
    const f0 = flameTierBase(k);
    const f1 = flameTierBase(k + 1);
    out.push({
      ring: scaleRing(ring, tipX, tipY, flameWidth(f0)),
      z0: h * f0,
      z1: h * f1,
      skin: k === 0 ? skin : upper,
    });
  }
  return out;
}
