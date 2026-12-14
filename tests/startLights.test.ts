import { describe, expect, it } from 'vitest';
import { HOLD_MAX, HOLD_MIN, StartLights } from '@/race/StartLights';

const DT = 1 / 120;

describe('StartLights', () => {
  it('turns one light on per second and holds the grid until lights out', () => {
    const s = new StartLights(42, DT);
    expect(s.onTicks).toEqual([120, 240, 360, 480, 600]);
    expect(s.litAt(0)).toBe(0);
    expect(s.litAt(119)).toBe(0);
    expect(s.litAt(120)).toBe(1);
    expect(s.litAt(599)).toBe(4);
    expect(s.litAt(600)).toBe(5);
    expect(s.holding(s.lightsOutTick - 1)).toBe(true);
    expect(s.litAt(s.lightsOutTick - 1)).toBe(5);
    expect(s.holding(s.lightsOutTick)).toBe(false);
    expect(s.stateAt(s.lightsOutTick)).toEqual({
      phase: 'go',
      lit: 0,
      lightsOutTick: s.lightsOutTick,
    });
  });

  it('holds between 0.2 and 3 s after the fifth light', () => {
    for (let seed = 0; seed < 200; seed++) {
      const s = new StartLights(seed, DT);
      const held = (s.lightsOutTick - 600) * DT;
      expect(s.hold).toBeGreaterThanOrEqual(HOLD_MIN);
      expect(s.hold).toBeLessThanOrEqual(HOLD_MAX);
      expect(held).toBeGreaterThanOrEqual(HOLD_MIN - DT / 2);
      expect(held).toBeLessThanOrEqual(HOLD_MAX + DT / 2);
    }
  });

  it('is the same for the same seed and differs between seeds', () => {
    expect(new StartLights(7, DT).lightsOutTick).toBe(new StartLights(7, DT).lightsOutTick);
    const outs = new Set(
      Array.from({ length: 20 }, (_, i) => new StartLights(i, DT).lightsOutTick),
    );
    expect(outs.size).toBeGreaterThan(10);
  });

  it('reports each light and the lights out exactly once, tick by tick', () => {
    const s = new StartLights(3, DT);
    const seen = [];
    for (let t = 0; t < s.lightsOutTick + 50; t += 7) seen.push(...s.eventsIn(t, t + 7));
    expect(seen.map((e) => (e.type === 'lightOn' ? e.light : 'out'))).toEqual([
      1,
      2,
      3,
      4,
      5,
      'out',
    ]);
    expect(seen.at(-1)).toEqual({ type: 'lightsOut', tick: s.lightsOutTick });
  });
});
