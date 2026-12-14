import { describe, expect, it } from 'vitest';
import type { PitStatus } from '@/game/PitStops';
import type { PitEvent } from '@/race/PitControl';
import { SIM_DT } from '@/sim/Simulation';
import { pitView } from '@/ui/PitHud';
import { boxCallLines, pitRadioLines } from '@/ui/pitRadio';

const base: PitStatus = {
  phase: 'track',
  boxing: false,
  advised: false,
  limiter: false,
  limitZone: false,
  speedKmh: 280,
  limitKmh: 80,
  holdLeft: 0,
  stop: null,
};

describe('pit graphics (pitView)', () => {
  it('shows nothing on a plain lap', () => {
    expect(pitView(base, 100, SIM_DT)).toEqual({ box: null, limiter: null, stop: null });
  });

  it('calls BOX BOX on the track: advice asks for P, a booked stop says so', () => {
    const advised = pitView({ ...base, advised: true }, 0, SIM_DT).box;
    expect(advised?.title).toBe('BOX BOX');
    expect(advised?.booked).toBe(false);
    expect(advised?.sub).toContain('P');
    expect(pitView({ ...base, boxing: true }, 0, SIM_DT).box?.booked).toBe(true);
    // in the lane the call is over
    expect(pitView({ ...base, boxing: true, phase: 'lane' }, 0, SIM_DT).box).toBeNull();
  });

  it('shows the limiter with the speed, red when over the limit between the lines', () => {
    const on = { ...base, phase: 'lane' as const, limiter: true, limitZone: true };
    expect(pitView({ ...on, speedKmh: 78.4 }, 0, SIM_DT).limiter).toEqual({
      kmh: 78,
      limit: 80,
      over: false,
    });
    expect(pitView({ ...on, speedKmh: 84 }, 0, SIM_DT).limiter?.over).toBe(true);
  });

  it('counts the stop down in the box, then shows its time for a moment', () => {
    const stop = { seconds: 2.4, served: 0, compound: 'hard' as const, tick: 1000 };
    const inBox = pitView({ ...base, phase: 'box', holdLeft: 1.62, stop }, 1100, SIM_DT).stop;
    expect(inBox).toMatchObject({ title: 'PİT-STOP', time: '1.6', done: false, tyre: 'hard' });
    expect(inBox?.note).toBe('YENİ SƏRT');
    const after = pitView({ ...base, phase: 'lane', stop }, 1000 + 4 / SIM_DT, SIM_DT).stop;
    expect(after).toMatchObject({ time: '2.4 S', done: true });
    expect(pitView({ ...base, phase: 'lane', stop }, 1000 + 7 / SIM_DT, SIM_DT).stop).toBeNull();
    // a penalty served first is shown with the set
    const served = { ...stop, seconds: 7.4, served: 5 };
    const p = pitView({ ...base, phase: 'box', holdLeft: 6, stop: served }, 1001, SIM_DT).stop;
    expect(p?.note).toBe('+5 SAN. CƏRİMƏ · YENİ SƏRT');
    // a stop-go: no work
    const sg = { ...stop, seconds: 10, compound: null };
    expect(
      pitView({ ...base, phase: 'box', holdLeft: 9, stop: sg }, 1001, SIM_DT).stop,
    ).toMatchObject({
      title: 'STOP-GO',
      tyre: null,
    });
  });
});

describe('pit radio', () => {
  const ctx = { playerId: 0, code: (id: number): string => `C${String(id)}` };
  const track = { advised: false, boxing: false, onTrack: true };

  it('the engineer calls the car in, confirms P and a cancel', () => {
    expect(boxCallLines(track, { ...track, advised: true })[0]?.text).toContain('Box, box');
    expect(boxCallLines(track, { ...track, boxing: true })).toHaveLength(1);
    expect(boxCallLines({ ...track, boxing: true }, track)[0]?.text).toContain('ləğv');
    // into the lane: no cancel call
    expect(boxCallLines({ ...track, boxing: true }, { ...track, onTrack: false })).toEqual([]);
    expect(boxCallLines(track, track)).toEqual([]);
  });

  it('engineer lines only for the player, race control for everyone', () => {
    const release: PitEvent = { type: 'pitRelease', carId: 0, tick: 1 };
    expect(pitRadioLines(release, ctx)[0]?.from).toBe('engineer');
    expect(pitRadioLines({ ...release, carId: 3 }, ctx)).toEqual([]);
    const dt: PitEvent = { type: 'pitPenalty', carId: 3, kind: 'driveThrough', tick: 1 };
    expect(pitRadioLines(dt, ctx)).toEqual([
      { from: 'control', text: 'C3 · PİTDƏN KEÇİD CƏRİMƏSİ' },
    ]);
  });
});
