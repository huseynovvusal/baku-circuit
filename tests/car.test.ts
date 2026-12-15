import { describe, expect, it } from 'vitest';
import { sponsorById } from '@/brands/brands';
import type { Rgb } from '@/core/color';
import { FRONT_AXLE, MID, REAR_AXLE } from '@/models/car/frame';
import { inkOn, MIN_MARK, SPOTS } from '@/models/car/decals';
import * as palette from '@/models/car/palette';
import {
  buildFormulaCar,
  CAR_HEIGHT_VOX,
  CAR_LENGTH_VOX,
  CAR_WIDTH_VOX,
  LIVERIES,
  TEAMS,
  type Livery,
} from '@/models/formulaCar';
import { Vox, VoxKind } from '@/voxel/Vox';

const cars = LIVERIES.map((l) => ({ l, v: buildFormulaCar(l) }));

function distance(a: Rgb, b: Rgb): number {
  const ch = (c: Rgb, s: number): number => (c >> s) & 255;
  return Math.hypot(ch(a, 16) - ch(b, 16), ch(a, 8) - ch(b, 8), ch(a, 0) - ch(b, 0));
}

/** Highest filled voxel of a column, or -1. */
function topOf(v: Vox, x: number, y: number): number {
  for (let z = v.sz - 1; z >= 0; z--) if (v.kindAt(x, y, z) !== VoxKind.Empty) return z;
  return -1;
}

function highest(v: Vox, colour: Rgb, x0: number, x1: number): number {
  let best = -1;
  for (let x = x0; x < x1; x++)
    for (let y = 0; y < v.sy; y++)
      for (let z = 0; z < v.sz; z++)
        if (v.kindAt(x, y, z) !== VoxKind.Empty && v.colourAt(x, y, z) === colour)
          best = Math.max(best, z);
  return best;
}

function allowedColours(l: Livery): Set<Rgb> {
  const fixed = Object.values(palette).flatMap((c) => (typeof c === 'number' ? [c] : []));
  return new Set<Rgb>([
    ...fixed,
    ...palette.COMPOUNDS,
    l.body,
    l.trim,
    l.accent,
    palette.seam(l.body),
    palette.seam(l.trim),
    l.helmet,
    l.helmetStripe,
    l.camera,
    // sponsor decals, each in its sponsor's own three colours
    ...l.sponsors.flatMap((id) => {
      const s = sponsorById(id);
      return s ? [s.field, s.ink, s.mark] : [];
    }),
  ]);
}

describe('formula car model', () => {
  it('keeps the outer size the renderer and the effects expect', () => {
    for (const { v } of cars) {
      expect([v.sx, v.sy, v.sz]).toEqual([CAR_LENGTH_VOX, CAR_WIDTH_VOX, CAR_HEIGHT_VOX]);
      expect(v.filledHeight()).toBeLessThanOrEqual(CAR_HEIGHT_VOX);
      expect(topOf(v, 0, MID)).toBeGreaterThan(0); // rear wing reaches the tail
      expect(topOf(v, CAR_LENGTH_VOX - 1, MID)).toBeGreaterThanOrEqual(0); // nose reaches the tip
    }
  });

  it('is symmetric about the centre line: in shape always, in paint without sponsor decals', () => {
    const first = LIVERIES[0];
    if (!first) throw new Error('no liveries');
    const decorated = buildFormulaCar(first);
    const plain = buildFormulaCar({ ...first, sponsors: ['', '', ''] });
    for (let z = 0; z < plain.sz; z++)
      for (let y = 0; y < MID; y++)
        for (let x = 0; x < plain.sx; x++) {
          const m = plain.sy - 1 - y;
          const at = `${String(x)},${String(y)},${String(z)}`;
          expect(plain.kindAt(x, y, z), at).toBe(plain.kindAt(x, m, z));
          expect(decorated.kindAt(x, y, z), at).toBe(plain.kindAt(x, y, z));
          // the race number on the nose (x 65..69) is the one painted part that is not mirrored
          if (plain.kindAt(x, y, z) && (x < 65 || x > 69))
            expect(plain.colourAt(x, y, z)).toBe(plain.colourAt(x, m, z));
        }
  });

  it('carries the title sponsor on the rear wing panel and every sponsor somewhere on the car', () => {
    for (const { l, v } of cars) {
      const used = new Set<Rgb>();
      for (let i = 0; i < v.kind.length; i++) if (v.kind[i]) used.add(v.colour[i] ?? 0);
      for (const id of l.sponsors) {
        const s = sponsorById(id);
        expect(s, id).toBeDefined();
        if (s)
          expect(
            [s.field, s.ink, s.mark, palette.LOGO_LIGHT, palette.LOGO_DARK].some((c) =>
              used.has(c),
            ),
            `${l.team} ${id}`,
          ).toBe(true);
      }
      const title = sponsorById(l.sponsors[0]);
      let onWing = 0;
      for (let x = SPOTS.wing.x0; x < SPOTS.wing.x1; x++)
        for (let y = MID - 8; y < MID + 8; y++)
          if (title && v.colourAt(x, y, topOf(v, x, y)) === title.field) onWing++;
      expect(onWing, l.team).toBeGreaterThan(40);
    }
  });

  it('prints sponsor marks as one clean shape: at least MIN_MARK across, one colour that stands out', () => {
    expect(SPOTS.sidepod.size).toBeGreaterThanOrEqual(MIN_MARK);
    expect(SPOTS.cover.size).toBeGreaterThanOrEqual(MIN_MARK);
    expect(SPOTS.endplate.size).toBeGreaterThanOrEqual(MIN_MARK);
    for (const { l, v } of cars) {
      const title = sponsorById(l.sponsors[0]);
      if (!title) continue;
      // the left sidepod mark: two colours only, the team paint and the ink, far apart
      const { xTop, k, size } = SPOTS.sidepod;
      const seen = new Set<Rgb>();
      for (let x = xTop - size + 1; x <= xTop; x++)
        for (let y = MID + k; y < MID + k + size; y++) seen.add(v.colourAt(x, y, topOf(v, x, y)));
      expect(seen.size, l.team).toBeLessThanOrEqual(2);
      expect(seen.has(l.body), l.team).toBe(true);
      expect(distance(inkOn(title, l.body), l.body), l.team).toBeGreaterThan(120);
      for (const id of l.sponsors) {
        const s = sponsorById(id);
        if (s)
          for (const paint of [l.body, l.trim])
            expect(distance(inkOn(s, paint), paint), `${l.team} ${id}`).toBeGreaterThan(120);
      }
    }
  });

  it('keeps the team colours the main paint seen from above', () => {
    const fixed = new Set(
      Object.entries(palette).flatMap(([name, c]) =>
        typeof c === 'number' && !name.startsWith('LOGO') ? [c] : [],
      ),
    );
    for (const { l, v } of cars) {
      const team = new Set([l.body, l.trim, l.accent, palette.seam(l.body), palette.seam(l.trim)]);
      let painted = 0;
      let own = 0;
      for (let x = 18; x < CAR_LENGTH_VOX; x++)
        for (let y = 0; y < v.sy; y++) {
          const z = topOf(v, x, y);
          const c = v.colourAt(x, y, z);
          if (z < 2 || fixed.has(c) || [l.helmet, l.helmetStripe, l.camera].includes(c)) continue;
          painted++;
          if (team.has(c)) own++;
        }
      expect(own / painted, l.team).toBeGreaterThan(0.7);
    }
  });

  it('shows the race number on the nose in the accent colour', () => {
    for (const { l, v } of cars) {
      let n = 0;
      for (let x = 65; x < 70; x++)
        for (let y = MID - 4; y < MID + 4; y++)
          if (v.colourAt(x, y, topOf(v, x, y)) === l.accent) n++;
      expect(n, `${l.team} ${String(l.number)}`).toBeGreaterThanOrEqual(7);
    }
  });

  it('puts the tyres where the wheel layout expects them: rears 7 rows wide, fronts 5', () => {
    const tyre = (v: Vox, x: number, y: number): boolean =>
      v.kindAt(x, y, 0) !== VoxKind.Empty &&
      [palette.TYRE, palette.TYRE_WALL].includes(v.colourAt(x, y, 0));
    for (const { v } of cars) {
      for (let y = 0; y < 7; y++)
        expect(tyre(v, REAR_AXLE, y) && tyre(v, REAR_AXLE, 31 - y)).toBe(true);
      expect(tyre(v, REAR_AXLE, 7)).toBe(false);
      for (let y = 0; y < 5; y++)
        expect(tyre(v, FRONT_AXLE, y) && tyre(v, FRONT_AXLE, 31 - y)).toBe(true);
      expect(tyre(v, FRONT_AXLE, 5)).toBe(false);
      // tyres stand on the ground at the axles and nowhere else touches it
      for (let x = 0; x < v.sx; x++)
        for (let y = 0; y < v.sy; y++)
          if (v.kindAt(x, y, 0))
            expect(v.colourAt(x, y, 0), `${String(x)},${String(y)}`).not.toBe(palette.FLOOR);
    }
  });

  it('shows the helmet from above, its crown over the airbox', () => {
    for (const { l, v } of cars) {
      for (const y of [MID - 1, MID]) {
        const z = topOf(v, 53, y);
        expect(z, l.team).toBeGreaterThan(10);
        expect([l.helmet, l.helmetStripe]).toContain(v.colourAt(53, y, z));
      }
      expect(highest(v, l.helmet, 50, 57), l.team).toBeGreaterThan(highest(v, l.trim, 36, 50));
    }
  });

  it('paints with at most two body colours, one accent, carbon and the fixed parts', () => {
    for (const { l, v } of cars) {
      const allowed = allowedColours(l);
      for (let i = 0; i < v.kind.length; i++)
        if (v.kind[i])
          expect(allowed.has(v.colour[i] ?? 0), `${l.team} ${String(l.number)}`).toBe(true);
    }
  });
});

describe('liveries', () => {
  it('has twenty cars in ten teams, each team once among the first ten', () => {
    expect(TEAMS).toHaveLength(10);
    expect(LIVERIES).toHaveLength(20);
    expect(new Set(LIVERIES.slice(0, 10).map((l) => l.team)).size).toBe(10);
    expect(new Set(LIVERIES.map((l) => l.number)).size).toBe(20);
  });

  it('gives every car its own helmet that stands out from its bodywork', () => {
    expect(new Set(LIVERIES.map((l) => l.helmet)).size).toBe(20);
    for (const l of LIVERIES) {
      expect(distance(l.helmet, l.body), `${l.team} ${String(l.number)}`).toBeGreaterThan(90);
      expect(distance(l.helmet, l.trim), `${l.team} ${String(l.number)}`).toBeGreaterThan(90);
    }
  });

  it('keeps the team colours apart from each other and from the asphalt', () => {
    const ASPHALT = 0x54555e;
    for (const [i, a] of TEAMS.entries()) {
      expect(distance(a.body, ASPHALT), a.name).toBeGreaterThan(90);
      expect(distance(a.body, a.trim), a.name).toBeGreaterThan(120);
      for (const b of TEAMS.slice(i + 1))
        expect(distance(a.body, b.body), `${a.name} ${b.name}`).toBeGreaterThan(80);
    }
  });
});
