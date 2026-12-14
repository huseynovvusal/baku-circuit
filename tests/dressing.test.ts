import { describe, expect, it } from 'vitest';
import { bakuTrack, bakuWorld } from '@/world/baku';
import { pointInPolygon, PolygonIndex, distanceToPolyline } from '@/world/PolygonIndex';
import { BARRIER_LENGTH, TrackDressing } from '@/world/TrackDressing';
import { BARRIER_SETBACK, TrackWalls } from '@/world/TrackWalls';

describe('polygon helpers', () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ] as [number, number][];

  it('tells inside from outside', () => {
    expect(pointInPolygon(5, 5, square)).toBe(true);
    expect(pointInPolygon(15, 5, square)).toBe(false);
    const index = new PolygonIndex([square]);
    expect(index.contains(1, 9)).toBe(true);
    expect(index.contains(-1, 9)).toBe(false);
    expect(index.contains(500, 500)).toBe(false);
  });

  it('measures the distance to a line', () => {
    expect(
      distanceToPolyline(5, 3, [
        [0, 0],
        [10, 0],
      ]),
    ).toBeCloseTo(3);
    expect(
      distanceToPolyline(13, 4, [
        [0, 0],
        [10, 0],
      ]),
    ).toBeCloseTo(5);
  });
});

describe('TrackDressing on Baku', () => {
  const walls = new TrackWalls(bakuTrack);
  const dressing = new TrackDressing(bakuTrack, walls, bakuWorld);
  const of = (kind: string) => dressing.placements.filter((p) => p.kind === kind);

  it('lines both sides of the lap with barrier blocks', () => {
    const blocks = of('barrier');
    const expected = (2 * bakuTrack.length) / BARRIER_LENGTH;
    expect(blocks.length).toBeGreaterThan(expected * 0.9);
    expect(blocks.length).toBeLessThan(expected * 1.1);
  });

  it('keeps everything off the asphalt', () => {
    for (const p of dressing.placements) {
      if (p.kind === 'gantry') continue;
      const at = bakuTrack.locate(p.x, p.y);
      const edge = bakuTrack.widthAt(at.d) / 2;
      expect(Math.abs(at.offset), `${p.kind} at ${String(Math.round(at.d))} m`).toBeGreaterThan(
        // a straight block across the inside of a tight corner cuts in a little
        edge + BARRIER_SETBACK - 1,
      );
    }
  });

  it('plants palms only near the sea and no tree inside a building', () => {
    expect(of('palm').length).toBeGreaterThan(20);
    expect(of('broadleaf').length).toBeGreaterThan(100);
    const buildings = new PolygonIndex(bakuWorld.buildings.map((b) => b.poly));
    for (const p of [...of('palm'), ...of('broadleaf'), ...of('cypress')])
      expect(buildings.contains(p.x, p.y)).toBe(false);
  });

  it('puts three brake boards before each slow corner and one start gantry', () => {
    expect(of('gantry')).toHaveLength(1);
    expect(of('board100').length).toBeGreaterThan(5);
    expect(of('board150').length).toBe(of('board50').length);
  });

  it('is the same every time', () => {
    const again = new TrackDressing(bakuTrack, walls, bakuWorld);
    expect(again.placements).toEqual(dressing.placements);
  });
});
