import { Vox } from '@/voxel/Vox';
import { cockpit, engineCover, floor, monocoque, sidepods } from './car/body';
import { paintSponsors } from './car/decals';
import { CAR_HEIGHT_VOX, CAR_LENGTH_VOX, CAR_WIDTH_VOX } from './car/frame';
import type { Livery } from './car/liveries';
import { COMPOUNDS } from './car/palette';
import { frontWing, rearWing, runningGear } from './car/running';

export { CAR_HEIGHT_VOX, CAR_LENGTH_VOX, CAR_WIDTH_VOX } from './car/frame';
export { LIVERIES, TEAMS, type Livery } from './car/liveries';

/**
 * Open-wheel single seater after a 2022+ ground-effect car. Model space: x from the rear wing (0) to the nose
 * tip (89), y across, z up, 16 voxels per metre. 3.6 m wheelbase (axles at x 12 and 70), wide front wing,
 * exposed wheels with wider rears, long narrow nose, undercut sidepods tucking into a coke-bottle rear,
 * airbox and fin, thin halo over a bright helmet, high rear wing with beam wing.
 * Paint comes in large blocks: body, trim, one accent, bare carbon.
 */
export function buildFormulaCar(l: Livery): Vox {
  const v = new Vox(CAR_LENGTH_VOX, CAR_WIDTH_VOX, CAR_HEIGHT_VOX);
  v.stepShadow = false;
  floor(v);
  sidepods(v, l);
  engineCover(v, l);
  monocoque(v, l);
  cockpit(v, l);
  runningGear(v, COMPOUNDS[l.number % COMPOUNDS.length] ?? 0xf2c62e);
  frontWing(v, l);
  rearWing(v, l);
  paintSponsors(v, l.sponsors, [l.camera]);
  return v;
}
