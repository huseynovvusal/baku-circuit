import { describe, expect, it } from 'vitest';
import { POINTS, SPRINT_POINTS } from '@/race/classification';
import { LapTimer } from '@/race/LapTimer';
import { KEYBOARD } from '@/ui/ControlsHelp';
import type { PenaltyReason } from '@/race/RaceControl';
import { PENALTY_TEXT, penaltyLines, penaltyNotice } from '@/ui/penalties';
import { engineerPenalty } from '@/ui/radio';
import { RaceBoard } from '@/ui/RaceBoard';
import { sessionModeLines, sessionRadioLines, type SessionRadioContext } from '@/ui/sessionRadio';
import { towerGapText, type TowerStanding } from '@/ui/TimingTower';
import { isSprint, raceTitles, sessionTitles } from '@/ui/titles';

const REASONS: readonly PenaltyReason[] = [
  'jumpStart',
  'trackLimits',
  'stewards',
  'pitSpeeding',
  'pitExitLine',
  'yellowFlag',
  'safetyCar',
  'compoundRule',
  'formationPass',
];

function standing(over: Partial<TowerStanding>): TowerStanding {
  return {
    id: 1,
    position: 2,
    gap: 3.25,
    interval: 1.5,
    lapsDown: 0,
    lapsDownAhead: 0,
    ...over,
  };
}

describe('tower gap text', () => {
  it('shows PİT for a car in the pit lane, not its stale gap', () => {
    expect(towerGapText(standing({ pit: true }), false, false)).toBe('PİT');
    expect(towerGapText(standing({ pit: true, position: 1 }), true, false)).toBe('PİT');
    // once the race is over the classification gap counts again
    expect(towerGapText(standing({ pit: true }), false, true)).toBe('+3.250');
  });

  it('names the leader, the winner and a retired car', () => {
    expect(towerGapText(standing({ position: 1, gap: 0 }), false, false)).toBe('LİDER');
    expect(towerGapText(standing({ position: 1, gap: 0 }), true, true)).toBe('QALİB');
    expect(towerGapText(standing({ out: true, pit: true }), false, false)).toBe('ÇIXDI');
  });

  it('shows the interval or the gap, laps down, and nothing before a common timing line', () => {
    expect(towerGapText(standing({}), true, false)).toBe('+1.500');
    expect(towerGapText(standing({}), false, false)).toBe('+3.250');
    expect(towerGapText(standing({ lapsDown: 1, lapsDownAhead: 0 }), false, false)).toBe('+1 DÖV');
    expect(towerGapText(standing({ lapsDown: 1, lapsDownAhead: 0 }), true, false)).toBe('+1.500');
    expect(towerGapText(standing({ gap: null, interval: null }), false, false)).toBe('');
    // the final gap is always to the winner, never the interval
    expect(towerGapText(standing({}), true, true)).toBe('+3.250');
  });
});

describe('RaceBoard gaps', () => {
  const L = 6000;
  function run(
    board: RaceBoard,
    starts: number[],
    speeds: number[],
    from: number,
    to: number,
  ): void {
    for (let i = Math.round(from * 60); i <= Math.round(to * 60); i++) {
      const t = i / 60;
      board.observe(
        starts.map((d, id) => ({ id, lapDistance: (((d + (speeds[id] ?? 0) * t) % L) + L) % L })),
        t,
      );
    }
  }

  it('gives no gap on a standing grid and none until both cars crossed the same line', () => {
    const board = new RaceBoard(L);
    run(board, [5990, 5900], [0, 0], 0, 5);
    expect(board.standings().map((s) => s.gap)).toEqual([0, null]);
    // car 0 is already past the line at 5950; car 1 first reaches a line car 0 crossed at 6000 m
    const moving = new RaceBoard(L);
    run(moving, [5990, 5900], [50, 50], 0, 1.9);
    expect(moving.standings()[1]?.gap).toBeNull();
    run(moving, [5990, 5900], [50, 50], 1.95, 2.5);
    expect(moving.standings()[1]?.gap).toBeCloseTo(1.8, 2);
  });

  it('times the cars behind from the first line after a standing start', () => {
    const board = new RaceBoard(L);
    const at = (t: number, d: number): number => d + 50 * Math.max(0, t - 2);
    // a standing grid for 2 s, then the lights: car 1 stands 90 m behind car 0
    for (let i = 0; i <= 60 * 5; i++) {
      const t = i / 60;
      board.observe(
        [
          { id: 0, lapDistance: at(t, 5990) % L },
          { id: 1, lapDistance: at(t, 5900) % L },
        ],
        t,
      );
      // nothing before car 1 reaches its first line at 5950 m (t = 3)
      if (t < 2.99) expect(board.standings()[1]?.gap).toBeNull();
      // from there: the time since car 0 moved off, never a made-up +0.000
      if (t > 3.01 && t < 3.99) expect(board.standings()[1]?.gap).toBeCloseTo(1, 1);
    }
    // at the start line both crossed for real: the 90 m at 50 m/s
    expect(board.standings()[1]?.gap).toBeCloseTo(1.8, 2);
    expect(board.standings()[1]?.interval).toBeCloseTo(1.8, 2);
  });

  it('never reads a car that stopped as level with the leader', () => {
    const board = new RaceBoard(L);
    run(board, [100, 50], [50, 50], 0, 10);
    expect(board.standings()[1]?.gap).toBeCloseTo(1, 2);
    // car 1 stops (its box): its gap stays at the last common line, the tower shows PİT instead
    for (let i = 601; i <= 1200; i++) {
      const t = i / 60;
      board.observe(
        [
          { id: 0, lapDistance: (100 + 50 * t) % L },
          { id: 1, lapDistance: 550 },
        ],
        t,
      );
    }
    const gap = board.standings()[1]?.gap ?? 0;
    expect(gap).toBeGreaterThan(0.5);
  });
});

describe('penalty text', () => {
  it('has Azerbaijani words for every reason race control gives', () => {
    for (const r of REASONS) {
      expect(PENALTY_TEXT[r].length).toBeGreaterThan(3);
      expect(engineerPenalty(r, 5)).toContain('5 saniyə');
    }
    expect(new Set(REASONS.map((r) => PENALTY_TEXT[r])).size).toBe(REASONS.length);
  });

  it('announces one penalty with its reason', () => {
    expect(penaltyNotice('LƏK', 5, 'pitExitLine')).toBe('LƏK · 5 SAN. CƏRİMƏ · PİT ÇIXIŞ XƏTTİ');
    expect(penaltyNotice('NUR', 10, 'safetyCar')).toBe(
      'NUR · 10 SAN. CƏRİMƏ · SC / VSC ALTINDA ÖTMƏ',
    );
  });

  it('sums each car under the results, in finishing order, repeats counted', () => {
    const code = (id: number): string => ['AAA', 'BBB', 'CCC'][id] ?? '?';
    const lines = penaltyLines(
      [
        { carId: 2, seconds: 5, reason: 'trackLimits', tick: 10 },
        { carId: 0, seconds: 5, reason: 'yellowFlag', tick: 20 },
        { carId: 2, seconds: 5, reason: 'trackLimits', tick: 30 },
        { carId: 2, seconds: 10, reason: 'safetyCar', tick: 40 },
      ],
      [2, 1, 0],
      code,
    );
    expect(lines).toEqual([
      'CCC · +20 S · TREK LİMİTİ ×2, SC / VSC ALTINDA ÖTMƏ',
      'AAA · +5 S · SARI BAYRAQDA ÖTMƏ',
    ]);
  });
});

describe('titles', () => {
  it('tells a sprint by its points table', () => {
    expect(isSprint(SPRINT_POINTS)).toBe(true);
    expect(isSprint(POINTS)).toBe(false);
    expect(isSprint(undefined)).toBe(false);
    expect(raceTitles(SPRINT_POINTS)).toEqual({ tower: 'SPRİNT', result: 'SPRİNTİN NƏTİCƏSİ' });
    expect(raceTitles(undefined)).toEqual({ tower: 'QRAN PRİ', result: 'YARIŞIN NƏTİCƏSİ' });
  });

  it('names practice, qualifying and sprint qualifying', () => {
    expect(sessionTitles('practice', ['P']).tower).toBe('MƏŞQ');
    const q = sessionTitles('qualifying', ['Q1', 'Q2', 'Q3']);
    expect([q.tower, q.next]).toEqual(['KVALİFİKASİYA', 'YARIŞ']);
    const sq = sessionTitles('qualifying', ['SQ1', 'SQ2', 'SQ3']);
    expect([sq.tower, sq.result, sq.next]).toEqual([
      'SPRİNT KVAL.',
      'SPRİNT KVALİFİKASİYASININ NƏTİCƏSİ',
      'SPRİNT',
    ]);
  });
});

describe('session radio', () => {
  const ctx = (qualifying: boolean, position = 4): SessionRadioContext => ({
    playerId: 0,
    code: (id) => (id === 0 ? 'LƏK' : 'NUR'),
    segmentName: (s) => (qualifying ? `Q${String(s + 1)}` : 'P'),
    position: () => position,
    qualifying,
  });

  it('opens and closes a segment on both strips', () => {
    const start = sessionRadioLines({ type: 'segmentStart', segment: 0, tick: 0 }, ctx(true));
    expect(start.map((l) => l.from)).toEqual(['control', 'engineer']);
    expect(start[0]?.text).toBe('Q1 · YAŞIL İŞIQ · PİT ÇIXIŞI AÇIQDIR');
    const flag = sessionRadioLines({ type: 'chequered', segment: 1, tick: 9 }, ctx(true));
    expect(flag[0]?.text).toBe('Q2 · DAMALI BAYRAQ');
  });

  it('tells the player about knock-outs, laps and the end', () => {
    const out = sessionRadioLines(
      { type: 'segmentEnd', segment: 0, eliminated: [3, 0], tick: 9 },
      ctx(true, 16),
    );
    expect(out[0]?.text).toContain('P16');
    expect(out[0]?.text).toContain('Q2 olmayacaq');
    const through = sessionRadioLines(
      { type: 'segmentEnd', segment: 0, eliminated: [3], tick: 9 },
      ctx(true),
    );
    expect(through[0]?.text).toContain('Növbəti: Q2');
    const lap = {
      type: 'lap',
      carId: 0,
      segment: 0,
      time: 101.5,
      valid: true,
      personalBest: true,
      sessionBest: false,
      tick: 5,
    } as const;
    expect(sessionRadioLines(lap, ctx(true))[0]?.text).toBe('1:41.500, şəxsi ən yaxşı. P4.');
    expect(sessionRadioLines({ ...lap, carId: 1 }, ctx(true))).toEqual([]);
    expect(sessionRadioLines({ type: 'over', tick: 1 }, ctx(true, 1))[0]?.text).toContain('Poul');
    expect(sessionRadioLines({ type: 'over', tick: 1 }, ctx(false, 3))[0]?.text).toContain('P3');
  });

  it('calls a deleted lap for every car, the engineer only for the player', () => {
    const other = sessionRadioLines({ type: 'lapDeleted', carId: 1, tick: 1 }, ctx(false));
    expect(other).toEqual([{ from: 'control', text: 'NUR · TREK LİMİTİ · DÖVRƏ VAXTI SİLİNDİ' }]);
    expect(sessionRadioLines({ type: 'lapDeleted', carId: 0, tick: 1 }, ctx(false))).toHaveLength(
      2,
    );
  });

  it('speaks on out-lap, push and box, once per change', () => {
    expect(sessionModeLines(null, 'out')).toEqual([]);
    expect(sessionModeLines('garage', 'out')[0]?.text).toContain('Out-lap');
    expect(sessionModeLines('out', 'push')[0]?.text).toContain('Sürətli dövrə');
    expect(sessionModeLines('push', 'push')).toEqual([]);
    expect(sessionModeLines('push', 'in')[0]?.text).toContain('Box, box');
    expect(sessionModeLines('in', 'garage')).toEqual([]);
  });
});

describe('LapTimer last sectors', () => {
  it('keeps the sectors of the completed lap for the lap box', () => {
    const L = 6000;
    const timer = new LapTimer(L, [2000, 4000]);
    // start 10 m before the line at 50 m/s, 120 Hz, a lap and a bit
    for (let i = 0; i <= 120 * 125; i++) {
      const t = i / 120;
      timer.update((((5990 + 50 * t) % L) + L) % L, t);
    }
    const times = timer.times;
    expect(times.laps).toBe(1);
    expect(times.lastSectors).toHaveLength(3);
    for (const s of times.lastSectors) expect(s).toBeCloseTo(40, 3);
  });
});

describe('LapTimer under neutralisation', () => {
  it('shows a neutralised lap but never makes it the best, and it is not deleted', () => {
    const L = 6000;
    const timer = new LapTimer(L, [2000, 4000]);
    // two laps from 10 m before the line: the first at 50 m/s under the VSC, the second at 40 m/s
    let d = 5990;
    let t = 0;
    const drive = (v: number, seconds: number, neutral: boolean): void => {
      for (let i = 0; i < Math.round(seconds * 120); i++) {
        if (neutral) timer.neutralise();
        d = (d + v / 120) % L;
        t += 1 / 120;
        timer.update(d, t);
      }
    };
    drive(50, 100, true);
    drive(50, 20.5, false);
    expect(timer.times.laps).toBe(1);
    expect(timer.times.last).toBeCloseTo(120, 2);
    expect(timer.times.best).toBeNull();
    expect(timer.times.lastDeleted).toBe(false);
    drive(40, 150, false);
    expect(timer.times.laps).toBe(2);
    expect(timer.times.best).toBeCloseTo(150, 0);
  });
});

describe('controls help', () => {
  it('lists every keyboard key once, the formation-lap skip (F) included', () => {
    const keys = KEYBOARD.flatMap(([, k]) => k);
    expect(keys).toContain('F');
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of ['W', 'S', 'A', 'D', 'BOŞLUQ', 'O', 'P', 'L', 'ESC', 'M', 'G'])
      expect(keys).toContain(k);
  });
});
