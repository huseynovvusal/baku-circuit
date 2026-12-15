import type { Rgb } from '@/core/color';
import { buildFormulaCar } from '@/models/formulaCar';
import { CAR_LENGTH_VOX, CAR_WIDTH_VOX, FRONT_TYRE_W } from '@/models/car/frame';
import type { Livery } from '@/models/car/liveries';
import { assembleCar, buildFormulaBody, compoundOf, type PieceAt } from '@/models/car/rig';
import { COMPOUNDS } from '@/models/car/palette';
import { buildFlap, buildRearAxle, buildWheel, WHEEL_BLUR } from '@/models/car/running';
import { COMPOUNDS as TYRE_COMPOUNDS, type Compound } from '@/sim/Tyres';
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

/** The models that carry the tyre compound's sidewall band. */
export interface BandLook {
  readonly whole: VoxelModel;
  readonly wheels: WheelSet;
  /**
   * The whole car with smeared wheels, flap shut and open: a fast car on a straight line looks the same as
   * the rig, at the cost of one model instead of five.
   */
  readonly fast: readonly [shut: VoxelModel, open: VoxelModel];
}

/**
 * Everything needed to draw one animated formula car: the whole car (for its shadow, and for anything that
 * does not animate), the body without wheels and flap, the wheels in every pattern, the flap shut and open.
 * The fields of BandLook carry the livery's own band; `withTyres` gives them for the set the car runs.
 */
export interface CarRig extends BandLook {
  readonly body: VoxelModel;
  readonly flap: readonly [shut: VoxelModel, open: VoxelModel];
  /** The models with the band of `compound` (soft red, medium yellow, hard white); made on first use. */
  withTyres(compound: Compound): BandLook;
  /**
   * Make one more model of the look `withTyres(compound)` gives (each takes some milliseconds), so it can be
   * made ahead of time, a little at a time. True when the look is complete and nothing was made.
   */
  prepare(compound: Compound): boolean;
}

/** Sidewall band colour of a compound (the models' palette, softest first like the tyre model's list). */
export function bandOf(compound: Compound): Rgb {
  return COMPOUNDS[TYRE_COMPOUNDS.indexOf(compound)] ?? 0xf2c62e;
}

const wheelSets = new Map<Rgb, WheelSet>();
/** wheel models of a compound whose set is not finished yet, in the order of WHEEL_MAKERS, pattern by pattern */
const wheelParts = new Map<Rgb, VoxelModel[]>();

/** The three wheel pieces: rear axle, front left, front right. */
const WHEEL_MAKERS: readonly ((band: Rgb, pattern: number) => Vox)[] = [
  (band, p) => buildRearAxle(band, p),
  (band, p) => buildWheel(FRONT_TYRE_W, -1, band, p),
  (band, p) => buildWheel(FRONT_TYRE_W, 1, band, p),
];
/** Models per wheel piece: WHEEL_PHASES steps of a turning wheel, then the smeared one. */
const PATTERNS = WHEEL_BLUR + 1;

/**
 * Make one more wheel model of `band` (the wheels are the same on every car with the same tyres: made once
 * per compound). True when the set is complete and nothing was made.
 */
function wheelStep(band: Rgb): boolean {
  if (wheelSets.has(band)) return true;
  let parts = wheelParts.get(band);
  if (!parts) {
    parts = [];
    wheelParts.set(band, parts);
  }
  const i = parts.length;
  const make = WHEEL_MAKERS[Math.floor(i / PATTERNS)];
  if (make) parts.push(VoxelModel.fromVox(make(band, i % PATTERNS)));
  if (parts.length === WHEEL_MAKERS.length * PATTERNS) {
    wheelSets.set(band, {
      rear: parts.slice(0, PATTERNS),
      frontLeft: parts.slice(PATTERNS, 2 * PATTERNS),
      frontRight: parts.slice(2 * PATTERNS),
    });
    wheelParts.delete(band);
  }
  return false;
}

function wheelsFor(band: Rgb): WheelSet {
  while (!wheelStep(band));
  const set = wheelSets.get(band);
  if (!set) throw new Error('wheel set missing');
  return set;
}

/** The whole-car models of a band look: still wheels, then smeared wheels with the flap shut and open. */
const LOOK_MAKERS: readonly ((l: Livery, band: Rgb) => Vox)[] = [
  (l, band) => assembleCar(l, null, false, band),
  (l, band) => assembleCar(l, WHEEL_BLUR, false, band),
  (l, band) => assembleCar(l, WHEEL_BLUR, true, band),
];

/** The rig built last for each livery, so the loader can prepare its tyre looks ahead of time. */
const rigs = new WeakMap<Livery, CarRig>();

/** The rig made last for this livery (buildCarRig), if any. */
export function rigOf(l: Livery): CarRig | undefined {
  return rigs.get(l);
}

export function buildCarRig(l: Livery): CarRig {
  const own = compoundOf(l);
  const base: BandLook = {
    whole: VoxelModel.fromVox(buildFormulaCar(l)),
    wheels: wheelsFor(own),
    fast: [
      VoxelModel.fromVox(assembleCar(l, WHEEL_BLUR, false)),
      VoxelModel.fromVox(assembleCar(l, WHEEL_BLUR, true)),
    ],
  };
  const looks = new Map<Rgb, BandLook>([[own, base]]);
  /** models of looks not finished yet, in the order of LOOK_MAKERS */
  const partial = new Map<Rgb, VoxelModel[]>();
  /** One more model of the look with `band`; true when the look is complete and nothing was made. */
  const step = (band: Rgb): boolean => {
    if (looks.has(band)) return true;
    if (!wheelStep(band)) return false;
    let parts = partial.get(band);
    if (!parts) {
      parts = [];
      partial.set(band, parts);
    }
    const make = LOOK_MAKERS[parts.length];
    if (make) parts.push(VoxelModel.fromVox(make(l, band)));
    const [whole, shut, open] = parts;
    if (whole && shut && open) {
      looks.set(band, { whole, wheels: wheelsFor(band), fast: [shut, open] });
      partial.delete(band);
    }
    return false;
  };
  const rig: CarRig = {
    ...base,
    body: VoxelModel.fromVox(buildFormulaBody(l)),
    flap: [VoxelModel.fromVox(buildFlap(l, false)), VoxelModel.fromVox(buildFlap(l, true))],
    withTyres(compound: Compound): BandLook {
      const band = bandOf(compound);
      while (!step(band));
      const look = looks.get(band);
      if (!look) throw new Error('tyre look missing');
      return look;
    },
    prepare(compound: Compound): boolean {
      return step(bandOf(compound));
    },
  };
  rigs.set(l, rig);
  return rig;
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
