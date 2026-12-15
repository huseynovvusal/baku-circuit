import { Vox } from '@/voxel/Vox';
import { MID, mid, pair, pairLine, ramp } from './frame';
import type { Livery } from './liveries';
import { CARBON, DARK, FLOOR, MIRROR_GLASS, seam, TAIL_LIGHT, VISOR, VISOR_GLINT } from './palette';
import { VoxKind } from '@/voxel/Vox';
import { glyphOf } from '@/brands/glyphs';

/*
 * Bodywork of the car. Model space: x from the rear wing (0) to the nose tip (89), y across, z up; 16 voxels
 * per metre. Heights follow a 2022+ ground-effect car: floor 6 cm up, sidepods to 0.56 m, cockpit rim 0.62 m,
 * helmet crown and airbox 0.87 m, camera pod 0.94 m. Gentle slopes are one-voxel stairs so that, with
 * Vox.stepShadow off, they shade as one smooth panel.
 */

/** The flat floor with its edge lip and fences, the diffuser and the rear crash structure. */
export function floor(v: Vox): void {
  mid(v, 19, 13, 1, 62, 2, FLOOR);
  mid(v, 62, 9, 1, 66, 2, FLOOR); // the floor narrows to the leading edge under the nose
  pair(v, 22, 12, 2, 58, 13, 3, CARBON); // edge lip
  for (const x of [57, 60]) pair(v, x, 6, 2, x + 1, 11, 4, CARBON); // fences
  // diffuser: a ramp rising to the back, with strakes
  for (let x = 3; x < 19; x++) mid(v, x, 8, 1, x + 1, 2 + Math.floor((19 - x) / 5), CARBON);
  for (const k of [2, 5]) pair(v, 3, k, 2, 12, k + 1, 5, FLOOR);
  mid(v, 0, 2, 3, 14, 7, CARBON); // gearbox and crash structure
  mid(v, 0, 1, 4, 1, 6, TAIL_LIGHT, VoxKind.Emissive); // rain light
  mid(v, 9, 1, 7, 12, 9, DARK); // exhaust
}

/**
 * Sidepods: full height at the intake, then the downwash ramp falls to the back while the pod tucks in to the
 * narrow "coke bottle" between the rear wheels. The lower edge is cut back (the undercut).
 */
export function sidepods(v: Vox, l: Livery): void {
  for (let x = 20; x < 54; x++) {
    const outer = x >= 40 ? 12 : ramp(x, 20, 7, 40, 12);
    const top = x >= 46 ? 9 : ramp(x, 20, 5, 46, 9);
    pair(v, x, 3, 2, x + 1, outer, top, l.body);
    pair(v, x, outer - 1, top - 1, x + 1, outer, top, null); // rounded top edge
    pair(v, x, 3, 2, x + 1, outer, 3, CARBON); // the floor edge under the pod shows bare carbon
    if (x >= 36) pair(v, x, outer - 2, 2, x + 1, outer, 5, null); // undercut
  }
  // the intake: a wide slot under a lip, dark inside
  pair(v, 52, 5, 4, 54, 11, 8, null);
  pair(v, 51, 5, 4, 52, 11, 8, DARK);
}

/** Engine cover in the trim colour: airbox behind the driver, a spine falling to the gearbox, a fin line. */
export function engineCover(v: Vox, l: Livery): void {
  for (let x = 10; x < 50; x++) {
    const half = x >= 40 ? 5 : ramp(x, 14, 2, 40, 5);
    const top = x >= 40 ? 11 : ramp(x, 12, 7, 40, 11);
    mid(v, x, half, 2, x + 1, top, l.trim);
    if (half >= 3) pair(v, x, half - 1, top - 1, x + 1, half, top, null);
    // the shark fin's line along the spine, painted flush and two voxels deep so the one-pixel risers of
    // the falling cover carry it too (a raised one-voxel fin breaks into dashes)
    if (x >= 16 && x < 40) mid(v, x, 1, top - 2, x + 1, top, l.accent);
  }
  // airbox tower and roll hoop, a little below the helmet's crown so the chase camera sees the helmet
  for (let x = 40; x < 50; x++) {
    const top = ramp(x, 40, 12, 46, 13);
    mid(v, x, 3, 11, x + 1, top, l.trim);
    pair(v, x, 2, top - 1, x + 1, 3, top, null);
  }
  mid(v, 49, 2, 11, 50, 13, DARK); // airbox intake
  mid(v, 44, 1, 13, 47, 14, l.camera); // camera pod
}

/** Survival cell from the airbox to the front bulkhead, and the long nose that falls to the front wing. */
export function monocoque(v: Vox, l: Livery): void {
  for (let x = 50; x < 66; x++) {
    const half = x < 60 ? 6 : ramp(x, 60, 6, 66, 4);
    mid(v, x, half, 2, x + 1, 10, l.body);
    pair(v, x, half - 1, 9, x + 1, half, 10, null);
  }
  for (let x = 66; x < 90; x++) {
    const half = ramp(x, 66, 4, 80, 2);
    const top = ramp(x, 64, 10, 88, 4);
    const bottom = x < 80 ? 3 : 2;
    // the front of the nose in the trim colour, so it stands apart from the front wing; bare carbon tip
    mid(v, x, half, bottom, x + 1, top, x >= 86 ? CARBON : x >= NOSE_TRIM ? l.trim : l.body);
    if (half >= 3) pair(v, x, half - 1, top - 1, x + 1, half, top, null);
  }
  raceNumber(v, l);
}

/** Where the trim colour starts on the nose. */
const NOSE_TRIM = 76;

/**
 * The race number on top of the nose, just ahead of the halo, in the accent colour: digits of the small logo
 * font, two voxels apart, upright for the chase camera (their tops point forward).
 */
function raceNumber(v: Vox, l: Livery): void {
  const digits = [...String(l.number)];
  const w = digits.length * 3 + (digits.length - 1) * 2;
  const y0 = MID - Math.ceil(w / 2);
  const xTop = 69;
  digits.forEach((d, i) => {
    glyphOf(d, 'small')?.body.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '#') continue;
        const x = xTop - r;
        const y = y0 + i * 5 + c;
        let z = v.sz - 1;
        while (z > 0 && v.kindAt(x, y, z) === VoxKind.Empty) z--;
        if (v.colourAt(x, y, z) === l.body) v.set(x, y, z, l.accent, v.kindAt(x, y, z));
      }
    });
  });
}

/** Cockpit opening, the driver's helmet in a dark headrest, the halo, mirrors. */
export function cockpit(v: Vox, l: Livery): void {
  v.cut(50, MID - 4, 5, 61, MID + 4, 10);
  mid(v, 50, 4, 4, 61, 5, DARK);
  // the rim of the opening a shade darker, so it reads against the body around it
  for (let x = 50; x < 61; x++) pair(v, x, 4, 9, x + 1, 5, 10, seam(l.body));
  mid(v, 61, 4, 9, 62, 10, seam(l.body));
  mid(v, 56, 4, 5, 61, 8, DARK); // legs and steering column
  mid(v, 59, 2, 8, 60, 9, CARBON); // steering wheel
  // headrest: dark pads behind and beside the helmet
  mid(v, 50, 4, 5, 51, 11, CARBON);
  pair(v, 51, 3, 5, 55, 5, 11, CARBON);
  // helmet
  v.ellipsoid(53.5, MID, 11.4, 3, 3.1, 2.7, l.helmet);
  mid(v, 52, 1, 13, 55, 14, l.helmetStripe);
  mid(v, 55, 2, 10, 56, 12, VISOR);
  mid(v, 55, 1, 11, 56, 12, VISOR_GLINT);
  // halo: thin carbon hoop from behind the driver's shoulders to one pillar ahead of him, below the crown
  pairLine(v, 50, 4, 11, 56, 4, 12, CARBON);
  pairLine(v, 56, 4, 12, 60, 1, 12, CARBON);
  mid(v, 60, 1, 9, 62, 13, CARBON);
  // mirrors on stalks, glass facing back
  pair(v, 57, 6, 10, 58, 8, 11, CARBON);
  pair(v, 56, 8, 10, 59, 11, 12, l.body);
  pair(v, 56, 8, 10, 57, 11, 12, MIRROR_GLASS);
}
