import type { Rgb } from '@/core/color';
import { Vox, VoxKind } from '@/voxel/Vox';
import {
  CAR_WIDTH_VOX,
  FRONT_AXLE,
  FRONT_TYRE_W,
  mid,
  pair,
  pairLine,
  REAR_AXLE,
  REAR_TYRE_W,
  TYRE_R,
} from './frame';
import type { Livery } from './liveries';
import { CARBON, HUB, RIM, RIM_DARK, seam, STEEL, TAIL_LIGHT, TYRE, TYRE_WALL } from './palette';

/** Four tyres on their wheels, brake ducts and the wishbones that hold them. */
export function runningGear(v: Vox, compound: Rgb): void {
  for (const side of [-1, 1] as const) {
    wheel(v, REAR_AXLE, side, REAR_TYRE_W, compound);
    wheel(v, FRONT_AXLE, side, FRONT_TYRE_W, compound);
  }
  // brake ducts between wheel and body
  pair(v, FRONT_AXLE - 2, 10, 3, FRONT_AXLE + 2, 11, 9, CARBON);
  pair(v, REAR_AXLE - 2, 8, 3, REAR_AXLE + 3, 9, 9, CARBON);
  // front: two wishbones, push rod and track rod from the nose to the upright
  pairLine(v, 64, 3, 4, FRONT_AXLE, 10, 5, CARBON);
  pairLine(v, 75, 2, 4, FRONT_AXLE, 10, 5, CARBON);
  pairLine(v, 63, 4, 7, FRONT_AXLE, 10, 7, CARBON);
  pairLine(v, 74, 3, 7, FRONT_AXLE, 10, 7, CARBON);
  pairLine(v, FRONT_AXLE + 2, 2, 5, FRONT_AXLE + 2, 10, 6, STEEL);
  // rear: wishbones from the gearbox
  pairLine(v, 8, 2, 5, REAR_AXLE, 8, 5, CARBON);
  pairLine(v, 17, 3, 5, REAR_AXLE, 8, 5, CARBON);
  pairLine(v, 9, 2, 8, REAR_AXLE, 8, 8, CARBON);
  pairLine(v, 16, 3, 8, REAR_AXLE, 8, 8, CARBON);
}

/** A tyre on its wheel: round from the side, with the rim, hub and a compound band on the outer wall. */
function wheel(v: Vox, axle: number, side: -1 | 1, width: number, compound: Rgb): void {
  const y0 = side < 0 ? 0 : CAR_WIDTH_VOX - width;
  const outer = side < 0 ? 0 : CAR_WIDTH_VOX - 1;
  for (let dz = 0; dz < 2 * TYRE_R; dz++)
    for (let dx = -TYRE_R; dx < TYRE_R; dx++) {
      const r = Math.hypot(dx + 0.5, dz + 0.5 - TYRE_R);
      if (r > TYRE_R) continue;
      v.box(axle + dx, y0, dz, axle + dx + 1, y0 + width, dz + 1, TYRE);
      const wall = sidewall(r, compound);
      // the band is broken where the tyre maker's name would be
      const marked = wall !== compound || Math.abs(dx + 0.5) > 2.5;
      v.set(axle + dx, outer, dz, marked ? wall : TYRE_WALL);
    }
}

/** Colour of the outer sidewall at distance r from the axle: hub, rim, tyre wall with the compound band. */
function sidewall(r: number, compound: Rgb): Rgb {
  if (r < 1.2) return HUB;
  if (r < 2.3) return RIM_DARK;
  if (r < 3.6) return RIM;
  return r > 4.3 && r < 5.2 ? compound : TYRE_WALL;
}

/**
 * Front wing: four elements that step up towards the rear and outwards, endplates, the nose resting on the
 * main plane. Thin parts use VoxKind.Flat so they keep their colour from every side.
 */
export function frontWing(v: Vox, l: Livery): void {
  const F = VoxKind.Flat;
  pair(v, 85, 0, 1, 90, 15, 2, l.body, F);
  pair(v, 82, 3, 2, 85, 15, 3, l.body, F);
  pair(v, 80, 6, 3, 83, 15, 4, l.trim, F);
  pair(v, 78, 9, 4, 81, 15, 5, l.trim, F);
  // slot gaps: the front row of every upper element sits in the shadow of the one ahead
  pair(v, 84, 3, 2, 85, 15, 3, seam(l.body), F);
  pair(v, 82, 6, 3, 83, 15, 4, seam(l.trim), F);
  pair(v, 80, 9, 4, 81, 15, 5, seam(l.trim), F);
  // endplates
  pair(v, 78, 15, 1, 90, 16, 5, CARBON, F);
  pair(v, 78, 15, 5, 84, 16, 6, l.accent, F);
}

/** Rear wing: main plane and flap between tall endplates, beam wing, swan-neck pylon, rain lights. */
export function rearWing(v: Vox, l: Livery): void {
  const F = VoxKind.Flat;
  // endplates, rounded at the top rear corner
  pair(v, 0, 8, 6, 10, 9, 15, l.body, F);
  pair(v, 1, 8, 15, 10, 9, 16, l.body, F);
  pair(v, 1, 8, 6, 10, 9, 8, CARBON, F);
  pair(v, 4, 8, 15, 10, 9, 16, l.accent, F);
  pair(v, 0, 8, 12, 1, 9, 14, TAIL_LIGHT, VoxKind.Emissive);
  // main plane in front, the flap above and behind it
  mid(v, 3, 8, 12, 10, 13, l.body, F);
  mid(v, 0, 8, 13, 4, 15, l.trim, F);
  mid(v, 0, 8, 15, 4, 16, l.trim, F);
  mid(v, 0, 8, 15, 1, 16, l.accent, F); // trailing edge
  // beam wing and pylon
  mid(v, 3, 7, 7, 9, 8, CARBON, F);
  mid(v, 5, 1, 7, 9, 12, CARBON);
}
