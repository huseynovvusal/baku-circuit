import type { Rgb } from '@/core/color';
import { Vox, VoxKind } from '@/voxel/Vox';
import { cockpit, engineCover, floor, monocoque, sidepods } from './body';
import { paintSponsors } from './decals';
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
import {
  buildFlap,
  buildRearAxle,
  buildWheel,
  FLAP,
  frontWing,
  rearWing,
  suspension,
  type WheelPattern,
} from './running';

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
  paintSponsors(v, l.sponsors, [l.camera]);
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

/**
 * The whole car put together from its pieces, with the wheels marked `pattern` and the flap `open` or shut.
 * With pattern null and the flap shut it is buildFormulaCar. `band`: the compound colour on the sidewalls (the
 * livery's own when left out).
 */
export function assembleCar(
  l: Livery,
  pattern: WheelPattern,
  open: boolean,
  band: Rgb = compoundOf(l),
): Vox {
  const v = buildFormulaBody(l);
  const c = band;
  paste(v, buildRearAxle(c, pattern), REAR_AXLE_AT);
  paste(v, buildWheel(FRONT_TYRE_W, -1, c, pattern), FRONT_LEFT_AT);
  paste(v, buildWheel(FRONT_TYRE_W, 1, c, pattern), FRONT_RIGHT_AT);
  paste(v, buildFlap(l, open), FLAP_AT);
  return v;
}

function paste(into: Vox, piece: Vox, at: PieceAt): void {
  for (let z = 0; z < piece.sz; z++)
    for (let y = 0; y < piece.sy; y++)
      for (let x = 0; x < piece.sx; x++) {
        const kind = piece.kindAt(x, y, z);
        if (kind !== VoxKind.Empty)
          into.set(at.x + x, at.y + y, at.z + z, piece.colourAt(x, y, z), kind);
      }
}
