import { describe, expect, it } from 'vitest';
import { flagCard } from '@/ui/BroadcastCards';
import {
  BATTLE_GAP,
  BATTLE_HOLD,
  battlePair,
  ordinal,
  TOWER_STATE_TEXT,
  type TowerStanding,
} from '@/ui/TimingTower';

function standing(id: number, position: number, interval: number | null): TowerStanding {
  return { id, position, gap: interval, interval, lapsDown: 0, lapsDownAhead: 0 };
}

describe('race-control card', () => {
  it('comes up with the safety car, the VSC and the red flag, then goes', () => {
    expect(flagCard('sc', 0, null)?.kind).toBe('sc');
    expect(flagCard('scIn', 1, null)?.sub).toBe('BU DÖVRƏ PİTƏ GİRİR');
    expect(flagCard('vsc', 2, null)?.badge).toBe('VSC');
    expect(flagCard('red', 3, null)?.title).toBe('QIRMIZI BAYRAQ');
    expect(flagCard('sc', 30, null)).toBeNull();
    expect(flagCard('suspended', 0, null)).toBeNull();
  });

  it('shows the green flag only right after a restart', () => {
    expect(flagCard('green', 100, null)).toBeNull();
    expect(flagCard('green', 0, { kind: 'vsc', since: 1 })?.kind).toBe('green');
    expect(flagCard('green', 0, { kind: 'sc', since: 1 })?.sub).toBe('TƏHLÜKƏSİZLİK MAŞINI PİTDƏ');
    expect(flagCard('green', 0, { kind: 'standing', since: 60 })).toBeNull();
  });
});

describe('timing tower', () => {
  it('has a band text for every neutralised state and none for a plain race', () => {
    expect(TOWER_STATE_TEXT.none).toBe('');
    for (const s of ['sc', 'vsc', 'red', 'yellow', 'green'] as const)
      expect(TOWER_STATE_TEXT[s]).not.toBe('');
  });

  it('writes Azerbaijani ordinals', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(ordinal)).toEqual([
      '1-Cİ',
      '2-Cİ',
      '3-CÜ',
      '4-CÜ',
      '5-Cİ',
      '6-CI',
      '7-Cİ',
      '8-Cİ',
      '9-CU',
      '10-CU',
    ]);
    expect(ordinal(16)).toBe('16-CI');
    expect(ordinal(20)).toBe('20-Cİ');
  });

  it('finds the highest battle once the cars have stayed close long enough', () => {
    const close = new Map<number, number>();
    const order = [
      standing(1, 1, null),
      standing(2, 2, 3),
      standing(3, 3, BATTLE_GAP - 0.2),
      standing(4, 4, 0.4),
    ];
    expect(battlePair(order, close, 0)).toBeNull();
    const pair = battlePair(order, close, BATTLE_HOLD);
    expect(pair?.map((s) => s.id)).toEqual([2, 3]);
    // the pair drifts apart: the next battle down the order takes over
    const apart = order.map((s) => (s.id === 3 ? standing(3, 3, 2) : s));
    expect(battlePair(apart, close, BATTLE_HOLD + 1)?.map((s) => s.id)).toEqual([3, 4]);
    // a car in the pit lane is in no battle
    const pitting = apart.map((s) => (s.id === 4 ? { ...s, pit: true } : s));
    expect(battlePair(pitting, close, BATTLE_HOLD + 2)).toBeNull();
  });
});
