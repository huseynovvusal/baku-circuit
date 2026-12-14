import { describe, expect, it } from 'vitest';
import { DRIVERS, driverCode, driverFor } from '@/race/drivers';
import {
  compoundLetter,
  formatGap,
  formatSplit,
  gearAt,
  revShare,
  sectorColour,
  shiftLightsLit,
  teamColour,
} from '@/ui/format';
import type { ResultRow } from '@/race/classification';
import { classificationOrder } from '@/ui/Hud';
import { RaceBoard } from '@/ui/RaceBoard';

describe('driver roster', () => {
  it('has twenty drivers with unique three-letter codes and numbers', () => {
    expect(DRIVERS).toHaveLength(20);
    expect(new Set(DRIVERS.map((d) => d.code)).size).toBe(20);
    expect(new Set(DRIVERS.map((d) => d.number)).size).toBe(20);
    for (const d of DRIVERS) expect([...d.code]).toHaveLength(3);
  });

  it('makes codes with Azerbaijani capitals', () => {
    expect(driverCode('İsmayılov')).toBe('İSM');
    expect(driverCode('ismayılov')).toBe('İSM');
    expect(driverCode('Nəbizadə')).toBe('NƏB');
  });

  it('finds the driver by livery place, wrapping past the roster', () => {
    expect(driverFor(0).code).toBe('LƏK');
    expect(driverFor(10).code).toBe('HƏM');
    expect(driverFor(21)).toBe(DRIVERS[1]);
    expect(driverFor(-1)).toBe(DRIVERS[19]);
  });

  it('gives every name Azerbaijani letters only', () => {
    // the Azerbaijani Latin alphabet (no W)
    const letters = /^[ABCÇDEƏFGĞHXIİJKQLMNOÖPRSŞTUÜVYZ][abcçdeəfgğhxıijkqlmnoöprsştuüvyz]+$/u;
    for (const d of DRIVERS) {
      expect(d.first).toMatch(letters);
      expect(d.last).toMatch(letters);
    }
  });
});

describe('timing formats', () => {
  it('formats splits and gaps', () => {
    expect(formatSplit(23.4567)).toBe('23.457');
    expect(formatSplit(3.2)).toBe('3.200');
    expect(formatSplit(83.4567)).toBe('1:23.457');
    expect(formatSplit(60.0004)).toBe('1:00.000');
    expect(formatGap(1.2344, 0)).toBe('+1.234');
    expect(formatGap(-0.01, 0)).toBe('+0.000');
    expect(formatGap(null, 0)).toBe('');
    expect(formatGap(80, 1)).toBe('+1 DÖV');
    expect(formatGap(null, 2)).toBe('+2 DÖV');
  });

  it('colours a time purple, green or yellow', () => {
    expect(sectorColour(30, 30, 30)).toBe('purple');
    expect(sectorColour(30, 30, null)).toBe('purple');
    expect(sectorColour(30, 30, 29.5)).toBe('green');
    expect(sectorColour(31, 30, 29.5)).toBe('yellow');
  });

  it('names compounds and picks a visible team colour', () => {
    expect([0, 1, 2].map(compoundLetter)).toEqual(['S', 'M', 'H']);
    // Xəzər: bright enough as it is; Naftalan: near-black body, its orange trim stands for it
    expect(teamColour(0x10889a, 0xa8ead8)).toBe(0x10889a);
    expect(teamColour(0x17161b, 0xd4692c)).toBe(0xd4692c);
    // Alov: the dark maroon is brightened (same hue) so its stripe reads on the tower
    expect(teamColour(0x9a1b2f, 0xff7a1a)).toBe(0xc8233d);
  });
});

describe('gears and shift lights', () => {
  it('keeps the gear table', () => {
    expect(gearAt(0, false)).toBe('N');
    expect(gearAt(200, false)).toBe('4');
    expect(gearAt(20, true)).toBe('R');
  });

  it('revs within a gear and lights the shift lights near the top', () => {
    expect(revShare(84)).toBeGreaterThan(0.95);
    expect(revShare(90)).toBeLessThan(0.75);
    expect(shiftLightsLit(0.5, 15)).toBe(0);
    expect(shiftLightsLit(0.9, 15)).toBe(8);
    expect(shiftLightsLit(1, 15)).toBe(15);
  });
});

describe('RaceBoard', () => {
  const L = 6000;
  /** Cars at constant speeds from given lap distances, observed at 60 Hz. */
  function run(board: RaceBoard, starts: number[], speeds: number[], seconds: number): void {
    for (let i = 0; i <= seconds * 60; i++) {
      const t = i / 60;
      board.observe(
        starts.map((d, id) => ({ id, lapDistance: (((d + (speeds[id] ?? 0) * t) % L) + L) % L })),
        t,
      );
    }
  }

  it('orders the field and measures gaps at the same timing line', () => {
    const board = new RaceBoard(L);
    // car 1 starts 50 m behind car 0 at the same speed: 1 s behind; car 2 is 100 m behind car 1
    run(board, [5990, 5940, 5840], [50, 50, 50], 20);
    const s = board.standings();
    expect(s.map((r) => r.id)).toEqual([0, 1, 2]);
    expect(s[0]?.gap).toBe(0);
    expect(s[1]?.gap).toBeCloseTo(1, 2);
    expect(s[2]?.gap).toBeCloseTo(3, 2);
    expect(s[2]?.interval).toBeCloseTo(2, 2);
    expect(board.leaderLap()).toBe(1);
  });

  it('times laps and sectors and keeps the fastest lap of the session', () => {
    const board = new RaceBoard(L);
    run(board, [5990, 5900], [60, 50], 230);
    expect(board.fastestId).toBe(0);
    expect(board.fastestLap).toBeCloseTo(100, 2);
    expect(board.fieldBestLap(0)).toBeCloseTo(120, 2);
    expect(board.fieldBestSector(0, 0)).toBeCloseTo(40, 2);
    expect(board.fieldBestSector(0, 1)).toBeCloseTo(100 / 3, 2);
    expect(board.leaderLap()).toBe(3);
  });

  it('shows a lapped car as laps down', () => {
    const board = new RaceBoard(L);
    run(board, [10, 0], [100, 40], 120);
    const back = board.standings()[1];
    expect(back?.lapsDown).toBe(1);
    expect(formatGap(back?.gap ?? null, back?.lapsDown ?? 0)).toBe('+1 DÖV');
  });
});

describe('classificationOrder', () => {
  const row = (
    position: number,
    carId: number,
    gap: ResultRow['gap'],
    status: ResultRow['status'],
  ): ResultRow => ({
    position,
    carId,
    laps: 3,
    time: null,
    gap,
    penalty: 0,
    status,
    classified: status !== 'dnf',
    points: 0,
    bestLap: null,
  });

  it('freezes the tower to the result order with gaps to the winner', () => {
    const order = classificationOrder([
      row(1, 7, { kind: 'winner' }, 'finished'),
      row(2, 3, { kind: 'time', seconds: 4.2 }, 'finished'),
      row(3, 5, { kind: 'laps', laps: 1 }, 'running'),
      row(4, 0, { kind: 'laps', laps: 2 }, 'dnf'),
    ]);
    expect(order.map((s) => s.id)).toEqual([7, 3, 5, 0]);
    expect(order.map((s) => s.gap)).toEqual([0, 4.2, null, null]);
    expect(order.map((s) => s.lapsDown)).toEqual([0, 0, 1, 2]);
    expect(order.map((s) => s.finished)).toEqual([true, true, false, false]);
    expect(order.map((s) => s.out)).toEqual([false, false, false, true]);
  });
});
