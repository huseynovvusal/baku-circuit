import type { Rgb } from '@/core/color';
import { Vox } from '@/voxel/Vox';
import { cockpit, engineCover, floor, monocoque, sidepods } from './body';
import {
  CAR_HEIGHT_VOX,
  CAR_LENGTH_VOX,
  CAR_WIDTH_VOX,
  FRONT_AXLE,
  FRONT_TYRE_W,
  MID,
  REAR_AXLE,
  TYRE_R,
} from './frame';
import type { Livery } from './liveries';
import { COMPOUNDS } from './palette';
import { FLAP, frontWing, rearWing, suspension } from './running';

/*
 * The formula car cut into the pieces an animated car needs: the body (everything that rides on the springs),
 * the wheels (they steer and turn) and the rear wing flap (it opens on the straights). Put back together they
 * are buildFormulaCar. Positions are in the car's voxels: x from the tail, y across, z up.
 */

/** The car without its four wheels and without the rear wing flap. */
export function buildFormulaBody(l: Livery): Vox {
  const v = new Vox(CAR_LENGTH_VOX, CAR_WIDTH_VOX, CAR_HEIGHT_VOX);
  v.stepShadow = false;
  floor(v);
  sidepods(v, l);
  engineCover(v, l);
  monocoque(v, l);
  cockpit(v, l);
  suspension(v);
  frontWing(v, l);
  rearWing(v, l, false);
  return v;
}

/** The tyre compound a car runs, marked on its sidewalls. */
export function compoundOf(l: Livery): Rgb {
  return COMPOUNDS[l.number % COMPOUNDS.length] ?? 0xf2c62e;
}

/** Where a separate piece sits in the car: its corner voxel, the lowest level it fills. */
export interface PieceAt {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The rear axle model (both rear wheels): see buildRearAxle. */
export const REAR_AXLE_AT: PieceAt = { x: REAR_AXLE - TYRE_R, y: 0, z: 0 };
/** The front wheels: the one on row 0 and the one on the last row. */
export const FRONT_LEFT_AT: PieceAt = { x: FRONT_AXLE - TYRE_R, y: 0, z: 0 };
export const FRONT_RIGHT_AT: PieceAt = {
  x: FRONT_AXLE - TYRE_R,
  y: CAR_WIDTH_VOX - FRONT_TYRE_W,
  z: 0,
};
export const FLAP_AT: PieceAt = { x: 0, y: MID - FLAP.half, z: FLAP.z };
