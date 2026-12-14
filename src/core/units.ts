/**
 * World units are metres. The screen shows 16 game pixels per metre, so a 5.6 m formula car is 90 pixels
 * long. Heights use the same scale: a stack slice of a full-detail model is 1/16 m.
 *
 * Scenery models and the ground are built on a coarser grid of 8 units per metre (0.125 m) and drawn two
 * pixels per unit. Cars are full detail. A model says which grid it is on; nothing else needs to know.
 */
export const PX_PER_M = 16;
export const M_PER_PX = 1 / PX_PER_M;

/** Voxels per metre of a coarse (scenery) model, and of the ground texture. */
export const VOX_PER_M = 8;
export const M_PER_VOX = 1 / VOX_PER_M;
/** Screen pixels per coarse voxel. */
export const COARSE_SCALE = PX_PER_M / VOX_PER_M;

/** metres -> coarse voxels, rounded */
export const vx = (metres: number): number => Math.round(metres * VOX_PER_M);
/** metres -> full-detail voxels (= game pixels), rounded */
export const fx = (metres: number): number => Math.round(metres * PX_PER_M);
