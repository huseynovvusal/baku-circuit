/**
 * The camera looks down at an angle: ground distances away from the viewer are squashed by SQUASH, and every
 * voxel level (0.2 m) lifts a slice by one pixel. Shadows fall to the lower right, further for taller slices.
 */
export const SQUASH = 0.72;
export const SHADOW_DX = 0.55;
export const SHADOW_DY = 0.3;
export const OUTLINE_RGB = [22, 20, 34] as const;
export const OUTLINE_CSS = 'rgb(22,20,34)';
