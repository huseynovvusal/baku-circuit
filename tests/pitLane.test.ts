import { describe, expect, it } from 'vitest';
import { bakuTrack } from '@/world/baku';
import { BOX_LINE, PIT_LANE_HALF, PIT_TEAMS, PitLane } from '@/world/PitLane';
import { TrackWalls } from '@/world/TrackWalls';

const pit = new PitLane(bakuTrack);
const walls = new TrackWalls(bakuTrack, pit);

describe('pit lane geometry', () => {
  it('has speed lines behind the pit wall and ten boxes between them', () => {
    expect(pit.length).toBeGreaterThan(700);
    expect(pit.limitFrom).toBeGreaterThan(240);
    expect(pit.limitFrom).toBeLessThan(280);
    expect(pit.limitTo).toBeGreaterThan(600);
    expect(pit.boxes).toHaveLength(PIT_TEAMS);
    for (const b of pit.boxes) {
      expect(pit.inLimitZone(b.s - 20)).toBe(true);
      expect(pit.inLimitZone(b.s + 20)).toBe(true);
      expect(pit.halfWidthAt(b.s)).toBeCloseTo(PIT_LANE_HALF, 5);
    }
  });

  it('locates points along and across the lane', () => {
    for (const s of [10, 150, 300, 450, 700]) {
      const [x, y] = pit.pointAt(s, BOX_LINE);
      const at = pit.locate(x, y);
      expect(at.s).toBeCloseTo(s, 0);
      expect(at.lateral).toBeCloseTo(BOX_LINE, 0);
    }
  });

  it('opens the left barrier only at the two mouths and gives the lane its own walls', () => {
    const L = bakuTrack.length;
    expect(walls.leftGaps.length).toBe(2);
    for (const g of walls.leftGaps) {
      const span = (((g.to - g.from) % L) + L) % L;
      expect(span).toBeGreaterThan(5);
      expect(span).toBeLessThan(90);
    }
    // the barrier stays along the entry strip and along the pit wall
    expect(walls.leftOpenAt(5740, L, 0)).toBe(false);
    expect(walls.leftOpenAt(5900, L, 0)).toBe(false);
    expect(walls.leftOpenAt(100, L, 0)).toBe(false);
    const garageSide = walls.laneWalls.filter((w) => w.side < 0);
    const pitWallSide = walls.laneWalls.filter((w) => w.side > 0);
    expect(garageSide.length).toBeGreaterThan(0);
    expect(pitWallSide.length).toBeGreaterThan(0);
    const without = new TrackWalls(bakuTrack);
    expect(without.leftGaps).toHaveLength(0);
    expect(without.laneWalls).toHaveLength(0);
  });

  it('report', () => {
    console.log(
      'limit',
      pit.limitFrom.toFixed(1),
      pit.limitTo.toFixed(1),
      'boxes',
      pit.boxes.map((b) => b.s).join(','),
      'gaps',
      JSON.stringify(walls.leftGaps),
      'lane walls',
      walls.laneWalls.map((w) => `${String(w.side)}:${String(w.points.length)}`).join(' '),
    );
  });
});
