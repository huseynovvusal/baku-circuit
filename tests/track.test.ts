import { describe, expect, it } from 'vitest';
import { bakuTrack, bakuWorld } from '@/world/baku';
import { Track } from '@/world/track';

describe('Track', () => {
  it('measures a closed square', () => {
    expect(
      Track.measure([
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ]),
    ).toBe(40);
  });

  it('wraps pointAt around the lap', () => {
    const t = bakuTrack;
    expect(t.pointAt(t.length + 1)).toEqual(t.pointAt(1));
  });
});

describe('Baku City Circuit data', () => {
  it('is within 2% of the official 6003 m', () => {
    expect(Math.abs(bakuTrack.length - 6003) / 6003).toBeLessThan(0.02);
  });

  it('runs anticlockwise', () => {
    expect(bakuTrack.signedArea()).toBeLessThan(0);
  });

  it('opens with three lefts and a right (T1-T4)', () => {
    expect(bakuTrack.corners.slice(0, 4).map((c) => c.dir)).toEqual(['L', 'L', 'L', 'R']);
  });
});

describe('Baku world data', () => {
  it('has one closed sea polygon that covers the bay south-east of the start line', () => {
    expect(bakuWorld.sea).toHaveLength(1);
    const xs = bakuWorld.sea.flat().map((p) => p[0]);
    const ys = bakuWorld.sea.flat().map((p) => p[1]);
    expect(Math.max(...xs)).toBeGreaterThan(1500);
    expect(Math.max(...ys)).toBeGreaterThan(1500);
  });
});
