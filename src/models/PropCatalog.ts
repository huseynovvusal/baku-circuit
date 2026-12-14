import { COARSE_SCALE } from '@/core/units';
import { BakedSprite } from '@/render/BakedSprite';
import { VoxelModel } from '@/voxel/VoxelModel';
import { PROP_SPECS, type PropId, type PropInfo, type PropSpec } from './propSpecs';

export { PROP_IDS, isPropId, type PropFacing, type PropId, type PropInfo } from './propSpecs';

/** Shade and slice the voxel model of a prop with the settings from its spec. Needs a canvas. */
export function propModel(spec: PropSpec): VoxelModel {
  return VoxelModel.fromVox(spec.build(), {
    outline: spec.outline,
    castsShadow: spec.shadow,
    grain: spec.grain,
  });
}

/** Hands out the baked sprite of every track-side prop. A sprite is built the first time it is asked for. */
export class PropCatalog {
  private readonly sprites = new Map<PropId, BakedSprite>();

  get(id: PropId): BakedSprite {
    let sprite = this.sprites.get(id);
    if (!sprite) {
      const spec = PROP_SPECS[id];
      const model = propModel(spec);
      // scenery models are built on the coarse grid
      sprite = new BakedSprite(model, spec.angles, COARSE_SCALE);
      // the sprite is all that is drawn from now on; the slices of a big model take tens of megabytes
      model.release();
      this.sprites.set(id, sprite);
    }
    return sprite;
  }

  /** Size and placement rules of a prop. Does not build anything. */
  info(id: PropId): PropInfo {
    return PROP_SPECS[id];
  }
}
