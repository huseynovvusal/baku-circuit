import { sponsorById, type Sponsor } from '@/brands/brands';
import type { LogoImage } from '@/brands/logo';
import type { Rgb } from '@/core/color';
import { VoxKind, type Vox } from '@/voxel/Vox';

/** A name printed in the voxel pixel font, for surfaces too small or too coarse for a sponsor's logo. */
export interface Brand {
  readonly text: string;
  readonly ink: Rgb;
  readonly field: Rgb;
  readonly stripe: Rgb;
}

/** A sponsor by id; throws for an unknown id, which is a typo in a placement list. */
export function sponsor(id: string): Sponsor {
  const s = sponsorById(id);
  if (!s) throw new Error(`unknown sponsor ${id}`);
  return s;
}

/** A sponsor as a printed name in its own colours, its mark colour for the stripes. */
export function brandOf(s: Sponsor): Brand {
  return { text: s.name, ink: s.ink, field: s.field, stripe: s.mark };
}

export interface LogoPlacement {
  /** model x of the logo's first column; the logo runs towards +x (or -x when mirrored) */
  readonly x: number;
  /** model row of the printed face */
  readonly y: number;
  /** level of the logo's top row; rows run down */
  readonly zTop: number;
  /** runs towards -x: for a face that looks to -y, so the logo reads the right way round from there */
  readonly mirrored?: boolean;
  /** also print the row this far behind the face (+1 or -1): a single layer can drop out of the view */
  readonly inward?: number;
}

/** Print a logo on a vertical face, one voxel per logo pixel, field included (it is a printed sheet). */
export function printLogo(v: Vox, img: LogoImage, at: LogoPlacement): void {
  const dir = at.mirrored ? -1 : 1;
  for (let r = 0; r < img.height; r++)
    for (let c = 0; c < img.width; c++) {
      const colour = img.pixels[r * img.width + c];
      if (colour === undefined) continue;
      const x = at.x + dir * c;
      const z = at.zTop - r;
      v.set(x, at.y, z, colour, VoxKind.Flat);
      if (at.inward) v.set(x, at.y + at.inward, z, colour, VoxKind.Flat);
    }
}
