import { describe, expect, it } from 'vitest';
import { formatLapTime, LapTimer } from '@/race/LapTimer';

const LENGTH = 6000;
const SECTORS = [2000, 4000];

/** Drive at a constant speed from a lap distance for some seconds, feeding the timer every tick. */
function drive(
  timer: LapTimer,
  from: number,
  speed: number,
  seconds: number,
  hz: number,
  t0 = 0,
): number {
  const ticks = Math.round(seconds * hz);
  for (let i = 0; i <= ticks; i++)
    timer.update((((from + (speed * i) / hz) % LENGTH) + LENGTH) % LENGTH, t0 + i / hz);
  return t0 + ticks / hz;
}

describe('LapTimer', () => {
  it('starts timing at the first crossing of the line and times a lap', () => {
    const timer = new LapTimer(LENGTH, SECTORS);
    drive(timer, 5900, 60, 10, 120);
    expect(timer.times.laps).toBe(0);
    expect(timer.times.current).toBeCloseTo(10 - 100 / 60, 3);
    drive(timer, 5900 + 600, 60, 100, 120, 10);
    const t = timer.times;
    expect(t.laps).toBe(1);
    expect(t.last).toBeCloseTo(100, 3);
    expect(t.best).toBeCloseTo(100, 3);
    expect(t.bestSectors.map((s) => Math.round((s ?? 0) * 100) / 100)).toEqual([
      33.33, 33.33, 33.33,
    ]);
  });

  it('gives the same lap time at any tick rate', () => {
    const times = [30, 120, 240].map((hz) => {
      const timer = new LapTimer(LENGTH, SECTORS);
      drive(timer, 5950, 73.7, 200, hz);
      return timer.times.last ?? 0;
    });
    expect(times[0]).toBeCloseTo(LENGTH / 73.7, 4);
    expect(times[1]).toBeCloseTo(times[0] ?? 0, 4);
    expect(times[2]).toBeCloseTo(times[0] ?? 0, 4);
  });

  it('does not count a lap when the car turns round and recrosses the line', () => {
    const timer = new LapTimer(LENGTH, SECTORS);
    let t = drive(timer, 5950, 50, 3, 120); // over the line, now at 100 m
    t = drive(timer, 100, -50, 4, 120, t); // back across it the wrong way
    drive(timer, 5900, 50, 4, 120, t); // and over it again
    expect(timer.times.laps).toBe(0);
    expect(timer.times.last).toBeNull();
  });

  it('keeps the best lap and best sectors', () => {
    const timer = new LapTimer(LENGTH, SECTORS);
    let t = drive(timer, 5990, 50, 0.4, 120);
    t = drive(timer, 10, 50, 120, 120, t); // 120 s lap
    drive(timer, 10, 60, 100, 120, t); // 100 s lap
    expect(timer.times.laps).toBe(2);
    expect(timer.times.last).toBeCloseTo(100, 1);
    expect(timer.times.best).toBeCloseTo(100, 1);
  });
});

describe('formatLapTime', () => {
  it('formats minutes, seconds and thousandths', () => {
    expect(formatLapTime(83.4567)).toBe('1:23.457');
    expect(formatLapTime(9.5)).toBe('0:09.500');
    expect(formatLapTime(null)).toBe('-:--.---');
  });
});
