import { describe, expect, it } from 'vitest';
import trackFile from '@assets/tracks/baku/track.json';
import { bakuCorners, bakuElevation, bakuPitLane, bakuTrack, bakuWorld } from '@/world/baku';
import { Track } from '@/world/track';

describe('Track', () => {
  it('measures a closed square', () => {
    expect(
      Track.measure([
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ]),
    ).toBe(40);
  });

  it('wraps pointAt around the lap', () => {
    const t = bakuTrack;
    expect(t.pointAt(t.length + 1)).toEqual(t.pointAt(1));
  });
});

describe('Baku City Circuit data', () => {
  it('is within 1% of the official 6003 m', () => {
    expect(Math.abs(bakuTrack.length - 6003) / 6003).toBeLessThan(0.01);
    expect(trackFile.length).toBeCloseTo(bakuTrack.length, 0);
    expect(bakuTrack.step).toBeCloseTo(4, 1);
  });

  it('runs anticlockwise', () => {
    expect(bakuTrack.signedArea()).toBeLessThan(0);
  });

  it('has the 20 official corners in lap order, named T1 to T20', () => {
    expect(bakuTrack.corners).toHaveLength(20);
    expect(bakuCorners.map((c) => c.name)).toEqual(
      Array.from({ length: 20 }, (_, i) => `T${String(i + 1)}`),
    );
    const at = bakuCorners.map((c) => c.at);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    bakuCorners.forEach((c, i) => {
      const raw = bakuTrack.corners[i];
      expect(raw?.dir).toBe(c.dir);
      expect(raw?.at).toBeCloseTo(c.at, 0);
      expect(bakuTrack.pointAt(c.at)[0]).toBeCloseTo(c.apex[0], 0);
      expect(bakuTrack.pointAt(c.at)[1]).toBeCloseTo(c.apex[1], 0);
    });
  });

  it('turns the way the real lap does', () => {
    expect(bakuCorners.map((c) => c.dir).join('')).toBe('LLLRLRRLRLRLLLLLRLRR');
    // a closed anticlockwise lap turns 360 degrees to the left in total; the corners carry almost all of it
    const net = bakuCorners.reduce((sum, c) => sum + (c.dir === 'L' ? c.angle : -c.angle), 0);
    expect(net).toBeGreaterThan(330);
    expect(net).toBeLessThan(375);
  });

  it('has a 90 degree left about 230 m after the line and 2.2 km flat out from T16 to T1', () => {
    const [t1, t16] = [bakuCorners[0], bakuCorners[15]];
    expect(t1?.at).toBeGreaterThan(200);
    expect(t1?.at).toBeLessThan(250);
    expect(t1?.angle).toBeGreaterThan(80);
    const flatOut = bakuTrack.length - (t16?.at ?? 0) + (t1?.at ?? 0);
    expect(flatOut).toBeGreaterThan(2100);
    expect(flatOut).toBeLessThan(2300);
    // T17 to T20 are kinks, not braking corners
    for (const c of bakuCorners.slice(16)) expect(c.radius).toBeGreaterThan(50);
  });

  it('climbs 26.8 m from the seafront (-24 m) to T13', () => {
    const elev = bakuElevation;
    expect(elev).toHaveLength(bakuTrack.points.length);
    const low = Math.min(...elev);
    const high = Math.max(...elev);
    expect(low).toBeCloseTo(-24, 1);
    expect(high - low).toBeCloseTo(26.8, 1);
    const t13 = bakuCorners[12];
    expect(Math.abs(elev.indexOf(high) - (t13?.index ?? 0)) * bakuTrack.step).toBeLessThan(40);
    expect(elev[t13?.index ?? 0]).toBeGreaterThan(high - 0.2);
    // no steps: the steepest street on the lap (down to T16) stays under 10 %
    for (let i = 0; i < elev.length; i++) {
      const rise = (elev[(i + 1) % elev.length] ?? 0) - (elev[i] ?? 0);
      expect(Math.abs(rise) / bakuTrack.step).toBeLessThan(0.1);
    }
    // the seafront (after T16) and the start straight are near the lowest level
    for (const d of [0, 4300, 5900]) expect(elev[Math.round(d / bakuTrack.step)]).toBeLessThan(-20);
  });

  it('is 7.6 m wide from T8 to T12 and 12 to 14 m elsewhere', () => {
    const [t8, t12] = [bakuCorners[7], bakuCorners[11]];
    for (let d = t8?.at ?? 0; d <= (t12?.at ?? 0); d += 10)
      expect(bakuTrack.widthAt(d)).toBeCloseTo(7.6, 1);
    for (let d = 0; d < bakuTrack.length; d += 20) {
      const w = bakuTrack.widthAt(d);
      expect(w).toBeGreaterThanOrEqual(7.6 - 1e-6);
      expect(w).toBeLessThanOrEqual(14 + 1e-6);
      if (d < (t8?.at ?? 0) - 60 || d > (t12?.at ?? 0) + 60) expect(w).toBeGreaterThanOrEqual(12);
    }
    expect(bakuTrack.widthAt(0)).toBe(14);
  });

  it('keeps the two legs on Neftçilər prospekti apart', () => {
    // T6 to T7 runs beside T19 to T20: two tracks and their barriers must fit side by side
    const step = bakuTrack.step;
    const from = Math.round(((bakuCorners[5]?.at ?? 0) + 60) / step);
    const to = Math.round(((bakuCorners[6]?.at ?? 0) - 40) / step);
    const back = bakuTrack.points.slice(
      Math.round((bakuCorners[18]?.at ?? 0) / step),
      Math.round(((bakuCorners[19]?.at ?? 0) + 100) / step),
    );
    let closest = Infinity;
    for (const [x, y] of bakuTrack.points.slice(from, to))
      for (const [bx, by] of back) closest = Math.min(closest, Math.hypot(bx - x, by - y));
    // 12 m of asphalt plus a 0.6 m barrier setback on each side
    expect(closest).toBeGreaterThan(13.2);
    expect(closest).toBeLessThan(20);
  });

  it('has a pit lane beside the main straight, on the left', () => {
    const pit = bakuPitLane;
    expect(pit).not.toBeNull();
    if (!pit) return;
    expect(pit.entry).toBeGreaterThan(bakuTrack.length - 600);
    expect(pit.exit).toBeGreaterThan(bakuCorners[0]?.at ?? 0);
    expect(pit.exit).toBeLessThan(450);
    const lane = bakuTrack.pitLane;
    const first = lane[0] ?? [0, 0];
    const last = lane[lane.length - 1] ?? [0, 0];
    expect(Math.abs(bakuTrack.locate(first[0], first[1]).offset)).toBeLessThan(1);
    expect(Math.abs(bakuTrack.locate(last[0], last[1]).offset)).toBeLessThan(1);
    // beside the start line the lane is behind the pit wall: clear of the asphalt, left of the track
    let nearest = Infinity;
    let side = 0;
    for (const p of lane) {
      const pos = bakuTrack.locate(p[0], p[1]);
      const fromLine = Math.min(pos.d, bakuTrack.length - pos.d);
      if (fromLine < nearest) [nearest, side] = [fromLine, pos.offset];
    }
    expect(side).toBeLessThan(-(bakuTrack.widthAt(0) / 2 + 3));
  });
});

describe('Baku world data', () => {
  it('has one closed sea polygon that covers the bay south-east of the start line', () => {
    expect(bakuWorld.sea).toHaveLength(1);
    const xs = bakuWorld.sea.flat().map((p) => p[0]);
    const ys = bakuWorld.sea.flat().map((p) => p[1]);
    expect(Math.max(...xs)).toBeGreaterThan(1500);
    expect(Math.max(...ys)).toBeGreaterThan(1500);
  });
});
