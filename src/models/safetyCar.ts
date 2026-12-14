import type { Rgb } from '@/core/color';
import { shade } from '@/core/color';
import { Vox, VoxKind } from '@/voxel/Vox';
import { DARK, RIM, TAIL_LIGHT, TYRE } from './car/palette';
import { writeText } from './pixelFont';

/*
 * The safety car: an invented front-engined grand tourer of the made-up marque "Qaya", 4.7 x 1.95 x 1.25 m, in
 * the race's own colours (pearl white, a teal and amber stripe), with the amber light bar on the roof. No
 * real car, maker or sponsor. Full detail like the formula cars (16 voxels per metre); x runs from the tail
 * to the nose, y across, z up.
 */
export const SC_LENGTH_VOX = 75;
export const SC_WIDTH_VOX = 31;
export const SC_HEIGHT_VOX = 21;

const BODY: Rgb = 0xe9e7e1;
const BODY_SHADE: Rgb = shade(BODY, 0.86);
const TEAL: Rgb = 0x16858a;
const AMBER: Rgb = 0xf2a33a;
const GLASS: Rgb = 0x1c2633;
const GLASS_GLINT: Rgb = 0x5d7a96;
const LAMP: Rgb = 0xfff4cf;
const BAR_BASE: Rgb = 0x2b2d33;
const BAR_AMBER: Rgb = 0xffa31a;
const BAR_GREEN: Rgb = 0x3fe07a;
const GRILLE: Rgb = 0x23252b;

/** Rear and front axle, voxels from the tail; tyre radius. */
const REAR_AXLE = 14;
const FRONT_AXLE = 60;
const WHEEL_R = 5.5;

export function buildSafetyCar(): Vox {
  const v = new Vox(SC_LENGTH_VOX, SC_WIDTH_VOX, SC_HEIGHT_VOX);
  v.stepShadow = false;
  const W = SC_WIDTH_VOX;
  // wheels first: the body's arches sit over them
  for (const ax of [REAR_AXLE, FRONT_AXLE])
    for (const [y0, y1] of [
      [0, 4],
      [W - 4, W],
    ] as const) {
      for (let x = Math.floor(ax - WHEEL_R); x <= Math.ceil(ax + WHEEL_R); x++)
        for (let z = 0; z < 11; z++) {
          const dx = x + 0.5 - ax;
          const dz = z + 0.5 - WHEEL_R;
          const r = Math.hypot(dx, dz);
          if (r > WHEEL_R) continue;
          const c = r < 2.6 ? RIM : TYRE;
          v.box(x, y0, z, x + 1, y1, z + 1, c);
        }
    }
  // lower body: sill to shoulder, a little narrower at the ends
  for (let x = 1; x < SC_LENGTH_VOX - 1; x++) {
    const nose = x > SC_LENGTH_VOX - 8 ? SC_LENGTH_VOX - 8 - x : 0;
    const tail = x < 5 ? x - 5 : 0;
    const inset = Math.max(0, -Math.min(nose, tail) >> 1);
    // the bonnet falls towards the nose, the deck towards the tail
    const top =
      x > 50 ? Math.round(10 - (x - 50) * 0.13) : x < 18 ? Math.round(10 - (18 - x) * 0.05) : 10;
    v.box(x, 1 + inset, 3, x + 1, W - 1 - inset, top, BODY);
    v.box(x, 1 + inset, 3, x + 1, W - 1 - inset, 4, BODY_SHADE);
  }
  // wheel arches: a darker lip round the tyres
  for (const ax of [REAR_AXLE, FRONT_AXLE])
    for (const y of [1, W - 2]) v.box(ax - 6, y, 3, ax + 7, y + 1, 4, DARK);
  // the stripe: teal along the sides and over the bonnet, an amber pinstripe beside it
  for (let x = 2; x < SC_LENGTH_VOX - 2; x++) {
    v.box(x, 1, 6, x + 1, 2, 8, TEAL).box(x, W - 2, 6, x + 1, W - 1, 8, TEAL);
    v.box(x, 1, 8, x + 1, 2, 9, AMBER).box(x, W - 2, 8, x + 1, W - 1, 9, AMBER);
  }
  for (let x = 50; x < SC_LENGTH_VOX - 2; x++) {
    const top = Math.max(4, Math.round(10 - (x - 50) * 0.13));
    v.box(x, 12, top - 1, x + 1, 19, top, TEAL);
    v.box(x, 11, top - 1, x + 1, 12, top, AMBER).box(x, 19, top - 1, x + 1, 20, top, AMBER);
  }
  // greenhouse: dark glass with a body-coloured roof, the screen raked back
  for (let x = 22; x < 52; x++) {
    const rise = x > 44 ? Math.round((52 - x) * 0.75) : x < 28 ? Math.round((x - 22) * 0.9) : 6;
    const h = Math.min(6, rise);
    if (h <= 0) continue;
    v.box(x, 4, 10, x + 1, W - 4, 10 + h, GLASS);
    if (h >= 5) v.box(x, 5, 10 + h - 1, x + 1, W - 5, 10 + h, BODY);
  }
  v.box(46, 6, 12, 48, W - 6, 13, GLASS_GLINT);
  // the light bar on the roof: amber lamps, green at the ends
  v.box(34, 7, 16, 38, W - 7, 17, BAR_BASE);
  v.box(34, 8, 17, 38, W - 8, 18, BAR_AMBER, VoxKind.Emissive);
  v.box(34, 8, 17, 38, 10, 18, BAR_GREEN, VoxKind.Emissive);
  v.box(34, W - 10, 17, 38, W - 8, 18, BAR_GREEN, VoxKind.Emissive);
  // nose: grille and headlamps; tail: lamps and a small spoiler lip
  v.box(SC_LENGTH_VOX - 2, 10, 4, SC_LENGTH_VOX - 1, W - 10, 7, GRILLE);
  v.box(SC_LENGTH_VOX - 4, 3, 7, SC_LENGTH_VOX - 1, 8, 8, LAMP, VoxKind.Emissive);
  v.box(SC_LENGTH_VOX - 4, W - 8, 7, SC_LENGTH_VOX - 1, W - 3, 8, LAMP, VoxKind.Emissive);
  v.box(1, 3, 8, 2, 9, 9, TAIL_LIGHT, VoxKind.Emissive);
  v.box(1, W - 9, 8, 2, W - 3, 9, TAIL_LIGHT, VoxKind.Emissive);
  v.box(1, 4, 10, 4, W - 4, 11, BODY_SHADE);
  // "SC" on both doors
  writeText(v, 'SC', TEAL, { x: 31, y: 0, zTop: 9 });
  writeText(v, 'SC', TEAL, { x: 37, y: W - 1, zTop: 9, mirrored: true });
  return v;
}
