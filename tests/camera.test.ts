import { describe, expect, it } from 'vitest';
import { boundsOf, Camera } from '@/render/camera';
import { parseView } from '@/render/viewQuery';

describe('boundsOf', () => {
  it('finds the extremes', () => {
    expect(
      boundsOf([
        [3, -2],
        [-1, 5],
        [0, 0],
      ]),
    ).toEqual({ minX: -1, minY: -2, maxX: 3, maxY: 5 });
  });

  it('throws on an empty list', () => {
    expect(() => boundsOf([])).toThrow(RangeError);
  });
});

describe('Camera', () => {
  it('fit centres the bounds and keeps them inside the margin', () => {
    const cam = new Camera();
    const b = { minX: 0, minY: 0, maxX: 2000, maxY: 500 };
    cam.fit(b, 1000, 800, 0.1);
    expect([cam.x, cam.y]).toEqual([1000, 250]);
    expect(cam.zoom).toBeCloseTo(0.4);
    expect(cam.toScreen(0, 0, 1000, 800)[0]).toBeCloseTo(100);
    expect(cam.toScreen(2000, 500, 1000, 800)[0]).toBeCloseTo(900);
  });

  it('pan moves the world under the cursor by the same pixels', () => {
    const cam = new Camera();
    cam.setZoom(2);
    const before = cam.toScreen(10, 10, 100, 100);
    cam.pan(30, -8);
    const after = cam.toScreen(10, 10, 100, 100);
    expect(after[0] - before[0]).toBeCloseTo(30);
    expect(after[1] - before[1]).toBeCloseTo(-8);
  });

  it('clamps zoom', () => {
    const cam = new Camera();
    cam.setZoom(1000);
    expect(cam.zoom).toBe(8);
    cam.setZoom(0);
    expect(cam.zoom).toBe(0.05);
  });
});

describe('parseView', () => {
  it('reads x, y and zoom', () => {
    expect(parseView('?x=-480&y=30.5&zoom=2')).toEqual({ x: -480, y: 30.5, zoom: 2 });
  });

  it('ignores missing, empty, non-numeric and non-positive zoom values', () => {
    expect(parseView('')).toEqual({});
    expect(parseView('?x=&y=abc&zoom=0')).toEqual({});
  });
});
