import { it } from 'vitest';
import { bakuTrack } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';
it('w', () => {
  const w = new TrackWalls(bakuTrack);
  const d = Number(process.env.D ?? 2092),
    o = Number(process.env.O ?? -4.4);
  const [x, y] = bakuTrack.pointBeside(d, o);
  w.segments.forEach((s, i) => {
    const ex = s.bx - s.ax,
      ey = s.by - s.ay;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * ex + (y - s.ay) * ey) / (ex * ex + ey * ey)));
    const qx = s.ax + ex * t,
      qy = s.ay + ey * t;
    const dd = Math.hypot(x - qx, y - qy);
    if (dd < 4) {
      const p = bakuTrack.locate(qx, qy);
      process.stdout.write(
        `seg ${i} dist=${dd.toFixed(2)} signed=${((x - qx) * s.nx + (y - qy) * s.ny).toFixed(2)} at d=${p.d.toFixed(0)} off=${p.offset.toFixed(2)} len=${Math.hypot(ex, ey).toFixed(2)}\n`,
      );
    }
  });
});
