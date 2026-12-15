import { describe, expect, it } from 'vitest';
import { edgeField } from '@/render/ground/edgeField';
import { tileAction, tilesAlong } from '@/render/GroundRenderer';
import { groundColour, paintShows, type GroundPixel } from '@/render/GroundTexture';
import { bakuTrack, bakuWorld } from '@/world/baku';
import { cornerSpans, lapDelta, racingLine } from '@/world/ground/corners';
import { numberCells, numberColumns } from '@/world/ground/glyphs';
import { GRID_SLOTS, kerbIntervals } from '@/world/ground/trackPaint';
import { TrackFrame } from '@/world/ground/trackGeometry';
import { GroundPlan, GROUND_PX_PER_M, Paint, ShapeLayer, Surface } from '@/world/GroundPlan';

const plan = new GroundPlan(bakuWorld, bakuTrack);

describe('GroundPlan', () => {
  it('paints at full detail', () => {
    expect(GROUND_PX_PER_M).toBe(16);
  });

  it('has every surface and paint the circuit needs', () => {
    for (const s of [Surface.Sea, Surface.Grass, Surface.Street, Surface.Pit, Surface.Track])
      expect(plan.surfaces[s]?.shapes.length ?? 0).toBeGreaterThan(0);
    for (const p of [
      Paint.Patch,
      Paint.LaneFade,
      Paint.StreetDash,
      Paint.Zebra,
      Paint.Manhole,
      Paint.RunGreen,
      Paint.RunWhite,
      Paint.RunRed,
      Paint.Line,
      Paint.Chequer,
      Paint.KerbRed,
      Paint.KerbWhite,
    ])
      expect(plan.paints[p]?.shapes.length ?? 0, `paint ${String(p)}`).toBeGreaterThan(0);
    expect(plan.rubberLayer.shapes.length).toBeGreaterThan(0);
  });

  it('finds shapes near a point through the grid index', () => {
    const [x, y] = bakuTrack.pointAt(0);
    const px = x * GROUND_PX_PER_M;
    const py = y * GROUND_PX_PER_M;
    const near = plan.paints[Paint.Chequer]?.query(px - 300, py - 300, px + 300, py + 300) ?? [];
    expect(near.length).toBeGreaterThan(10);
    const far = plan.paints[Paint.Chequer]?.query(px + 1e5, py, px + 1e5 + 10, py + 10) ?? [];
    expect(far).toHaveLength(0);
  });

  it('returns each shape once from a query across grid cells', () => {
    const layer = new ShapeLayer();
    const shape = {
      pts: new Float32Array([0, 0, 3000, 3000]),
      stroke: 4,
      butt: false,
      weight: 255,
      x0: -3,
      y0: -3,
      x1: 3003,
      y1: 3003,
    };
    layer.add(shape);
    expect(layer.query(-10, -10, 4000, 4000)).toEqual([shape]);
  });
});

describe('corners and kerbs', () => {
  const spans = cornerSpans(bakuTrack);

  it('spans every corner around its apex', () => {
    expect(spans).toHaveLength(bakuTrack.corners.length);
    for (const c of spans) {
      expect(c.from).toBeLessThan(c.at);
      expect(c.to).toBeGreaterThan(c.at);
      expect(c.to - c.from).toBeLessThan(220);
    }
    expect(spans[0]?.side).toBe(-1); // T1 is a left-hander
  });

  it('keeps the racing line on the asphalt', () => {
    const line = racingLine(bakuTrack, spans);
    line.forEach((o, i) => {
      expect(Math.abs(o)).toBeLessThanOrEqual(bakuTrack.widthAt(i * bakuTrack.step) / 2);
    });
    // at the T1 apex the line is on the inside (left)
    const t1 = spans[0];
    if (!t1) throw new Error('no T1');
    expect(line[Math.round(t1.at / bakuTrack.step)] ?? 0).toBeLessThan(-3);
  });

  it('puts a kerb on the inside of every corner and joins overlapping ones', () => {
    const [left, right] = kerbIntervals(spans);
    for (const c of spans.filter((s) => s.angle >= 12)) {
      const side = c.side === -1 ? left : right;
      expect(side.some((iv) => iv.from <= c.at && iv.to >= c.at)).toBe(true);
    }
    for (const side of [left, right])
      for (let i = 1; i < side.length; i++)
        expect(side[i]?.from ?? 0).toBeGreaterThan(side[i - 1]?.to ?? 0);
  });

  it('leaves out the outside kerb where run-off is painted', () => {
    const t1 = spans.filter((c) => c.number === 1);
    const [, rightWith] = kerbIntervals(t1);
    const [, rightWithout] = kerbIntervals(t1, t1);
    expect(rightWith.length).toBeGreaterThan(0);
    expect(rightWithout).toHaveLength(0);
  });

  it('measures signed distances round the lap', () => {
    expect(lapDelta(10, 20, 100)).toBe(10);
    expect(lapDelta(95, 5, 100)).toBe(10);
    expect(lapDelta(5, 95, 100)).toBe(-10);
  });
});

describe('track frame', () => {
  it('turns smoothly between samples', () => {
    const f = new TrackFrame(bakuTrack);
    // in a tight corner, points 7 m off the line move evenly as d moves in small steps
    const t1 = bakuTrack.corners[0]?.at ?? 0;
    let worst = 0;
    let prev = f.beside(t1 - 8, 7);
    for (let d = t1 - 7.75; d < t1 + 8; d += 0.25) {
      const p = f.beside(d, 7);
      worst = Math.max(worst, Math.hypot(p[0] - prev[0], p[1] - prev[1]));
      prev = p;
    }
    expect(worst).toBeLessThan(0.45);
  });
});

describe('glyphs', () => {
  it('writes grid numbers 1 to 20', () => {
    expect(numberColumns(7)).toBe(3);
    expect(numberColumns(20)).toBe(7);
    expect(numberCells(1)).toHaveLength(8);
    expect(numberCells(8)).toHaveLength(13);
    expect(Math.max(...numberCells(20).map((c) => c.col))).toBe(6);
    expect(GRID_SLOTS).toBe(20);
  });
});

describe('edge field', () => {
  it('measures distance to the nearest other surface', () => {
    const n = 12;
    const kinds = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 6; x < n; x++) kinds[y * n + x] = 5;
    const dist = new Uint8Array(n * n);
    const next = new Uint8Array(n * n);
    edgeField(kinds, n, 8, dist, next);
    const at = (x: number, y: number): [number, number] => [
      dist[y * n + x] ?? -1,
      next[y * n + x] ?? -1,
    ];
    expect(at(5, 5)).toEqual([1, 5]);
    expect(at(6, 5)).toEqual([1, 0]);
    expect(at(3, 5)).toEqual([3, 5]);
    expect(at(9, 5)).toEqual([4, 0]);
  });
});

describe('ground texture', () => {
  const pixel = (over: Partial<GroundPixel>): GroundPixel => ({
    surface: Surface.Track,
    paint: Paint.None,
    rubber: 0,
    dist: 8,
    next: Surface.Track,
    paintEdge: false,
    ...over,
  });

  it('keeps street markings off the track and track paint off the street', () => {
    expect(paintShows(Paint.StreetDash, Surface.Track)).toBe(false);
    expect(paintShows(Paint.StreetDash, Surface.Street)).toBe(true);
    expect(paintShows(Paint.KerbRed, Surface.Street)).toBe(false);
    expect(paintShows(Paint.Line, Surface.Pit)).toBe(true);
    expect(paintShows(Paint.Manhole, Surface.Promenade)).toBe(true);
  });

  it('is a pure function of the pixel', () => {
    const p = pixel({ rubber: 90 });
    expect(groundColour(p, 123, 456)).toBe(groundColour(p, 123, 456));
  });

  it('darkens asphalt with rubber', () => {
    const lum = (c: number): number => ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255);
    let clean = 0;
    let rubbered = 0;
    for (let x = 0; x < 200; x++) {
      clean += lum(groundColour(pixel({}), x, 7));
      rubbered += lum(groundColour(pixel({ rubber: 200 }), x, 7));
    }
    expect(rubbered).toBeLessThan(clean * 0.85);
  });

  it('outlines the upper of two surfaces with one darker pixel', () => {
    const lum = (c: number): number => ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255);
    const edge = groundColour(pixel({ dist: 1, next: Surface.Paving }), 10, 10);
    const inside = groundColour(pixel({}), 10, 10);
    expect(lum(edge)).toBeLessThan(lum(inside) - 40);
    // the pavement side of the same edge is a light kerb stone, not an outline
    const kerb = groundColour(
      pixel({ surface: Surface.Paving, dist: 1, next: Surface.Track }),
      10,
      10,
    );
    expect(lum(kerb)).toBeGreaterThan(lum(inside));
  });
});

describe('ground tiles on screen', () => {
  it('never leaves a hole: past the budget a missing tile gets a coarse stand-in', () => {
    for (const have of ['none', 'coarse', 'full'] as const)
      for (const may of [true, false]) expect(tileAction(have, may)).not.toBe('skip');
    expect(tileAction('none', false)).toBe('coarse');
    expect(tileAction('coarse', false)).toBe('draw');
  });

  it('builds missing and coarse tiles in full while the budget lasts', () => {
    expect(tileAction('none', true)).toBe('build');
    expect(tileAction('coarse', true)).toBe('build');
    expect(tileAction('full', true)).toBe('draw');
    expect(tileAction('full', false)).toBe('draw');
  });

  it('lists the tiles along a route nearest first, each once', () => {
    // two points 4 m apart in the middle of tile (0, 0); 8 m tiles
    const near = tilesAlong([4, 4, 4.5, 4], 1);
    expect(near).toHaveLength(1);
    const wide = tilesAlong([4, 4], 9);
    // 9 m from the tile centre reaches the 8 neighbours, not the tiles two away (12 m)
    expect(wide).toHaveLength(9);
    expect(new Set(wide).size).toBe(wide.length);
    const route = tilesAlong([4, 4, 100, 4], 2);
    expect(route[0]).toBe(near[0]);
    expect(route).toHaveLength(2);
  });
});
