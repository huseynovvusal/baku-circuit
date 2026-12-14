import type { Rgb } from '@/core/color';

/** A name printed on banners and boards. Every name in the game is invented: none is a real company. */
export interface Brand {
  readonly text: string;
  readonly ink: Rgb;
  readonly field: Rgb;
  readonly stripe: Rgb;
}

export const BANNER_COLOURS = ['yellow', 'green', 'navy', 'maroon', 'red', 'white'] as const;
export type BannerColour = (typeof BANNER_COLOURS)[number];

/** One invented sponsor per banner colour. Names are at most seven letters so they fit a 4 m piece. */
export const BRANDS: Readonly<Record<BannerColour, Brand>> = {
  yellow: { text: 'ZƏFƏR', ink: 0x1b1b20, field: 0xf2c230, stripe: 0xc9372c },
  green: { text: 'CEYRAN', ink: 0xf2f0e6, field: 0x1f8a4c, stripe: 0x14603a },
  navy: { text: 'QARTAL', ink: 0xf2f0e6, field: 0x1c2a52, stripe: 0x6fb2e8 },
  maroon: { text: 'GILAVAR', ink: 0xf2f0e6, field: 0x7a1f3d, stripe: 0x52142a },
  red: { text: 'ALOVNET', ink: 0xfff3d6, field: 0xd2332b, stripe: 0xf6c42d },
  white: { text: 'TURAC', ink: 0x1c2a52, field: 0xefece3, stripe: 0x1c2a52 },
};
