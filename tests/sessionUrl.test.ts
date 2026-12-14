import { describe, expect, it } from 'vitest';
import type { SessionStanding } from '@/race/SessionControl';
import { choiceQuery, DEFAULT_CHOICE, readChoice } from '@/scenes/weekend';
import { formatClock, sessionRowText } from '@/ui/SessionTower';

describe('session URLs', () => {
  it('leaves the plain game alone without session=', () => {
    expect(readChoice(new URLSearchParams('demo=1&t=5'))).toBeNull();
    expect(readChoice(new URLSearchParams('session=nonsense'))).toBeNull();
  });

  it('reads a session and its settings', () => {
    const c = readChoice(new URLSearchParams('session=quali&quali=short&cars=12&dist=25&demo=1'));
    expect(c).toEqual({
      session: 'quali',
      quali: 'short',
      dist: 25,
      cars: 12,
      demo: true,
      grid: null,
    });
    expect(readChoice(new URLSearchParams('session=race&grid=quali'))?.grid).toBe('quali');
    expect(readChoice(new URLSearchParams('session=race&grid=3,0,1'))?.grid).toEqual([3, 0, 1]);
    expect(readChoice(new URLSearchParams('session=practice&cars=99'))?.cars).toBe(20);
  });

  it('writes what it reads', () => {
    const race = { ...DEFAULT_CHOICE, session: 'race' as const, grid: [4, 0, 2], dist: 50 };
    const q = choiceQuery(race);
    expect(q).toBe('?session=race&dist=50&cars=20&grid=4,0,2');
    expect(readChoice(new URLSearchParams(q))).toEqual(race);
    const quali = { ...DEFAULT_CHOICE, session: 'quali' as const, demo: true };
    expect(readChoice(new URLSearchParams(choiceQuery(quali)))).toEqual(quali);
  });
});

const row = (over: Partial<SessionStanding>): SessionStanding => ({
  carId: 0,
  position: 1,
  best: null,
  gap: null,
  mode: 'garage',
  eliminated: false,
  dropZone: false,
  laps: 0,
  flying: false,
  ...over,
});

describe('session tower text', () => {
  it('shows the lap time for P1, the gap for the others, nothing without a time', () => {
    expect(sessionRowText(row({ best: 121.0614, gap: 0, mode: 'in' }))).toEqual({
      time: '2:01.061',
      status: 'GİR',
    });
    expect(sessionRowText(row({ position: 2, best: 122.5, gap: 1.4386, mode: 'push' }))).toEqual({
      time: '+1.439',
      status: '',
    });
    expect(sessionRowText(row({ position: 3 })).time).toBe('');
    expect(sessionRowText(row({ position: 16, best: 125, eliminated: true })).time).toBe(
      '2:05.000',
    );
  });

  it('counts the clock down in whole seconds', () => {
    expect(formatClock(600)).toBe('10:00');
    expect(formatClock(59.01)).toBe('1:00');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-3)).toBe('0:00');
  });
});
