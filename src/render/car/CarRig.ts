import type { Rgb } from '@/core/color';
import { buildFormulaCar } from '@/models/formulaCar';
import { CAR_LENGTH_VOX, CAR_WIDTH_VOX, FRONT_TYRE_W } from '@/models/car/frame';
import type { Livery } from '@/models/car/liveries';
import { assembleCar, buildFormulaBody, compoundOf, type PieceAt } from '@/models/car/rig';
import { buildFlap, buildRearAxle, buildWheel, WHEEL_BLUR } from '@/models/car/running';
import type { StackPart } from '@/render/LiveStack';
import type { Vox } from '@/voxel/Vox';
import { VoxelModel } from '@/voxel/VoxelModel';

/** One model per wheel pattern: WHEEL_PHASES steps of a turning wheel, then the smeared one. */
type Patterns = readonly VoxelModel[];

interface WheelSet {
  readonly rear: Patterns;
  readonly frontLeft: Patterns;
  readonly frontRight: Patterns;
}

/**
 * Everything needed to draw one animated formula car: the whole car (for its shadow, and for anything that
 * does not animate), the body without wheels and flap, the wheels in every pattern, the flap shut and open.
 */
export interface CarRig {
  readonly whole: VoxelModel;
  readonly body: VoxelModel;
  readonly wheels: WheelSet;
  readonly flap: readonly [shut: VoxelModel, open: VoxelModel];
  /**
   * The whole car with smeared wheels, flap shut and open: a fast car on a straight line looks the same as
   * the rig, at the cost of one model instead of five.
   */
  readonly fast: readonly [shut: VoxelModel, open: VoxelModel];
}

const wheelSets = new Map<Rgb, WheelSet>();

function patterns(make: (pattern: number) => Vox): Patterns {
  const out: VoxelModel[] = [];
  for (let p = 0; p <= WHEEL_BLUR; p++) out.push(VoxelModel.fromVox(make(p)));
  return out;
}

/** The wheels are the same on every car with the same tyres: made once per compound. */
function wheelsFor(compound: Rgb): WheelSet {
  let set = wheelSets.get(compound);
  if (!set) {
    set = {
      rear: patterns((p) => buildRearAxle(compound, p)),
      frontLeft: patterns((p) => buildWheel(FRONT_TYRE_W, -1, compound, p)),
      frontRight: patterns((p) => buildWheel(FRONT_TYRE_W, 1, compound, p)),
    };
    wheelSets.set(compound, set);
  }
  return set;
}

export function buildCarRig(l: Livery): CarRig {
  return {
    whole: VoxelModel.fromVox(buildFormulaCar(l)),
    body: VoxelModel.fromVox(buildFormulaBody(l)),
    wheels: wheelsFor(compoundOf(l)),
    flap: [VoxelModel.fromVox(buildFlap(l, false)), VoxelModel.fromVox(buildFlap(l, true))],
    fast: [
      VoxelModel.fromVox(assembleCar(l, WHEEL_BLUR, false)),
      VoxelModel.fromVox(assembleCar(l, WHEEL_BLUR, true)),
    ],
  };
}

/**
 * A part placed at `at` in the car, with the model it is drawn with now. The centre offset counts from the
 * centre of the car's slices; both are padded by a pixel on every side, so the padding cancels out.
 */
export function placePart(part: StackPart, at: PieceAt, model: VoxelModel, yaw: number): StackPart {
  part.model = model;
  part.du = at.x + (model.sw - 2) / 2 - CAR_LENGTH_VOX / 2;
  part.dv = at.y + (model.sh - 2) / 2 - CAR_WIDTH_VOX / 2;
  part.z0 = at.z;
  part.yaw = yaw;
  return part;
}
