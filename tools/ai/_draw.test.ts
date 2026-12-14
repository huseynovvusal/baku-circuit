import { it } from 'vitest';
import { bakuCorners, bakuPitLane, bakuTrack, bakuWorld } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';
import { TrackDressing } from '@/world/TrackDressing';
import { FollowCamera } from '@/render/FollowCamera';
import type { Simulation } from '@/sim/Simulation';
import { runRace } from './raceRun';

const track = bakuTrack;
const walls = new TrackWalls(track);
const dressing = new TrackDressing(track, walls, bakuWorld, { corners: bakuCorners, pitLane: bakuPitLane });
const w = (s: string): void => void process.stdout.write(s + '\n');

function frame(cars: number, at: number, seconds: number, watch: number[]): void {
  const cam = new FollowCamera();
  let snapped = false;
  const frames = Math.round(seconds * 60);
  let sim: Simulation | null = null;
  runRace(track, {
    cars, laps: 9, startAt: at, maxTime: frames / 60 + 1e-6,
    onStep: (s) => {
      sim = s;
      const p = s.cars[0];
      if (!p) return;
      if (!snapped) { cam.follow(p, track, 0, true); snapped = true; }
      if (s.tick % 2 === 0) cam.follow(p, track, 1 / 60);
    },
  });
  if (!sim) return;
  cam.update(0, 0);
  const S = sim as Simulation;
  const P = (x: number, y: number): string => `(${cam.screenX(x, y).toFixed(0)},${cam.screenY(x, y).toFixed(0)})`;
  w(`== ${cars} cars at=${at} t=${seconds} cam.angle=${cam.angle.toFixed(3)} phi=${cam.phi.toFixed(3)} t_sim=${S.time.toFixed(3)}`);
  for (const id of watch) {
    const c = S.cars[id];
    if (!c) continue;
    const half = track.widthAt(c.lapDistance) / 2;
    const csx = cam.screenX(c.x, c.y), csy = cam.screenY(c.x, c.y);
    w(`car ${id}: sim (${c.x.toFixed(2)},${c.y.toFixed(2)}) d=${c.lapDistance.toFixed(1)} off=${c.trackOffset.toFixed(2)} half=${half.toFixed(2)} screen ${P(c.x, c.y)} depth=${csy.toFixed(1)}`);
    for (const side of [-1, 1] as const) {
      const e = track.pointBeside(c.lapDistance, side * half);
      const wl = track.pointBeside(c.lapDistance, side * (half + 0.6));
      w(`  side ${side}: road edge ${P(e[0], e[1])} wall line ${P(wl[0], wl[1])}`);
    }
    const near = dressing.placements
      .map((p) => ({ p, r: Math.hypot(p.x - c.x, p.y - c.y) }))
      .filter((o) => o.r < 9)
      .sort((a, b) => a.r - b.r)
      .slice(0, 8);
    for (const { p, r } of near) {
      const loc = track.locate(p.x, p.y);
      const sy = cam.screenY(p.x, p.y);
      w(`  ${p.kind} r=${r.toFixed(2)} at (${p.x.toFixed(2)},${p.y.toFixed(2)}) lap off=${loc.offset.toFixed(2)} angle=${p.angle.toFixed(2)} screen ${P(p.x, p.y)} depth=${sy.toFixed(1)} ${sy < csy ? 'drawn BEFORE car' : 'drawn AFTER car'}`);
    }
  }
}

it('draw', () => {
  frame(10, 2600, 4, [0, 1, 2]);
  frame(20, 0, 40, [0, 3]);
}, 120000);
