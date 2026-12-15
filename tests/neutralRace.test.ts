import { describe, expect, it } from 'vitest';
import { bakuTrack } from '@/world/baku';
import { bakuMarshalPosts, BAKU_TOWER_START, runFullRace } from '../tools/ai/fullRace';

/**
 * Whole races wired as the game wires them (tools/ai/fullRace.ts), cut short: regressions of the safety car
 * and the red flag with a full field.
 */
describe('neutralisation with a full field', () => {
  it('a lap-1 safety car with 20 cars stays a safety car', { timeout: 120_000 }, () => {
    // the plain game URL's race (`?cars=20&incident=2600@30&type=sc`): rolling from near the Maiden Tower, the
    // dressing's marshal posts. The field bunched up behind the delta; a car that had to give a place back
    // and the car it was owed slowed each other to a standstill, three stopped cars made it a red flag
    const out = runFullRace(bakuTrack, {
      cars: 20,
      laps: 51,
      rolling: true,
      startAt: BAKU_TOWER_START,
      posts: bakuMarshalPosts(),
      incidents: [{ at: 2600, time: 30, type: 'sc' }],
      maxTime: 130,
      minImpact: 2,
    });
    const states = out.states.map((s) => s.state);
    expect(states[0]).toBe('sc');
    // out of the pit lane within seconds of the call (the field just past the exit: not a lap later)
    expect(out.scTrackAt).not.toBeNull();
    expect(out.scTrackAt ?? Infinity).toBeLessThan(30 + 25);
    expect(states).not.toContain('red');
    expect(states).not.toContain('suspended');
    expect(out.hitCount).toBe(0);
    expect(out.scContacts).toHaveLength(0);
  });

  it(
    'the field queues into the pit lane behind the safety car at a red flag',
    { timeout: 120_000 },
    () => {
      // the safety car on its in-lap when the red flag comes: it turns into the lane ahead of cars heading
      // there too, which used to run into it (the pit driver that takes them in did not look for it)
      const out = runFullRace(bakuTrack, {
        cars: 10,
        laps: 5,
        incidents: [
          { at: 2600, time: 200, type: 'sc' },
          { at: 1200, time: 420, type: 'red' },
        ],
        // the session is suspended at about 525 s (the field queued in the lane): a little margin after it
        maxTime: 560,
        minImpact: 2,
      });
      const states = out.states.map((s) => s.state);
      expect(states).toContain('red');
      expect(states).toContain('suspended');
      expect(out.scContacts).toHaveLength(0);
    },
  );

  it(
    'cars at the pit entry when the red flag comes go round instead of swerving in',
    { timeout: 120_000 },
    () => {
      // the flag at 150 s found two cars at racing speed right before the lane: they braked and turned in at
      // once and slid into the barrier
      const out = runFullRace(bakuTrack, {
        cars: 20,
        laps: 5,
        rolling: true,
        incidents: [
          { at: 2600, time: 80, type: 'sc' },
          { at: 1200, time: 150, type: 'red' },
        ],
        maxTime: 200,
        minImpact: 2,
      });
      expect(out.states.map((s) => s.state)).toContain('red');
      expect(out.redHits).toHaveLength(0);
      expect(out.scContacts).toHaveLength(0);
    },
  );
});
