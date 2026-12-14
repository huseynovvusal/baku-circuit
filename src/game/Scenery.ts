import { MAIDEN_TOWER } from '@/models/maidenTower';
import { PropCatalog, type PropId } from '@/models/PropCatalog';
import { PropLayer, type PropPlacement } from '@/render/PropLayer';
import { BuildingRenderer, DEFAULT_SKIP_NAMES, type RevealPoint } from '@/render/buildings';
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

/**
 * Map buildings that a voxel model stands on instead. The Maiden Tower is skipped by name; the two thin
 * fortress-wall ways (way/1502989778, way/1502989779) stay with the building layer, which draws them as a
 * crenellated wall, as long as no voxel wall model exists.
 */
const BAKU_SKIP_NAMES: readonly string[] = [...DEFAULT_SKIP_NAMES];
const BAKU_SKIP_IDS: readonly string[] = [];

/** Builds the scene layers of everything that stands around the Baku track. */
export class Scenery {
  readonly layers: SceneLayer[];
  readonly buildings: BuildingRenderer;

  /**
   * @param cars positions (metres) the buildings must never hide, usually the simulation's car list. The
   *   array is read again every frame, so a live list that is updated in place keeps working.
   */
  constructor(
    track: Track,
    walls: TrackWalls,
    world: WorldFile,
    cars: readonly RevealPoint[] = [],
  ) {
    const catalog = new PropCatalog();
    const dressing = new TrackDressing(track, walls, world);
    this.buildings = new BuildingRenderer(world.buildings, {
      skipNames: BAKU_SKIP_NAMES,
      skipIds: BAKU_SKIP_IDS,
    });
    this.buildings.setReveal(cars);
    this.layers = [
      new PropLayer(dressing.placements, (p) => catalog.get(modelFor(p))),
      new PropLayer(BAKU_LANDMARKS, (p) => catalog.get(p.prop)),
      this.buildings,
    ];
  }

  /** Points the buildings must not hide from now on (they fade when standing in front of one). */
  reveal(points: readonly RevealPoint[]): void {
    this.buildings.setReveal(points);
  }
}
