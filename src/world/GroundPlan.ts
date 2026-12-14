import { VOX_PER_M } from '@/core/units';
import type { Track } from './track';
import { BARRIER_SETBACK } from './TrackWalls';
import type { Pt, WorldFile } from './types';

/** What the ground is made of at a pixel. Later entries are painted over earlier ones. */
export const enum Ground {
  Paving = 0,
  Sea,
  Grass,
  Pool,
  Street,
  Dash,
  Footprint,
  Track,
  Rubber,
  Line,
  KerbRed,
  KerbWhite,
  Chequer,
}
export const GROUND_KINDS = 13;

/** A filled polygon or a stroked line, in world pixels, with its bounding box. */
export interface GroundShape {
  readonly pts: Float32Array;
  /** 0 = filled polygon, otherwise the stroke width in pixels */
  readonly stroke: number;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const STREET_WIDTH: Readonly<Record<string, number>> = {
  trunk: 14,
  primary: 12,
  secondary: 9,
  tertiary: 7,
  residential: 6,
  service: 4,
  pedestrian: 5,
  living_street: 5,
};

/**
 * Everything painted flat on the ground, as layers of shapes: sea, parks, city streets, the race track with
 * its lines, kerbs and start grid. The renderer rasterises the layers chunk by chunk.
 */
export class GroundPlan {
  readonly layers: GroundShape[][] = Array.from({ length: GROUND_KINDS }, () => []);

  constructor(world: WorldFile, track: Track) {
    for (const p of world.sea) this.fill(Ground.Sea, p);
    for (const p of world.parks) this.fill(Ground.Grass, p);
    for (const p of world.water) this.fill(Ground.Pool, p);
    for (const r of world.roads) {
      const w = STREET_WIDTH[r.kind];
      if (w === undefined) continue;
      this.line(Ground.Street, r.pts, w);
      if (w >= 7) this.addDashes(r.pts);
    }
    for (const b of world.buildings) this.fill(Ground.Footprint, b.poly);
    this.addTrack(track);
    this.addStartGrid(track);
  }

  /** Broken centre line of a city street: 3 m dashes, 6 m gaps. */
  private addDashes(pts: readonly Pt[]): void {
    let along = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (!a || !b) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len === 0) continue;
      const ux = (b[0] - a[0]) / len;
      const uy = (b[1] - a[1]) / len;
      // dashes start at multiples of 9 m measured along the whole street
      for (let s = Math.ceil(along / 9) * 9 - along; s + 3 <= len; s += 9)
        this.line(
          Ground.Dash,
          [
            [a[0] + ux * s, a[1] + uy * s],
            [a[0] + ux * (s + 3), a[1] + uy * (s + 3)],
          ],
          0.2,
        );
      along += len;
    }
  }

  private addTrack(track: Track): void {
    const n = track.points.length;
    const RUN = 8;
    const side = (i: number, k: number): Pt => {
      const d = i * track.step;
      return track.pointBeside(d, k * (track.widthAt(d) / 2 + BARRIER_SETBACK));
    };
    for (let i0 = 0; i0 < n; i0 += RUN) {
      const idx = Array.from({ length: RUN + 1 }, (_, k) => i0 + k);
      this.fill(Ground.Track, [
        ...idx.map((i) => side(i, -1)),
        ...idx.reverse().map((i) => side(i, 1)),
      ]);
      idx.reverse();
      this.line(
        Ground.Rubber,
        idx.map((i) => track.pointAt(i * track.step)),
        3.2,
      );
      for (const k of [-1, 1]) {
        const at = (i: number): Pt =>
          track.pointBeside(i * track.step, k * (track.widthAt(i * track.step) / 2 - 0.3));
        this.line(Ground.Line, idx.map(at), 0.36);
      }
    }
    // kerbs on the inside of corners, striped every 2 m
    for (let i = 0; i < n; i++) {
      const curv = track.curvature[i] ?? 0;
      if (Math.abs(curv) < 0.012) continue;
      const k = curv > 0 ? 1 : -1;
      for (let half = 0; half < 2; half++) {
        const d0 = (i + half / 2) * track.step;
        const d1 = d0 + track.step / 2;
        const w0 = track.widthAt(d0) / 2;
        const w1 = track.widthAt(d1) / 2;
        const kind = (Math.floor(d0 / 2) & 1) === 0 ? Ground.KerbRed : Ground.KerbWhite;
        this.fill(kind, [
          track.pointBeside(d0, k * (w0 - 1.1)),
          track.pointBeside(d1, k * (w1 - 1.1)),
          track.pointBeside(d1, k * (w1 + 0.1)),
          track.pointBeside(d0, k * (w0 + 0.1)),
        ]);
      }
    }
  }

  /** Start/finish line and twenty staggered grid boxes behind it. */
  private addStartGrid(track: Track): void {
    const half = track.widthAt(0) / 2 - 0.3;
    this.fill(Ground.Chequer, [
      track.pointBeside(0, -half),
      track.pointBeside(1.2, -half),
      track.pointBeside(1.2, half),
      track.pointBeside(0, half),
    ]);
    for (let slot = 0; slot < 20; slot++) {
      const d = -8 - slot * 8;
      const side = slot % 2 === 0 ? -2.6 : 2.6;
      this.line(
        Ground.Line,
        [
          track.pointBeside(d - 2.2, side - 1.3),
          track.pointBeside(d, side - 1.3),
          track.pointBeside(d, side + 1.3),
          track.pointBeside(d - 2.2, side + 1.3),
        ],
        0.3,
      );
    }
  }

  private fill(kind: Ground, pts: readonly Pt[]): void {
    this.add(kind, pts, 0);
  }

  private line(kind: Ground, pts: readonly Pt[], widthMetres: number): void {
    this.add(kind, pts, widthMetres * VOX_PER_M);
  }

  private add(kind: Ground, pts: readonly Pt[], stroke: number): void {
    if (pts.length < 2) return;
    const flat = new Float32Array(pts.length * 2);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    pts.forEach((p, i) => {
      const x = p[0] * VOX_PER_M;
      const y = p[1] * VOX_PER_M;
      flat[i * 2] = x;
      flat[i * 2 + 1] = y;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    });
    const m = stroke / 2 + 1;
    this.layers[kind]?.push({ pts: flat, stroke, x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m });
  }
}
