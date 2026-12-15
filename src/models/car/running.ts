import type { Rgb } from '@/core/color';
import { Vox, VoxKind } from '@/voxel/Vox';
import {
  CAR_WIDTH_VOX,
  FRONT_AXLE,
  MID,
  FRONT_TYRE_W,
  mid,
  pair,
  pairLine,
  REAR_AXLE,
  REAR_TYRE_W,
  TYRE_R,
} from './frame';
import type { Livery } from './liveries';
import {
  CARBON,
  HUB,
  RIM,
  RIM_DARK,
  seam,
  STEEL,
  TAIL_LIGHT,
  TYRE,
  TYRE_TREAD,
  TYRE_WALL,
} from './palette';

/** Four tyres on their wheels, brake ducts and the wishbones that hold them. */
export function runningGear(v: Vox, compound: Rgb): void {
  for (const side of [-1, 1] as const) {
    wheel(v, REAR_AXLE, side, REAR_TYRE_W, compound, null);
    wheel(v, FRONT_AXLE, side, FRONT_TYRE_W, compound, null);
  }
  suspension(v);
}

/** Brake ducts and wishbones: the running gear without the wheels. */
export function suspension(v: Vox): void {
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

/** Rows of the rotation pattern per wheel: the pattern repeats every quarter turn. */
export const WHEEL_PHASES = 6;
/** The look of a wheel turning too fast to follow: the pattern smeared into rings. */
export const WHEEL_BLUR = WHEEL_PHASES;

/**
 * How the tyre is marked. `null`: the still car of the gallery (a plain tread, the maker's name top and
 * bottom). A number 0..WHEEL_PHASES-1: one step of a turning wheel (tread lines, four gaps in the band, both
 * moved on by a step). WHEEL_BLUR: smeared, a plain tread and an unbroken band.
 */
export type WheelPattern = number | null;

/**
 * One wheel on its own, for an animated car: a 12 x width x 12 model with the axle at x = TYRE_R and the
 * outer sidewall on row 0 (`side` -1) or on the last row (`side` 1).
 */
export function buildWheel(width: number, side: -1 | 1, compound: Rgb, pattern: WheelPattern): Vox {
  const v = new Vox(2 * TYRE_R, width, 2 * TYRE_R);
  v.stepShadow = false;
  wheelAt(v, TYRE_R, side < 0 ? 0 : width - 1, 0, width, compound, pattern);
  return v;
}

/** Both rear wheels on one model (they never steer): 12 x car width x 12, axle at x = TYRE_R. */
export function buildRearAxle(compound: Rgb, pattern: WheelPattern): Vox {
  const v = new Vox(2 * TYRE_R, CAR_WIDTH_VOX, 2 * TYRE_R);
  v.stepShadow = false;
  wheelAt(v, TYRE_R, 0, 0, REAR_TYRE_W, compound, pattern);
  wheelAt(
    v,
    TYRE_R,
    CAR_WIDTH_VOX - 1,
    CAR_WIDTH_VOX - REAR_TYRE_W,
    REAR_TYRE_W,
    compound,
    pattern,
  );
  return v;
}

/** A tyre on its wheel: round from the side, with the rim, hub and a compound band on the outer wall. */
function wheel(
  v: Vox,
  axle: number,
  side: -1 | 1,
  width: number,
  compound: Rgb,
  pattern: WheelPattern,
): void {
  const y0 = side < 0 ? 0 : CAR_WIDTH_VOX - width;
  const outer = side < 0 ? 0 : CAR_WIDTH_VOX - 1;
  wheelAt(v, axle, outer, y0, width, compound, pattern);
}

function wheelAt(
  v: Vox,
  axle: number,
  outer: number,
  y0: number,
  width: number,
  compound: Rgb,
  pattern: WheelPattern,
): void {
  for (let dz = 0; dz < 2 * TYRE_R; dz++)
    for (let dx = -TYRE_R; dx < TYRE_R; dx++) {
      const r = Math.hypot(dx + 0.5, dz + 0.5 - TYRE_R);
      if (r > TYRE_R) continue;
      const turn =
        pattern === null || pattern === WHEEL_BLUR ? null : quarterTurns(dx, dz, pattern);
      // the tread: slick, but a scrubbed tyre shows faint lines across it that give the turning away
      const tread = turn !== null && r > TYRE_R - 1.6 && frac(2 * turn) < 0.5 ? TYRE_TREAD : TYRE;
      v.box(axle + dx, y0, dz, axle + dx + 1, y0 + width, dz + 1, tread);
      const wall = sidewall(r, compound);
      // the band is broken where the tyre maker's name would be
      const marked =
        wall !== compound ||
        (turn === null ? pattern === WHEEL_BLUR || Math.abs(dx + 0.5) > 2.5 : frac(turn) > 0.24);
      v.set(axle + dx, outer, dz, marked ? wall : TYRE_WALL);
    }
}

/** Angle of a voxel round the axle in quarter turns, moved on by `step` of WHEEL_PHASES. */
function quarterTurns(dx: number, dz: number, step: number): number {
  const a = Math.atan2(dz + 0.5 - TYRE_R, dx + 0.5);
  return a / (Math.PI / 2) + step / WHEEL_PHASES;
}

function frac(t: number): number {
  return t - Math.floor(t);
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
  pair(v, 85, 0, 1, 90, 15, 2, CARBON, F); // main plane in bare carbon
  pair(v, 82, 3, 2, 85, 15, 3, l.body, F);
  pair(v, 80, 6, 3, 83, 15, 4, l.trim, F);
  pair(v, 78, 9, 4, 81, 15, 5, l.trim, F);
  // slot gaps: the front row of every upper element sits in the shadow of the one ahead
  pair(v, 84, 3, 2, 85, 15, 3, seam(l.body), F);
  pair(v, 82, 6, 3, 83, 15, 4, seam(l.trim), F);
  pair(v, 80, 9, 4, 81, 15, 5, seam(l.trim), F);
  // endplates in the accent colour, a carbon foot under them
  pair(v, 78, 15, 2, 90, 16, 5, l.accent, F);
  pair(v, 78, 15, 1, 90, 16, 2, CARBON, F);
  pair(v, 78, 15, 5, 84, 16, 6, l.accent, F);
}

/** Rear wing: main plane and flap between tall endplates, beam wing, swan-neck pylon, rain lights. */
export function rearWing(v: Vox, l: Livery, withFlap = true): void {
  const F = VoxKind.Flat;
  // endplates in the trim colour, rounded at the top rear corner
  pair(v, 0, 8, 6, 10, 9, 15, l.trim, F);
  pair(v, 1, 8, 15, 10, 9, 16, l.trim, F);
  pair(v, 1, 8, 6, 10, 9, 8, CARBON, F);
  pair(v, 4, 8, 15, 10, 9, 16, l.accent, F);
  pair(v, 0, 8, 12, 1, 9, 14, TAIL_LIGHT, VoxKind.Emissive);
  // main plane in front, the flap above and behind it
  mid(v, 3, 8, 12, 10, 13, l.body, F);
  if (withFlap) flap(v, l, 0, MID - FLAP.half, FLAP.z, false);
  // beam wing and pylon
  mid(v, 3, 7, 7, 9, 8, CARBON, F);
  mid(v, 5, 1, 7, 9, 12, CARBON);
}

/** Where the rear wing flap sits in the car: rows MID - half .. MID + half, from level z up. */
export const FLAP = { length: 6, half: 8, z: 13, height: 3 } as const;

/**
 * The rear wing flap on its own, for an animated car: FLAP.length x 2 * FLAP.half x FLAP.height, to be placed
 * at x 0, row MID - FLAP.half, level FLAP.z. `open`: the drag reduction system has laid it flat and opened
 * the slot under it.
 */
export function buildFlap(l: Livery, open: boolean): Vox {
  const v = new Vox(FLAP.length, 2 * FLAP.half, FLAP.height);
  v.stepShadow = false;
  flap(v, l, 0, 0, 0, open);
  return v;
}

function flap(v: Vox, l: Livery, x: number, y: number, z: number, open: boolean): void {
  const F = VoxKind.Flat;
  const w = 2 * FLAP.half;
  if (open) {
    // flat on top, the slot below it open
    v.box(x, y, z + 2, x + 5, y + w, z + 3, l.trim, F);
  } else {
    v.box(x, y, z, x + 4, y + w, z + 3, l.trim, F);
  }
  v.box(x, y, z + 2, x + 1, y + w, z + 3, l.accent, F); // trailing edge
}
