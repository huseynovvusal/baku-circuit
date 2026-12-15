import { shade, type Rgb } from '@/core/color';

/** Fixed colours shared by every car. */
export const TYRE = 0x2c2d34;
export const TYRE_WALL = 0x1d1e24;
/** the faint scrubbed lines across a turning tyre's tread */
export const TYRE_TREAD = 0x3a3b43;
export const RIM = 0x9a9ca8;
export const RIM_DARK = 0x4a4c56;
export const HUB = 0x2f3038;
export const CARBON = 0x2a2b33;
export const CARBON_LIGHT = 0x3a3c46;
export const FLOOR = 0x1c1c22;
export const DARK = 0x0e0e12;
export const VISOR = 0x1a2236;
export const VISOR_GLINT = 0x6f86b4;
export const MIRROR_GLASS = 0xb9c6d6;
export const TAIL_LIGHT = 0xff3a40;
export const STEEL = 0x8e909c;
/** sponsor marks printed straight on the paint, when none of the sponsor's own colours stands out on it */
export const LOGO_LIGHT = 0xf4f2ec;
export const LOGO_DARK = 0x15151b;

/** Tyre compounds, marked by the band on the sidewall: soft, medium, hard. */
export const COMPOUNDS: readonly Rgb[] = [0xe8343a, 0xf2c62e, 0xf0eee6];

/** The darker tone used where two panels of the same colour meet. */
export function seam(c: Rgb): Rgb {
  return shade(c, 0.72);
}
