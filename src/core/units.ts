/**
 * World units are metres. One voxel and one game pixel are 0.2 m, so a 5.6 m formula car is 28 pixels long
 * and a 12 m wide street is 60 pixels. Heights use the same scale: one stack slice per 0.2 m.
 */
export const PX_PER_M = 5;
export const M_PER_PX = 1 / PX_PER_M;
/** metres -> voxels/pixels, rounded */
export const vx = (metres: number): number => Math.round(metres * PX_PER_M);
