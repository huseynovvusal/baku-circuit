import { MAIDEN_TOWER } from '@/models/maidenTower';
import { PropCatalog, type PropId } from '@/models/PropCatalog';
import { PropLayer, type PropPlacement } from '@/render/PropLayer';
import type { SceneLayer } from '@/render/Scene';
import type { Track } from '@/world/track';
import { TrackDressing, type DressingKind, type Placement } from '@/world/TrackDressing';
import type { TrackWalls } from '@/world/TrackWalls';
import type { WorldFile } from '@/world/types';

/** Which models a kind of track-side object may use; the placement's variant picks one. */
const MODELS: Readonly<Record<DressingKind, readonly PropId[]>> = {
  barrier: ['fenceBarrier'],
  lamp: ['streetLamp'],
  board150: ['brakeBoard150'],
  board100: ['brakeBoard100'],
  board50: ['brakeBoard50'],
  marshal: ['marshalPost'],
  gantry: ['startGantry0'],
  palm: ['palm0', 'palm1', 'palm2'],
  broadleaf: ['plane0', 'plane1', 'plane2'],
  cypress: ['cypress0', 'cypress1', 'cypress2'],
  bush: ['bush0', 'bush1', 'bush2'],
};

export function modelFor(p: Placement): PropId {
  const options = MODELS[p.kind];
  return options[Math.abs(p.variant) % options.length] ?? 'bush0';
}

interface Landmark extends PropPlacement {
  readonly prop: PropId;
}

/** One-off models standing at their real positions. */
const BAKU_LANDMARKS: readonly Landmark[] = [
  { prop: 'maidenTower', x: MAIDEN_TOWER.anchor.x, y: MAIDEN_TOWER.anchor.y, angle: 0 },
];

/** Builds the scene layers of everything that stands around the Baku track. */
export class Scenery {
  readonly layers: SceneLayer[];

  constructor(track: Track, walls: TrackWalls, world: WorldFile) {
    const catalog = new PropCatalog();
    const dressing = new TrackDressing(track, walls, world);
    this.layers = [
      new PropLayer(dressing.placements, (p) => catalog.get(modelFor(p))),
      new PropLayer(BAKU_LANDMARKS, (p) => catalog.get(p.prop)),
    ];
  }
}
