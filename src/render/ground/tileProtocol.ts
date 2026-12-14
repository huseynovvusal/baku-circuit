import type { GroundShape } from '@/world/GroundPlan';

/** Messages to the ground tile worker. */
export type TileRequest =
  | {
      readonly type: 'layers';
      readonly surfaces: readonly (readonly GroundShape[])[];
      readonly paints: readonly (readonly GroundShape[])[];
      readonly rubber: readonly GroundShape[];
    }
  | { readonly type: 'tile'; readonly cx: number; readonly cy: number };

/** A painted tile coming back: S x S pixels as RGBA ImageData words. */
export interface TileReply {
  readonly cx: number;
  readonly cy: number;
  readonly pixels: Uint32Array<ArrayBuffer>;
}
