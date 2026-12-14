import type { Rgb } from '@/core/color';

/** The few colours the effects use. Particles pick from these, they never blend their own. */

/** Tyre smoke: white with a cool grey shade. */
export const SMOKE: readonly Rgb[] = [0xf4f4ee, 0xdcdcd8, 0xbfc0c4];
/** Smoke from a hard hit: dust and burnt carbon mixed in. */
export const CRASH_SMOKE: readonly Rgb[] = [0xc9c6bd, 0x9d9a94, 0x6e6c6c];
/** A spark cools from white through yellow and orange to dull red over its life. */
export const SPARK_HEAT: readonly Rgb[] = [0xfff8d6, 0xffdc4a, 0xff9a1f, 0xd9481c];
/** Bare carbon fibre, for the chips that are not painted. */
export const CARBON: readonly Rgb[] = [0x26262e, 0x34343e, 0x17171c];
/** Bits of rubber thrown off a tyre. Lighter than real rubber, or they would not show on the asphalt. */
export const CRUMBS: readonly Rgb[] = [0x6e6e78, 0x8a8a94, 0x55555e];
/** The pale dust and grit that collects off the racing line, along the barriers. */
export const GRIT: readonly Rgb[] = [0xa39c8c, 0x8c8679, 0xc2b9a4];

/** Tyre marks, light to heavy. Stamps overlap, so each alpha is low. */
export const RUBBER_MARK: readonly string[] = [
  'rgba(14,14,18,0.1)',
  'rgba(14,14,18,0.17)',
  'rgba(14,14,18,0.26)',
];
/** Where bodywork ground along a barrier or the road. */
export const SCRAPE_MARK = 'rgba(16,15,20,0.3)';
export const SCORCH_MARK = 'rgba(10,10,12,0.22)';
/** Exhaust flame: a yellow-orange tongue, and the hotter blue one of a rich pop. Hottest first. */
export const FLAME: readonly string[] = ['#fff1b8', '#ffb233', '#ff6a1c', '#c23a18'];
export const FLAME_BLUE: readonly string[] = ['#eef6ff', '#8cc2ff', '#4f78ff', '#2c3fb8'];
/** Shimmering hot air: a pale warm fleck at low opacity. */
export const HAZE = '#fff6e6';
/** Carbon brake dust: dark warm greys. */
export const BRAKE_DUST: readonly Rgb[] = [0x57524c, 0x6b655e, 0x46423d];
