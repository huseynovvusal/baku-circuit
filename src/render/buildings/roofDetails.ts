import { hash3 } from '@/core/rng';
import { boxInRing, ringBox, type Ring } from './geometry';
import type { RoofDetails } from './skins';

export type RoofDetailKind = 'stair' | 'vent' | 'unit' | 'skylight' | 'chimney';

/** Something standing on a flat roof: a rectangle in the building's local frame, metres. */
export interface RoofDetail {
  readonly kind: RoofDetailKind;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface DetailRule {
  readonly kind: RoofDetailKind;
  readonly w: number;
  readonly h: number;
  /** grid the candidates sit on, metres */
  readonly step: number;
  /** share of grid points that are used, 0..255 */
  readonly odds: number;
}

const RULES: Readonly<Record<RoofDetails, readonly DetailRule[]>> = {
  none: [],
  stairs: [
    { kind: 'stair', w: 3, h: 2.5, step: 17, odds: 150 },
    { kind: 'vent', w: 1, h: 1, step: 7, odds: 70 },
  ],
  plant: [
    { kind: 'unit', w: 2, h: 1.25, step: 5, odds: 120 },
    { kind: 'stair', w: 3.5, h: 3, step: 23, odds: 130 },
  ],
  skylights: [
    { kind: 'skylight', w: 5, h: 2.5, step: 11, odds: 120 },
    { kind: 'vent', w: 1, h: 1, step: 9, odds: 60 },
  ],
  chimneys: [
    { kind: 'chimney', w: 0.75, h: 0.75, step: 6, odds: 60 },
    { kind: 'skylight', w: 1.5, h: 1.5, step: 13, odds: 40 },
  ],
};

/** Keep details this far from the roof edge, metres. */
const EDGE_MARGIN = 0.9;

/**
 * Where the stair heads, vents and skylights of a roof go. The candidates sit on a grid over the footprint,
 * are picked by the seed and kept only where they fit wholly on the roof. Positions snap to 1/8 m.
 */
export function placeRoofDetails(ring: Ring, details: RoofDetails, seed: number): RoofDetail[] {
  const box = ringBox(ring);
  const out: RoofDetail[] = [];
  const rules = RULES[details];
  for (let r = 0; r < rules.length; r++) {
    const rule = rules[r];
    if (!rule) continue;
    const nx = Math.floor((box.x1 - box.x0) / rule.step);
    const ny = Math.floor((box.y1 - box.y0) / rule.step);
    for (let iy = 0; iy <= ny; iy++)
      for (let ix = 0; ix <= nx; ix++) {
        const roll = hash3(seed + r * 977, ix, iy);
        if ((roll & 255) >= rule.odds) continue;
        const jx = (((roll >> 8) & 255) / 255) * (rule.step - rule.w);
        const jy = (((roll >> 16) & 255) / 255) * (rule.step - rule.h);
        const x = Math.round((box.x0 + ix * rule.step + jx) * 8) / 8;
        const y = Math.round((box.y0 + iy * rule.step + jy) * 8) / 8;
        const m = EDGE_MARGIN;
        if (!boxInRing(ring, x - m, y - m, x + rule.w + m, y + rule.h + m)) continue;
        if (out.some((d) => overlaps(d, x, y, rule.w, rule.h))) continue;
        out.push({ kind: rule.kind, x, y, w: rule.w, h: rule.h });
      }
  }
  return out;
}

function overlaps(d: RoofDetail, x: number, y: number, w: number, h: number): boolean {
  const gap = 0.5;
  return x < d.x + d.w + gap && x + w + gap > d.x && y < d.y + d.h + gap && y + h + gap > d.y;
}
