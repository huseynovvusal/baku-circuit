import { describe, expect, it } from 'vitest';
import { boundsOf, Camera } from '@/render/camera';
import {
  crispLevels,
  Director,
  Framing,
  framingFor,
  farSlack,
  readAhead,
  type TrackReading,
} from '@/render/camera/Director';
import { GForce, Sway } from '@/render/camera/GForce';
import { FollowCamera, type CameraSubject } from '@/render/FollowCamera';
import { farZoomFor } from '@/render/GameView';
import type { Track } from '@/world/track';
import { parseView } from '@/render/viewQuery';

describe('boundsOf', () => {
  it('finds the extremes', () => {
    expect(
      boundsOf([
        [3, -2],
        [-1, 5],
        [0, 0],
      ]),
    ).toEqual({ minX: -1, minY: -2, maxX: 3, maxY: 5 });
  });

  it('throws on an empty list', () => {
    expect(() => boundsOf([])).toThrow(RangeError);
  });
});

describe('Camera', () => {
  it('fit centres the bounds and keeps them inside the margin', () => {
    const cam = new Camera();
    const b = { minX: 0, minY: 0, maxX: 2000, maxY: 500 };
    cam.fit(b, 1000, 800, 0.1);
    expect([cam.x, cam.y]).toEqual([1000, 250]);
    expect(cam.zoom).toBeCloseTo(0.4);
    expect(cam.toScreen(0, 0, 1000, 800)[0]).toBeCloseTo(100);
    expect(cam.toScreen(2000, 500, 1000, 800)[0]).toBeCloseTo(900);
  });

  it('pan moves the world under the cursor by the same pixels', () => {
    const cam = new Camera();
    cam.setZoom(2);
    const before = cam.toScreen(10, 10, 100, 100);
    cam.pan(30, -8);
    const after = cam.toScreen(10, 10, 100, 100);
    expect(after[0] - before[0]).toBeCloseTo(30);
    expect(after[1] - before[1]).toBeCloseTo(-8);
  });

  it('clamps zoom', () => {
    const cam = new Camera();
    cam.setZoom(1000);
    expect(cam.zoom).toBe(8);
    cam.setZoom(0);
    expect(cam.zoom).toBe(0.05);
  });
});

describe('parseView', () => {
  it('reads x, y and zoom', () => {
    expect(parseView('?x=-480&y=30.5&zoom=2')).toEqual({ x: -480, y: 30.5, zoom: 2 });
  });

  it('ignores missing, empty, non-numeric and non-positive zoom values', () => {
    expect(parseView('')).toEqual({});
    expect(parseView('?x=&y=abc&zoom=0')).toEqual({});
  });
});

/** A made-up lap: straight and 14 m wide except where the callbacks say otherwise. */
function road(
  width: (d: number) => number = () => 14,
  curvature: (d: number) => number = () => 0,
): TrackReading {
  return { widthAt: width, curvatureAt: curvature };
}

/** A 90-degree bend of radius 20 m centred at lap distance `at`. */
const bendAt =
  (at: number) =>
  (d: number): number =>
    Math.abs(d - at) < 16 ? 1 / 20 : 0;

describe('farZoomFor', () => {
  it('steps out one crisp level within the pixel budget', () => {
    // 1920 x 1080 at DPR 1: 962 x 542 game pixels at k = 2
    expect(farZoomFor(2, 962 * 542)).toBe(0.5);
    // 1280 x 720 at DPR 2: half too big for 0.5, so 3/4
    expect(farZoomFor(2, 1282 * 722)).toBe(0.75);
    expect(farZoomFor(3, 962 * 602)).toBe(2 / 3);
    expect(farZoomFor(1, 1282 * 722)).toBe(1);
  });
});

describe('crispLevels', () => {
  it('offers at most one modest step, on whole device pixels', () => {
    expect(crispLevels(1)).toEqual([1]);
    expect(crispLevels(2)).toEqual([1]);
    expect(crispLevels(3)).toEqual([1, 4 / 3]);
    expect(crispLevels(4)).toEqual([1, 1.25]);
    // one step out where the screen can draw it
    expect(crispLevels(2, 0.5)).toEqual([0.5, 1]);
    expect(crispLevels(3, 2 / 3)).toEqual([2 / 3, 1, 4 / 3]);
    // 3/4 at k = 2 (1.5 device pixels a game pixel) is allowed; other steps out that are not crisp are refused
    expect(crispLevels(2, 0.75)).toEqual([0.75, 1]);
    expect(crispLevels(2, 0.6)).toEqual([1]);
    expect(crispLevels(1, 0.5)).toEqual([1]);
    for (const k of [3, 4, 5, 6])
      for (const z of crispLevels(k)) {
        expect(z).toBeLessThanOrEqual(1.34);
        expect(Math.abs(z * k - Math.round(z * k))).toBeLessThan(1e-9);
      }
  });
});

describe('readAhead and framingFor', () => {
  it('a fast open straight is wide', () => {
    const r = readAhead(road(), 0, 80);
    expect(framingFor(r, 80, Framing.Wide)).toBe(Framing.Wide);
  });

  it('a narrow section ahead closes in before the car gets there', () => {
    const narrow = road((d) => (d > 60 ? 7.6 : 12));
    // 1.3 s at 50 m/s reaches past 60 m
    expect(framingFor(readAhead(narrow, 0, 50), 50, Framing.Wide)).toBe(Framing.Close);
    // a slow car does not see that far yet
    expect(framingFor(readAhead(narrow, 0, 10), 40, Framing.Wide)).toBe(Framing.Wide);
  });

  it('a slow bend counts from its braking point', () => {
    const t = road(undefined, bendAt(300));
    // at 80 m/s the braking for a 22 m/s bend starts about 120 m before it
    expect(readAhead(t, 160, 80).peakCurvature).toBeGreaterThan(0.028);
    expect(readAhead(t, 0, 80).peakCurvature).toBe(0);
    // the same distance at low speed is not yet due
    expect(readAhead(t, 160, 25).peakCurvature).toBe(0);
  });

  it('has hysteresis', () => {
    const r = { minWidth: 10, peakCurvature: 0.022 };
    expect(framingFor(r, 40, Framing.Close)).toBe(Framing.Close);
    expect(framingFor(r, 40, Framing.Near)).toBe(Framing.Near);
    expect(framingFor(r, 40, Framing.Wide)).toBe(Framing.Wide);
  });
});

describe('Director', () => {
  const run = (
    d: Director,
    t: TrackReading,
    from: number,
    speed: number,
    seconds: number,
  ): number[] => {
    const zooms: number[] = [];
    for (let i = 0; i < seconds * 60; i++)
      zooms.push(d.update(t, { lapDistance: from + (speed * i) / 60, speed }, 1 / 60));
    return zooms;
  };

  it('rests only on crisp levels and eases between them', () => {
    const d = new Director();
    d.setLevels(crispLevels(3));
    const t = road((s) => (s > 400 && s < 700 ? 7.6 : 14));
    d.update(t, { lapDistance: 0, speed: 50 }, 0, true);
    expect(d.zoom).toBe(1);
    const zooms = run(d, t, 0, 50, 8);
    expect(Math.max(...zooms)).toBe(4 / 3);
    let last = zooms[0] ?? 1;
    for (const z of zooms) {
      expect(Math.abs(z - last)).toBeLessThan(0.05);
      last = z;
    }
    expect([1, 4 / 3]).toContain(d.zoom);
  });

  it('is fully closed in before the narrow part starts', () => {
    const d = new Director();
    d.setLevels(crispLevels(3));
    const t = road((s) => (s > 400 ? 7.6 : 14));
    d.update(t, { lapDistance: 0, speed: 30 }, 0, true);
    let atEntry = 0;
    for (let i = 0; i < 60 * 20; i++) {
      const s = (30 * i) / 60;
      const z = d.update(t, { lapDistance: s, speed: 30 }, 1 / 60);
      if (s <= 400) atEntry = z;
    }
    expect(atEntry).toBe(4 / 3);
  });

  it('does not pump between levels faster than the hold time', () => {
    const d = new Director();
    d.setLevels(crispLevels(3));
    // the road flips between narrow and wide every 10 m
    const t = road((s) => (Math.floor(s / 10) % 2 === 0 ? 7.6 : 14));
    d.update(t, { lapDistance: 0, speed: 3 }, 0, true);
    let changes = 0;
    let framing = d.framing;
    for (let i = 0; i < 60 * 6; i++) {
      d.update(t, { lapDistance: (i * 3) / 60, speed: 3 }, 1 / 60);
      if (d.framing !== framing) changes++;
      framing = d.framing;
    }
    expect(changes).toBeLessThanOrEqual(1);
  });

  it('never pulls back while the car brakes hard', () => {
    const d = new Director();
    d.setLevels(crispLevels(3));
    // a bend over the first 200 m, then open road
    const t = road(undefined, (s) => (s < 200 ? 1 / 20 : 0));
    d.update(t, { lapDistance: 0, speed: 60 }, 0, true);
    expect(d.framing).toBe(Framing.Near);
    let v = 60;
    // half a second at speed, then braking at 20 m/s^2 that goes on after the road opens up
    for (let i = 0; i < 30; i++) d.update(t, { lapDistance: i, speed: v }, 1 / 60);
    for (let i = 0; i < 90; i++) {
      v -= 20 / 60;
      d.update(t, { lapDistance: i < 30 ? 30 + i : 300 + i, speed: v }, 1 / 60);
      expect(d.zoom).toBe(4 / 3);
    }
    // braking over: now it may widen
    for (let i = 0; i < 120; i++) d.update(t, { lapDistance: 400 + i, speed: 40 }, 1 / 60);
    expect(d.zoom).toBe(1);
  });

  it('closes in only while the player still sees two seconds ahead', () => {
    const t = road(() => 7.6);
    const at = (speed: number): number => {
      const d = new Director();
      d.setLevels(crispLevels(3));
      // 44 m visible at the base view: 33 m at 4/3, two seconds up to 16.5 m/s
      d.update(t, { lapDistance: 0, speed }, 0, true, 44);
      return d.zoom;
    };
    expect(at(14)).toBe(4 / 3);
    expect(at(20)).toBe(1);
  });

  it('a screen with one level never zooms', () => {
    const d = new Director();
    d.setLevels(crispLevels(2));
    const zooms = run(
      d,
      road(() => 7.6),
      0,
      20,
      3,
    );
    expect(new Set(zooms)).toEqual(new Set([1]));
  });
});

describe('far view', () => {
  const far = (t: TrackReading, d: number, v: number, current: Framing): Framing =>
    framingFor(readAhead(t, d, v), v, current, readAhead(t, d, v, farSlack(current)));

  it('pulls back on a fast open straight and comes in before the braking for a corner', () => {
    const t = road(undefined, bendAt(3000));
    expect(far(t, 0, 80, Framing.Wide)).toBe(Framing.Far);
    // too slow to be worth it
    expect(far(t, 0, 50, Framing.Wide)).toBe(Framing.Wide);
    // braking from 80 for a 22 m/s bend takes about 120 m: the far view ends well before that
    expect(far(t, 3000 - 250, 80, Framing.Far)).toBe(Framing.Wide);
    expect(far(t, 3000 - 500, 80, Framing.Far)).toBe(Framing.Far);
  });

  it('has hysteresis on speed', () => {
    const t = road();
    expect(far(t, 0, 55, Framing.Wide)).toBe(Framing.Wide);
    expect(far(t, 0, 55, Framing.Far)).toBe(Framing.Far);
    expect(far(t, 0, 40, Framing.Far)).toBe(Framing.Wide);
  });

  it('eases out to the far level and back, resting only on crisp levels', () => {
    const d = new Director();
    d.setLevels(crispLevels(2, 0.5));
    const t = road(undefined, bendAt(2400));
    d.update(t, { lapDistance: 0, speed: 80 }, 0, true);
    expect(d.zoom).toBe(0.5);
    expect(d.reach).toBe(0.5);
    let last = d.zoom;
    for (let i = 0; i < 60 * 30; i++) {
      const s = (80 * i) / 60;
      if (s > 2300) break;
      const z = d.update(t, { lapDistance: s, speed: 80 }, 1 / 60);
      expect(Math.abs(z - last)).toBeLessThan(0.03);
      last = z;
    }
    // back at the base view before the braking point (about 120 m before the bend)
    expect(d.zoom).toBe(1);
    expect(d.reach).toBe(1);
  });
});

describe('GForce', () => {
  it('splits a braking car into longitudinal and lateral load', () => {
    const g = new GForce(0.05);
    let vx = 60;
    for (let i = 0; i < 120; i++) {
      g.observe({ vx, vy: 0, heading: 0 }, 1 / 60);
      vx -= 20 / 60;
    }
    expect(g.longitudinal).toBeCloseTo(-20, 1);
    expect(g.lateral).toBeCloseTo(0, 6);
  });

  it('reads a right-hand bend as positive lateral load', () => {
    const g = new GForce(0.05);
    // 20 m/s round a 20 m radius, turning right on a y-down screen (heading grows): 20 m/s^2 to the right
    for (let i = 0; i < 240; i++) {
      const h = (i / 60) * 1;
      g.observe({ vx: 20 * Math.cos(h), vy: 20 * Math.sin(h), heading: h }, 1 / 60);
    }
    expect(g.lateral).toBeCloseTo(20, 0);
    // the smoothing lags the turning load vector a little (about omega x 0.05 s)
    expect(Math.abs(g.longitudinal)).toBeLessThan(1.5);
  });
});

describe('Sway', () => {
  it('settles on its target without overshoot', () => {
    const s = new Sway(0.11, 2.6, 6);
    const [tx] = s.target(-20, 0);
    let prev = 0;
    for (let i = 0; i < 180; i++) {
      s.update(-20, 0, 1 / 60);
      expect(s.x).toBeLessThanOrEqual(prev + 1e-12);
      expect(s.x).toBeGreaterThanOrEqual(tx - 1e-9);
      prev = s.x;
    }
    expect(s.x).toBeCloseTo(tx, 3);
  });

  it('saturates at its reach', () => {
    const s = new Sway(0.11, 2.6, 6);
    const [tx, ty] = s.target(0, 500);
    expect(tx).toBe(0);
    expect(ty).toBeLessThanOrEqual(2.6);
    expect(ty).toBeGreaterThan(2.5);
  });

  it('gives the same path for one big step or many small ones', () => {
    const a = new Sway();
    const b = new Sway();
    a.update(10, -5, 0.5);
    for (let i = 0; i < 50; i++) b.update(10, -5, 0.01);
    expect(a.x).toBeCloseTo(b.x, 9);
    expect(a.y).toBeCloseTo(b.y, 9);
  });

  it('a kick stays within one and a half times the reach', () => {
    const s = new Sway(0.11, 2.6, 6);
    s.kick(1, 0, 1000);
    let max = 0;
    for (let i = 0; i < 120; i++) {
      s.update(0, 0, 1 / 60);
      max = Math.max(max, Math.abs(s.x));
    }
    expect(max).toBeLessThanOrEqual(3.9);
    expect(Math.abs(s.x)).toBeLessThan(0.05);
  });
});

describe('FollowCamera turning', () => {
  /** A straight road along +x (heading 0), 12 m wide. */
  const straight = {
    headingAt: () => 0,
    pointAt: (d: number) => [d, 0],
    widthAt: () => 12,
    curvatureAt: () => 0,
  } as unknown as Track;
  const car = (heading: number, speed: number): CameraSubject => ({
    x: 100,
    y: 0,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    heading,
    speed,
    forwardSpeed: speed,
    lapDistance: 100,
  });
  const run = (cam: FollowCamera, subject: CameraSubject, seconds: number): void => {
    for (let i = 0; i < seconds * 60; i++) cam.follow(subject, straight, 1 / 60);
  };

  it('a stopped car left side-on to the road gets the road view back', () => {
    const cam = new FollowCamera();
    cam.follow(car(0, 0), straight, 0, true);
    // the view was left looking across the road (as after a spin), then the car stood still
    cam.angle = Math.PI / 2;
    run(cam, car(0, 0), 4);
    expect(Math.abs(cam.angle)).toBeLessThanOrEqual(0.3);
  });

  it('a car going the wrong way is followed from behind, not side-on', () => {
    const cam = new FollowCamera();
    cam.follow(car(0, 30), straight, 0, true);
    run(cam, car(Math.PI, 15), 5);
    expect(Math.abs(Math.abs(cam.angle % (2 * Math.PI)) - Math.PI)).toBeLessThanOrEqual(0.3);
  });

  it('a car parked nose to the lane keeps the view along the road', () => {
    const cam = new FollowCamera();
    cam.follow(car(Math.PI / 2, 0), straight, 0, true);
    run(cam, car(Math.PI / 2, 0), 3);
    expect(cam.angle).toBeCloseTo(0, 6);
  });
});
