import { describe, expect, it } from 'vitest';
import { FixedLoop } from '@/core/FixedLoop';
import { gearAt } from '@/ui/Hud';

describe('FixedLoop', () => {
  it('runs as many steps as the time that passed, whatever the frame rate', () => {
    for (const fps of [30, 60, 144]) {
      const loop = new FixedLoop(1 / 120);
      let steps = 0;
      for (let i = 0; i < fps; i++) steps += loop.advance(1 / fps);
      expect(Math.abs(steps - 120)).toBeLessThanOrEqual(1);
    }
  });

  it('drops a long stall instead of catching up', () => {
    const loop = new FixedLoop(1 / 120, 12);
    expect(loop.advance(2)).toBe(12);
    expect(loop.advance(0)).toBe(0);
  });
});

describe('gearAt', () => {
  it('goes from neutral through eight gears, and shows reverse', () => {
    expect(gearAt(0, false)).toBe('N');
    expect(gearAt(60, false)).toBe('1');
    expect(gearAt(200, false)).toBe('4');
    expect(gearAt(340, false)).toBe('8');
    expect(gearAt(20, true)).toBe('R');
  });
});
