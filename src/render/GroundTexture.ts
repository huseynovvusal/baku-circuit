import { mix, shade, type Rgb } from '@/core/color';
import { hash3, vnoise } from '@/core/rng';
import { Ground } from '@/world/GroundPlan';

/** 4 x 4 ordered dither thresholds, 0..15. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/** Ordered dither: true for a share `amount` (0..1) of pixels, in a fixed pattern. */
function dither(wx: number, wy: number, amount: number): boolean {
  return (BAYER[(wx & 3) + (wy & 3) * 4] ?? 0) < amount * 16;
}

/** Pick a step of a colour ramp from a smooth value, with dithered edges between the steps. */
function ramp(pal: readonly Rgb[], value: number, wx: number, wy: number): Rgb {
  const v = Math.min(pal.length - 1.001, Math.max(0, value * pal.length));
  const i = Math.floor(v);
  return pal[dither(wx, wy, v - i) ? i + 1 : i] ?? pal[i] ?? 0;
}

// sunlit race asphalt is a mid grey, not black: cars and their shadows have to stand out on it
const ASPHALT: readonly Rgb[] = [0x4a4b53, 0x54555e, 0x5b5c66, 0x666772];
const RUBBER: readonly Rgb[] = [0x3d3e45, 0x46474f, 0x4c4d56, 0x565761];
const STREET: readonly Rgb[] = [0x65666f, 0x70717b, 0x777882, 0x83848e];
const GRASS: readonly Rgb[] = [0x3f8438, 0x4c9442, 0x5ca64c, 0x70b858, 0x88c868];
const SEA: readonly Rgb[] = [0x1f5c9c, 0x2668aa, 0x2f76b8, 0x3b86c6];
const PAVING: readonly Rgb[] = [0xb4aa94, 0xc2b8a2, 0xcdc4af, 0xd6cebb];

/** What surrounds a ground pixel, found from its neighbours in the material map. */
export interface Surround {
  /** a different material touches this pixel */
  readonly edge: boolean;
  /** the material met within 1 px, or the pixel's own material */
  readonly next: Ground;
  /** for water: pixels to the nearest land, capped (0 = touching) */
  readonly shore: number;
}

/**
 * The colour of one ground pixel: the material's own texture, then the detail that comes from what lies
 * next to it (kerb stones along a street, a dark rim round grass, foam on the shore). Everything is a pure
 * function of the world pixel, so the ground never swims as the camera moves.
 */
export function groundColour(kind: Ground, wx: number, wy: number, around: Surround): Rgb {
  const h = hash3(wx, wy, 7);
  const hv = h & 255;
  switch (kind) {
    case Ground.Track:
      return asphalt(ASPHALT, wx, wy, hv);
    case Ground.Rubber:
      return vnoise(wx / 22, wy / 22, 3) > 0.3
        ? asphalt(RUBBER, wx, wy, hv)
        : asphalt(ASPHALT, wx, wy, hv);
    case Ground.Street: {
      if (around.edge && around.next === Ground.Paving) return 0x4e4f58; // gutter
      return street(wx, wy, hv);
    }
    case Ground.Line:
      return hv < 14 ? (ASPHALT[2] ?? 0) : hv < 56 ? 0xd6d4cb : 0xeceae2;
    case Ground.Dash:
      return hv < 40 ? (STREET[2] ?? 0) : 0xd0cec6;
    case Ground.KerbRed:
      return around.edge ? 0x9c2620 : hv < 40 ? 0xb83029 : 0xd23c32;
    case Ground.KerbWhite:
      return around.edge ? 0xc4c2ba : hv < 40 ? 0xdcdbd4 : 0xf0efe9;
    case Ground.Chequer:
      return ((wx >> 2) + (wy >> 2)) & 1 ? 0xf0efe9 : 0x1d1d22;
    case Ground.Grass:
      return grass(wx, wy, h, around);
    case Ground.Sea:
    case Ground.Pool:
      return water(wx, wy, hv, around, kind === Ground.Pool);
    case Ground.Footprint:
      return around.edge ? 0x5a5248 : 0x7a7064;
    case Ground.Paving:
    default:
      return paving(wx, wy, hv, around);
  }
}

function asphalt(pal: readonly Rgb[], wx: number, wy: number, hv: number): Rgb {
  const c = hv < 22 ? pal[0] : hv < 44 ? pal[2] : hv < 49 ? pal[3] : pal[1];
  // long soft stains with dithered edges, so a wide road is not one flat tone
  const stain = vnoise(wx / 58, wy / 58, 12) * 0.7 + vnoise(wx / 17, wy / 17, 13) * 0.3;
  return dither(wx, wy, (stain - 0.5) * 5) ? shade(c ?? 0, 0.93) : (c ?? 0);
}

/** City street: lighter, worn asphalt with repair patches and the odd manhole cover. */
function street(wx: number, wy: number, hv: number): Rgb {
  // manhole covers on a coarse grid, where the hash allows one
  const gx = Math.floor(wx / 96);
  const gy = Math.floor(wy / 96);
  if ((hash3(gx, gy, 31) & 7) === 0) {
    const cx = gx * 96 + 20 + (hash3(gx, gy, 32) % 56);
    const cy = gy * 96 + 20 + (hash3(gx, gy, 33) % 56);
    const d2 = (wx - cx) ** 2 + (wy - cy) ** 2;
    if (d2 < 9) return d2 < 4 ? 0x4a4b53 : 0x3a3b42;
  }
  // rectangular repair patches
  const px = Math.floor(wx / 40);
  const py = Math.floor(wy / 28);
  const patch = (hash3(px, py, 41) & 15) === 0 && wx % 40 > 4 && wy % 28 > 3;
  const c = hv < 24 ? STREET[0] : hv < 50 ? STREET[2] : hv < 56 ? STREET[3] : STREET[1];
  const base = vnoise(wx / 60, wy / 60, 14) > 0.62 ? shade(c ?? 0, 0.94) : (c ?? 0);
  return patch ? shade(base, 0.86) : base;
}

/** Pavement of pale limestone slabs: half-metre tiles in two tones, stone kerb along the street. */
function paving(wx: number, wy: number, hv: number, around: Surround): Rgb {
  if (around.edge) {
    if (around.next === Ground.Street || around.next === Ground.Track) return 0xe6e0d2; // kerb stone
    if (around.next === Ground.Grass) return 0x9c9482;
    if (around.next === Ground.Footprint) return 0x8e8674;
  }
  const tx = wx >> 2;
  const ty = wy >> 2;
  const tile = hash3(tx, ty, 51) & 255;
  const large = vnoise(wx / 70, wy / 70, 21);
  let c = ramp(PAVING, 0.25 + large * 0.5, wx, wy);
  if (tile < 20) c = shade(c, 0.93);
  else if (tile > 240) c = shade(c, 1.05);
  // slab joints every 2 m, broken up so they do not shimmer when the view turns
  if ((wx & 15) === 0 || (wy & 15) === 0) return hv < 150 ? shade(c, 0.9) : c;
  return hv < 10 ? shade(c, 0.94) : c;
}

/** Lawn: broad light and dark bands with dithered edges, tufts and a darker rim. */
function grass(wx: number, wy: number, h: number, around: Surround): Rgb {
  if (around.edge) return 0x33702f;
  const broad = vnoise(wx / 90, wy / 90, 5) * 0.7 + vnoise(wx / 23, wy / 23, 6) * 0.3;
  let c = ramp(GRASS, broad * 0.9 + 0.02, wx, wy);
  const t = h & 1023;
  if (t < 9)
    c = shade(c, 0.8); // tuft
  else if (t < 12) c = shade(c, 1.14);
  else if (t === 12)
    c = 0xf0e070; // flower
  else if (t === 13) c = 0xf4f0ea;
  return c;
}

/** Deep blue with slow tone bands, wave glints, a lighter shallow belt and a foam line at the shore. */
function water(wx: number, wy: number, hv: number, around: Surround, pool: boolean): Rgb {
  if (around.shore <= 1) return 0xeaf6fb;
  if (around.shore <= 3 && dither(wx, wy, 0.5)) return 0xbfe2f2;
  const depth = vnoise(wx / 120, wy / 90, 9) * 0.75 + (pool ? 0.4 : 0);
  let c = ramp(SEA, depth + (around.shore < 8 ? 0.35 : 0), wx, wy);
  if (around.shore < 8) c = mix(c, 0x6fb4dc, 0.35);
  // short horizontal glints, drifting in rows
  const row = wy + Math.floor(vnoise(wx / 14, wy / 40, 2) * 10);
  if (row % 17 === 0 && hv < 34) return 0x7fc0e4;
  if (hv === 0 && (wx & 3) === 0) return 0xd8f0fa;
  return c;
}
