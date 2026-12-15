import { PX_PER_M } from '@/core/units';
import type { Pt } from '../types';

/** Ground pixels per metre: the ground is painted at full detail, one texel per game pixel. */
export const GROUND_PX_PER_M = PX_PER_M;

/** What the ground is made of at a pixel. Later entries are painted over earlier ones. */
export const enum Surface {
  Paving = 0,
  Sea,
  Grass,
  Pool,
  Promenade,
  Street,
  Footprint,
  Pit,
  Track,
}
export const SURFACE_KINDS = 9;

/** Paint and fittings laid over a surface. 0 = none. Later entries are painted over earlier ones. */
export const enum Paint {
  None = 0,
  /** resurfaced rectangle of asphalt */
  Patch,
  /** worn lane dashes of the public road under the race surface */
  LaneFade,
  /** centre dashes of a city street */
  StreetDash,
  /** zebra crossing stripe */
  Zebra,
  Manhole,
  /** painted run-off: green escape beside the kerb, red and white stripes, white chevrons */
  RunGreen,
  RunWhite,
  RunRed,
  /** white track paint: edge lines, start line, grid boxes and numbers, pit lines */
  Line,
  /** dark squares of the chequered finish band (over Line) */
  Chequer,
  KerbRed,
  KerbWhite,
}
export const PAINT_KINDS = 13;

/** A filled polygon or a stroked line, in ground pixels, with its bounding box. */
export interface GroundShape {
  readonly pts: Float32Array;
  /** 0 = filled polygon, otherwise the stroke width in pixels */
  readonly stroke: number;
  /** stroke caps: butt for dashes, round elsewhere */
  readonly butt: boolean;
  /** channel strength for additive layers (rubber), 1..255 */
  readonly weight: number;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Where shape builders put their shapes, in metres. */
export interface GroundSink {
  fill(kind: Paint, pts: readonly Pt[]): void;
  line(kind: Paint, pts: readonly Pt[], widthMetres: number, butt?: boolean): void;
  surface(kind: Surface, pts: readonly Pt[], widthMetres?: number): void;
  /** a stroke of rubber laid down by tyres; weights add up, 255 = darkest */
  rubber(pts: readonly Pt[], widthMetres: number, weight: number): void;
}
