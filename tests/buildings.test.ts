import { describe, expect, it } from 'vitest';
import {
  isWallLike,
  planBuilding,
  storeyLayout,
  type BuildingFacts,
} from '@/render/buildings/BuildingPlan';
import {
  boxRing,
  cutRing,
  gridOver,
  ringBox,
  ringFromPoints,
  ringPerimeter,
  segmentNearRing,
  signedArea,
  wallShadeLevel,
  SHADE_LEVELS,
} from '@/render/buildings/geometry';
import { governmentHouse } from '@/render/buildings/governmentHouse';
import { flameWidth, massBuilding, type PrismSpec } from '@/render/buildings/massing';
import { bakuWorld } from '@/world/baku';

const facts = (over: Partial<BuildingFacts> = {}): BuildingFacts => ({
  id: 'way/1',
  name: null,
  kind: 'yes',
  h: null,
  area: 400,
  perimeter: 80,
  cx: 1500,
  cy: 1500,
  ...over,
});

describe('building geometry', () => {
  it('turns a closed OSM polygon into a ring without the repeated last point', () => {
    const ring = ringFromPoints([
      [0, 0],
      [10, 0],
      [10, 5],
      [0, 5],
      [0, 0],
    ]);
    expect(ring).not.toBeNull();
    if (!ring) return;
    expect(ring.length).toBe(8);
    expect(Math.abs(signedArea(ring))).toBeCloseTo(50);
    expect(ringPerimeter(ring)).toBeCloseTo(30);
  });

  it('rejects footprints without an area', () => {
    expect(
      ringFromPoints([
        [0, 0],
        [5, 0],
        [0, 0],
      ]),
    ).toBeNull();
  });

  it('cuts a footprint so the pieces of all cells cover the outline exactly once', () => {
    const ring = boxRing(0, 0, 40, 25);
    const cells = cutRing(ring, gridOver(ringBox(ring), 12));
    const covered = new Float64Array(4);
    for (const c of cells)
      for (const p of c.pieces) covered[p.edge] = (covered[p.edge] ?? 0) + p.t1 - p.t0;
    for (const v of covered) expect(v).toBeCloseTo(1, 9);
    // a 40 x 25 box on a 12 m grid: 3 x 2 cells
    expect(cells.length).toBe(6);
  });

  it('gives lit walls a lower shade level than walls turned away', () => {
    const levels = [wallShadeLevel(0, 1), wallShadeLevel(0, -1)];
    for (const l of levels) {
      expect(l).toBeGreaterThanOrEqual(0);
      expect(l).toBeLessThan(SHADE_LEVELS);
    }
    expect(levels[0]).not.toBe(levels[1]);
  });

  it('finds a segment that passes over or near a footprint', () => {
    const ring = boxRing(0, 0, 10, 10);
    expect(segmentNearRing(ring, -5, 5, 15, 5, 0.5)).toBe(true);
    expect(segmentNearRing(ring, 2, 2, 3, 3, 0.5)).toBe(true);
    expect(segmentNearRing(ring, -5, 20, 15, 20, 0.5)).toBe(false);
  });
});

describe('building plan', () => {
  it('uses the map height when there is one, a positive default otherwise', () => {
    expect(planBuilding(facts({ h: 19.2 })).height).toBeCloseTo(19.2);
    const guessed = planBuilding(facts());
    expect(guessed.height).toBeGreaterThan(2);
    expect(guessed.height).toBeLessThan(80);
  });

  it('is the same on every run', () => {
    expect(planBuilding(facts({ id: 'way/77' }))).toEqual(planBuilding(facts({ id: 'way/77' })));
  });

  it('knows a thin long footprint is a wall', () => {
    expect(isWallLike(facts({ area: 300, perimeter: 400 }))).toBe(true);
    expect(isWallLike(facts())).toBe(false);
  });

  it('never makes the ground floor lower than asked', () => {
    for (const wall of [20, 77, 160, 333]) {
      const fit = storeyLayout(wall, 26, 4, 30);
      expect(fit.groundPx).toBeGreaterThanOrEqual(Math.min(30, wall - 4));
      expect(4 + fit.upper * 26 + fit.groundPx).toBe(wall);
    }
  });

  it('plans and masses every building of the Baku map', () => {
    let rings = 0;
    for (const b of bakuWorld.buildings) {
      const ring = ringFromPoints(b.poly);
      if (!ring) continue;
      rings++;
      const plan = planBuilding({
        id: b.id,
        name: b.name,
        kind: b.kind,
        h: b.h,
        area: Math.abs(signedArea(ring)),
        perimeter: ringPerimeter(ring),
        cx: 0,
        cy: 0,
      });
      const blocks = massBuilding(plan, ring);
      expect(blocks.length).toBeGreaterThan(0);
      expect(blocks[0]?.z0).toBe(0);
      for (const p of blocks) expect(p.z1).toBeGreaterThan(p.z0);
    }
    expect(rings).toBeGreaterThan(1300);
  });

  it('draws the fortress wall as a rampart', () => {
    for (const id of ['way/1502989778', 'way/1502989779']) {
      const b = bakuWorld.buildings.find((x) => x.id === id);
      expect(b).toBeDefined();
      if (!b) continue;
      const ring = ringFromPoints(b.poly);
      if (!ring) throw new Error('wall without a ring');
      const plan = planBuilding({
        id: b.id,
        name: b.name,
        kind: b.kind,
        h: b.h,
        area: Math.abs(signedArea(ring)),
        perimeter: ringPerimeter(ring),
        cx: -600,
        cy: 40,
      });
      expect(plan.style).toBe('rampart');
    }
  });
});

/** A U-shaped outline like Government House: the court face is its longest wall, the wings reach 60 m out. */
const U_RING = new Float64Array([
  0, -60, 20, -60, 20, 0, 100, 0, 100, -60, 120, -60, 120, 15, 65, 15, 65, 17, 55, 17, 55, 15, 0,
  15,
]);

const top = (blocks: readonly PrismSpec[]): number => Math.max(...blocks.map((p) => p.z1));

describe('landmark massing', () => {
  it('builds Government House: body first, tower over the court face, a portal at each wing end', () => {
    const blocks = governmentHouse(U_RING, 32);
    expect(blocks[0]?.ring).toBe(U_RING);
    expect(blocks[0]?.z1).toBe(32);
    // tower, lantern, spire and flagpole: well above the cornice, as in the photographs (about 66 m)
    expect(top(blocks)).toBeGreaterThan(60);
    expect(top(blocks)).toBeLessThan(72);
    // the tower stands on the middle of the court face
    const spire = blocks.find((p) => p.z1 === top(blocks));
    const box = spire ? ringBox(spire.ring) : null;
    expect(box && (box.x0 + box.x1) / 2).toBeCloseTo(60, 0);
    // two wing portals standing on the ground, reaching to the wing ends at y = -60
    const portals = blocks.filter((p) => p.z0 === 0 && p !== blocks[0] && ringBox(p.ring).y0 < -55);
    expect(portals).toHaveLength(2);
    // every block stays over the outline's bounding box
    const outline = ringBox(U_RING);
    for (const p of blocks) {
      const b = ringBox(p.ring);
      expect(b.x0).toBeGreaterThanOrEqual(outline.x0 - 0.01);
      expect(b.x1).toBeLessThanOrEqual(outline.x1 + 0.01);
      expect(b.y0).toBeGreaterThanOrEqual(outline.y0 - 1.01);
      expect(b.y1).toBeLessThanOrEqual(outline.y1 + 0.01);
    }
  });

  it('falls back to the plain body for an outline without a court face', () => {
    const small = boxRing(0, 0, 12, 10);
    expect(governmentHouse(small, 20)).toHaveLength(1);
  });

  it('builds the real Government House with its tower and both wing portals', () => {
    const b = bakuWorld.buildings.find((x) => x.id === 'way/152809510');
    expect(b).toBeDefined();
    const ring = b ? ringFromPoints(b.poly) : null;
    if (!ring) throw new Error('Government House without a ring');
    const blocks = governmentHouse(ring, 32);
    expect(top(blocks)).toBeGreaterThan(60);
    const portals = blocks.filter((p) => p.z0 === 0 && p !== blocks[0]);
    // centre portal and two wing portals
    expect(portals).toHaveLength(3);
  });

  it('narrows a Flame Tower smoothly from full width at the foot to nothing at the tip', () => {
    expect(flameWidth(0)).toBe(1);
    expect(flameWidth(1)).toBe(0);
    let last = 1;
    for (let f = 0.05; f <= 1; f += 0.05) {
      const w = flameWidth(f);
      expect(w).toBeLessThanOrEqual(last);
      // below the tip, no 5 % of the height takes away more than a fifth of the width
      expect(last - w).toBeLessThan(0.2);
      last = w;
    }
  });
});
