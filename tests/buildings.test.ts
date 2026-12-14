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
import { massBuilding } from '@/render/buildings/massing';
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
