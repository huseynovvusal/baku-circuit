import { describe, expect, it } from 'vitest';
import { Car } from '@/sim/Car';
import { CarPhysics } from '@/sim/CarPhysics';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { PitLane } from '@/world/PitLane';
import { TrackWalls, type WallSegment } from '@/world/TrackWalls';

/** Did the move (x0, y0) -> (x1, y1) cross the segment from its front (track side) to its back? */
function crosses(s: WallSegment, x0: number, y0: number, x1: number, y1: number): boolean {
  const d0 = (x0 - s.ax) * s.nx + (y0 - s.ay) * s.ny;
  const d1 = (x1 - s.ax) * s.nx + (y1 - s.ay) * s.ny;
  if (d0 < 0 || d1 >= 0) return false;
  const t = d0 / (d0 - d1);
  const cx = x0 + (x1 - x0) * t;
  const cy = y0 + (y1 - y0) * t;
  const ex = s.bx - s.ax;
  const ey = s.by - s.ay;
  const u = ((cx - s.ax) * ex + (cy - s.ay) * ey) / (ex * ex + ey * ey);
  return u >= 0 && u <= 1;
}

/** A straight wall along x at height y; `up` = its track side is towards -y. */
const wallAt = (y: number, up: boolean): WallSegment => ({
  ax: -500,
  ay: y,
  bx: 500,
  by: y,
  nx: 0,
  ny: up ? -1 : 1,
});

/** Physics plus walls the way Simulation.step runs them, for one car. */
function drive(walls: WallCollider, car: Car, ticks: number): number[] {
  const physics = new CarPhysics();
  const ys: number[] = [];
  for (let i = 0; i < ticks; i++) {
    const fx = car.x;
    const fy = car.y;
    const fh = car.heading;
    physics.step(car, { steer: 0, throttle: 1, brake: 0 }, 1, SIM_DT);
    walls.resolve(car, [], fx, fy, fh);
    ys.push(car.y);
  }
  return ys;
}

describe('walls never let a car through', () => {
  it('keeps a car on its side of two back-to-back walls 0.3 m apart', () => {
    // the near wall faces -y (our side), the far one, 0.3 m behind it, faces +y (the other carriageway)
    const walls = new WallCollider([wallAt(0.3, false), wallAt(0, true)]);
    for (const angle of [0.3, 0.7, 1.1, 1.5]) {
      const car = new Car(0, FORMULA_SPEC);
      car.place(0, -4, angle);
      car.vx = 90 * Math.cos(angle);
      car.vy = 90 * Math.sin(angle);
      for (const y of drive(walls, car, 120)) expect(y).toBeLessThan(0);
    }
  });

  it('stops a car that moves further than the reach of the old back-face check in one tick', () => {
    const walls = new WallCollider([wallAt(0, true)]);
    // side-on to the wall, so all three body circles are equally deep
    for (const y of [-0.5, 1.5, 4]) {
      const car = new Car(0, FORMULA_SPEC);
      car.place(0, y, 0);
      walls.resolve(car, [], 0, -3, 0);
      expect(car.y).toBeLessThan(0);
    }
  });

  it('does not grab a car that was already behind a wall (the other carriageway)', () => {
    const walls = new WallCollider([wallAt(0, true)]);
    const car = new Car(0, FORMULA_SPEC);
    car.place(0, 0.4, 0);
    car.vx = 40;
    walls.resolve(car, [], 0, 0.4, 0);
    expect([car.x, car.y, car.vx]).toEqual([0, 0.4, 40]);
  });

  it('holds every car fired into the Baku barriers and pit lane walls at speed', () => {
    const track = bakuTrack;
    const pit = new PitLane(track);
    const segs = new TrackWalls(track, pit).segments;
    const collider = new WallCollider(segs);
    const leaks = new Set<string>();
    // wall segments by 8 m cell, to check each move against the walls around it
    const cells = new Map<string, WallSegment[]>();
    const cell = (x: number, y: number): string => `${Math.floor(x / 8)},${Math.floor(y / 8)}`;
    for (const w of segs)
      for (let y = Math.min(w.ay, w.by); y < Math.max(w.ay, w.by) + 8; y += 8)
        for (let x = Math.min(w.ax, w.bx); x < Math.max(w.ax, w.bx) + 8; x += 8) {
          const list = cells.get(cell(x, y)) ?? [];
          if (!list.includes(w)) list.push(w);
          cells.set(cell(x, y), list);
        }
    const near = (x0: number, y0: number, x1: number, y1: number): WallSegment[] => [
      ...(cells.get(cell(x0, y0)) ?? []),
      ...(cells.get(cell(x1, y1)) ?? []),
    ];
    for (let si = 0; si < segs.length; si += 4) {
      const s = segs[si];
      if (!s) continue;
      // start 3 m in front of the middle of the segment, on the asphalt of the track or the pit lane
      const sx = (s.ax + s.bx) / 2 + s.nx * 3;
      const sy = (s.ay + s.by) / 2 + s.ny * 3;
      const at = track.locate(sx, sy);
      const inLane = pit.inside(pit.locate(sx, sy), -1);
      if (!inLane && Math.abs(at.offset) > track.widthAt(at.d) / 2 - 1) continue;
      for (const v of [60, 92])
        for (const deg of [0, -40, 40, -75, 75]) {
          const sim = new Simulation(track, collider);
          const car = sim.addCar(FORMULA_SPEC, at.d, at.offset);
          const h = Math.atan2(-s.ny, -s.nx) + (deg * Math.PI) / 180;
          car.place(sx, sy, h);
          car.vx = Math.cos(h) * v;
          car.vy = Math.sin(h) * v;
          for (let t = 0; t < 60; t++) {
            const x0 = car.x;
            const y0 = car.y;
            sim.step([{ steer: 0, throttle: 1, brake: 0 }]);
            if (near(x0, y0, car.x, car.y).some((w) => crosses(w, x0, y0, car.x, car.y))) {
              leaks.add(`lap ${Math.round(at.d)} m, offset ${at.offset.toFixed(1)} m`);
              break;
            }
          }
        }
    }
    expect([...leaks]).toEqual([]);
  }, 60000);
});
