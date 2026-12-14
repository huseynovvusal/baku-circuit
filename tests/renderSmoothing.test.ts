import { describe, expect, it } from 'vitest';
import { FixedLoop } from '@/core/FixedLoop';
import { angleCount } from '@/render/BakedSprite';
import { blendPose, emptyPose, type CarPose } from '@/render/CarLayer';

const pose = (x: number, y: number, heading: number, lapDistance = 0): CarPose => ({
  x,
  y,
  heading,
  roll: 0,
  pitch: 0,
  lapDistance,
});

describe('FixedLoop.alpha', () => {
  it('says how far the clock is past the latest step', () => {
    const loop = new FixedLoop(0.01);
    expect(loop.advance(0.025)).toBe(2);
    expect(loop.alpha).toBeCloseTo(0.5);
    expect(loop.advance(0.004)).toBe(0);
    expect(loop.alpha).toBeCloseTo(0.9);
  });

  it('moves the drawn time on by the frame time, however the steps fall', () => {
    // 60 Hz frames with a little jitter against 120 Hz steps: steps per frame swing between 1 and 3,
    // but steps + alpha (the time that is drawn) moves on by the frame time every frame
    const loop = new FixedLoop(1 / 120);
    let steps = 0;
    let shown = 0;
    for (let i = 0; i < 120; i++) {
      const dt = 1 / 60 + (i % 2 === 0 ? 0.0004 : -0.0004);
      steps += loop.advance(dt);
      const now = steps + loop.alpha;
      if (i > 0) expect((now - shown) / 120).toBeCloseTo(dt, 6);
      shown = now;
    }
  });
});

describe('blendPose', () => {
  it('lerps position and turns the short way round', () => {
    const out = blendPose(pose(0, 0, Math.PI - 0.1), pose(1, 2, -Math.PI + 0.1), 0.5, emptyPose());
    expect(out.x).toBeCloseTo(0.5);
    expect(out.y).toBeCloseTo(1);
    expect(Math.abs(Math.cos(out.heading) + 1)).toBeLessThan(1e-9);
  });

  it('shows the latest step at alpha 1 and does not slide a car that was put somewhere', () => {
    expect(blendPose(pose(0, 0, 0), pose(1, 0, 0.2), 1, emptyPose()).heading).toBe(0.2);
    expect(blendPose(pose(0, 0, 0), pose(50, 0, 0), 0.3, emptyPose()).x).toBe(50);
  });

  it('does not blend lap distance across the finish line', () => {
    expect(blendPose(pose(0, 0, 0, 5990), pose(0.5, 0, 0, 2), 0.5, emptyPose()).lapDistance).toBe(
      2,
    );
    expect(blendPose(pose(0, 0, 0, 100), pose(0.5, 0, 0, 101), 0.5, emptyPose()).lapDistance).toBe(
      100.5,
    );
  });
});

describe('angleCount', () => {
  it('keeps what was asked for small sprites', () => {
    expect(angleCount(64, 20, 2000)).toBe(64);
  });

  it('gives big sprites more angles, within the memory budget', () => {
    const n = angleCount(64, 74, 10_000);
    expect(n).toBeGreaterThan(64);
    expect((2 * Math.PI * 74) / n).toBeLessThanOrEqual(4.01);
    expect(angleCount(16, 260, 113_000)).toBe(16);
    expect(angleCount(16, 500, 10)).toBe(128);
  });
});
