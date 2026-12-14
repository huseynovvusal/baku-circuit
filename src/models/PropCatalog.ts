import { BakedSprite } from '@/render/BakedSprite';
import { VoxelModel } from '@/voxel/VoxelModel';
import { PROP_SPECS, type PropId, type PropInfo, type PropSpec } from './propSpecs';

export {
  PROP_IDS,
  isPropId,
  type PropFacing,
  type PropId,
  type PropInfo,
  type PropScale,
} from './propSpecs';

/** Shade and slice the voxel model of a prop with the settings from its spec. Needs a canvas. */
export function propModel(spec: PropSpec): VoxelModel {
  return VoxelModel.fromVox(spec.build(), {
    outline: spec.outline,
    castsShadow: spec.shadow,
    grain: spec.grain,
  });
}

/** The three stages of a bake, one per call to next(), so a long queue can be spread over many frames. */
function* bakeStages(spec: PropSpec): Generator<void, BakedSprite, void> {
  const vox = spec.build();
  yield;
  const model = VoxelModel.fromVox(vox, {
    outline: spec.outline,
    castsShadow: spec.shadow,
    grain: spec.grain,
  });
  yield;
  // round things (trees) are drawn from the same side whatever way the camera faces: no jumps when it turns
  const sprite = new BakedSprite(model, spec.angles, spec.scale, { followsView: spec.aligned });
  // the sprite is all that is drawn from now on; the slices of a big model take tens of megabytes
  model.release();
  return sprite;
}

type IdleCallback = (deadline: { timeRemaining(): number }) => void;
interface IdleHost {
  requestIdleCallback?: (cb: IdleCallback, opts?: { timeout: number }) => number;
}

/**
 * Hands out the baked sprite of every track-side prop. A sprite is built the first time it is asked for,
 * unless it was baked ahead with `preload` (in the background) or `warm` (in slices the caller times).
 */
export class PropCatalog {
  private readonly sprites = new Map<PropId, BakedSprite>();
  private readonly pending = new Map<PropId, Generator<void, BakedSprite, void>>();
  private readonly queue: PropId[] = [];
  private scheduled = false;

  get(id: PropId): BakedSprite {
    let sprite = this.sprites.get(id);
    if (!sprite) {
      const started = this.pending.get(id);
      sprite = finish(started ?? bakeStages(PROP_SPECS[id]));
      this.pending.delete(id);
      this.sprites.set(id, sprite);
    }
    return sprite;
  }

  has(id: PropId): boolean {
    return this.sprites.has(id);
  }

  /** Size and placement rules of a prop. Does not build anything. */
  info(id: PropId): PropInfo {
    return PROP_SPECS[id];
  }

  /** Ids still waiting to be baked. */
  get waiting(): number {
    return this.queue.length;
  }

  /**
   * Queue props for baking (duplicates and baked ones are skipped) and bake them in the background, in
   * idle time between frames, `budgetMs` at a time. Call once with every id the scene will draw.
   */
  preload(ids: Iterable<PropId>, budgetMs = 4): void {
    this.enqueue(ids);
    this.schedule(budgetMs);
  }

  /**
   * Bake queued props for about `budgetMs`, then return; true once the queue is empty. Work is cut between
   * the stages of a bake (build, shade, bake), so one stage of a very big model can overrun the budget.
   */
  warm(
    ids: Iterable<PropId> = [],
    budgetMs = 4,
    now: () => number = () => performance.now(),
  ): boolean {
    this.enqueue(ids);
    const t0 = now();
    while (this.queue.length > 0 && now() - t0 < budgetMs) {
      const id = this.queue[0];
      if (id === undefined) break;
      if (this.sprites.has(id)) {
        this.queue.shift();
        continue;
      }
      let stages = this.pending.get(id);
      if (!stages) {
        stages = bakeStages(PROP_SPECS[id]);
        this.pending.set(id, stages);
      }
      const r = stages.next();
      if (r.done) {
        this.sprites.set(id, r.value);
        this.pending.delete(id);
        this.queue.shift();
      }
    }
    return this.queue.length === 0;
  }

  private enqueue(ids: Iterable<PropId>): void {
    for (const id of ids)
      if (!this.sprites.has(id) && !this.queue.includes(id)) this.queue.push(id);
  }

  private schedule(budgetMs: number): void {
    if (this.scheduled || this.queue.length === 0 || typeof window === 'undefined') return;
    this.scheduled = true;
    const host = window as unknown as IdleHost;
    const run = (deadline?: { timeRemaining(): number }): void => {
      this.scheduled = false;
      const budget = deadline
        ? Math.max(1, Math.min(budgetMs, deadline.timeRemaining()))
        : budgetMs;
      if (!this.warm([], budget)) this.schedule(budgetMs);
    };
    if (host.requestIdleCallback) host.requestIdleCallback(run, { timeout: 250 });
    else setTimeout(run, 16);
  }
}

function finish(stages: Generator<void, BakedSprite, void>): BakedSprite {
  for (;;) {
    const r = stages.next();
    if (r.done) return r.value;
  }
}
