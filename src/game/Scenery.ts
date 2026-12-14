import { layFortress } from '@/models/landmarks/fortressWall';
import { MAIDEN_TOWER_PARTS } from '@/models/maidenTower';
import { PropCatalog, type PropId } from '@/models/PropCatalog';
import { PropLayer, type PropPlacement } from '@/render/PropLayer';
import { BuildingRenderer, DEFAULT_SKIP_NAMES, type RevealPoint } from '@/render/buildings';
import { MarshalLayer, type MarshalPlacement, type PostShow } from '@/render/MarshalLayer';
import type { FollowCamera } from '@/render/FollowCamera';
import type { SceneItem, SceneLayer } from '@/render/Scene';
import type { Track } from '@/world/track';
import {
  TrackDressing,
  type DressingKind,
  type DressingOptions,
  type Placement,
} from '@/world/TrackDressing';
import type { TrackWalls } from '@/world/TrackWalls';
import type { WorldFile } from '@/world/types';

/** Banner models in the order of BARRIER_SPONSORS (brands/placement.ts): the sponsor index of a placement. */
const AD_BARRIERS: readonly PropId[] = [
  'adBarrierQigilcim',
  'adBarrierMesel',
  'adBarrierLeylek',
  'adBarrierUlaq',
  'adBarrierArpali',
  'adBarrierQenaet',
  'adBarrierKorpu',
  'adBarrierIzli',
  'adBarrierVaxtex',
  // second half of the title sponsor's name on the pit wall (TITLE_SPONSOR_INDEX_B)
  'adBarrierVaxtexB',
];
/** Banner gantries in the order of GANTRY_SPONSORS (brands/placement.ts). */
const BANNER_GANTRIES: readonly PropId[] = [
  'bannerGantryZogal',
  'bannerGantryKismis',
  'bannerGantryCiskin',
];

/** Which models a kind of track-side object may use; the placement's variant picks one. */
const MODELS: Readonly<Record<DressingKind, readonly PropId[]>> = {
  adBarrier: AD_BARRIERS,
  barrierOpen: ['concreteBarrier'],
  fence: ['fenceBarrier'],
  tecpro: ['tecproBarrier'],
  grandstand: ['grandstand'],
  grandstandRoof: ['grandstandRoof'],
  crowdStand: ['grandstandCrowd'],
  crowd: ['crowd0', 'crowd1', 'crowd2'],
  bigScreen: ['bigScreen'],
  marshalPost: ['marshalPost'],
  marshal: ['marshal0'],
  flagMarshal: ['marshal2'],
  photographer: ['photographer'],
  board150: ['brakeBoard150'],
  board100: ['brakeBoard100'],
  board50: ['brakeBoard50'],
  startLights: ['startGantry0'],
  bannerGantry: BANNER_GANTRIES,
  // variant 0: a sponsor bay; 1..10: the garages of the ten teams (see dressing/pit.ts)
  pitBuilding: [
    'pitBuilding',
    'pitGarage0',
    'pitGarage1',
    'pitGarage2',
    'pitGarage3',
    'pitGarage4',
    'pitGarage5',
    'pitGarage6',
    'pitGarage7',
    'pitGarage8',
    'pitGarage9',
  ],
  tent: ['tent'],
  parasol: ['parasol'],
  lamp: ['streetLamp'],
  palm: ['palm0', 'palm1', 'palm2'],
  plane: ['plane0', 'plane1', 'plane2'],
  pine: ['pine0', 'pine1', 'pine2'],
  cypress: ['cypress0', 'cypress1', 'cypress2'],
  olive: ['olive0', 'olive1'],
  bush: ['bush0', 'bush1', 'bush2'],
};

function isMarshal(kind: DressingKind): boolean {
  return kind === 'marshalPost' || kind === 'marshal' || kind === 'flagMarshal';
}

export function modelFor(p: Placement): PropId {
  const options = MODELS[p.kind];
  return options[Math.abs(p.variant) % options.length] ?? 'bush0';
}

interface Landmark extends PropPlacement {
  readonly prop: PropId;
}

/**
 * One-off models standing at their real positions: the Maiden Tower and the Old City fortress wall with its
 * towers and the Double Gates (laid along the real wall line, see models/landmarks/fortressWall.ts).
 */
const BAKU_LANDMARKS: readonly Landmark[] = [
  { prop: 'maidenTowerBody', ...MAIDEN_TOWER_PARTS.body },
  { prop: 'maidenTowerButtress', ...MAIDEN_TOWER_PARTS.buttress },
  ...layFortress(),
];

/**
 * Map buildings that a voxel model stands on instead. The Maiden Tower is skipped by name, the two thin
 * fortress-wall ways (way/1502989778, way/1502989779) by id: the voxel wall stands there. The mapped pit
 * building is skipped too: the dressing finds it (TrackDressing.replacedBuildings) and puts the pit garages
 * there.
 */
const BAKU_SKIP_NAMES: readonly string[] = [...DEFAULT_SKIP_NAMES];
const BAKU_SKIP_IDS: readonly string[] = ['way/1502989778', 'way/1502989779'];

/** Big props baked while the game loads, before the first frame needs them. */
const PRELOAD: readonly PropId[] = [
  'maidenTowerBody',
  'maidenTowerButtress',
  'pitBuilding',
  'grandstand',
  'grandstandRoof',
  'grandstandCrowd',
  'startGantry0',
  'bigScreen',
];

/** Builds the scene layers of everything that stands around the Baku track. */
export class Scenery {
  readonly layers: SceneLayer[];
  readonly buildings: BuildingRenderer;
  readonly dressing: TrackDressing;
  readonly catalog = new PropCatalog();

  /**
   * @param cars positions (metres) the buildings must never hide, usually the simulation's car list. The
   *   array is read again every frame, so a live list that is updated in place keeps working.
   */
  constructor(
    track: Track,
    walls: TrackWalls,
    world: WorldFile,
    cars: readonly RevealPoint[] = [],
    options: DressingOptions = {},
  ) {
    const catalog = this.catalog;
    this.dressing = new TrackDressing(track, walls, world, options);
    this.buildings = new BuildingRenderer(world.buildings, {
      skipNames: BAKU_SKIP_NAMES,
      skipIds: [...BAKU_SKIP_IDS, ...this.dressing.replacedBuildings],
    });
    this.buildings.setReveal(cars);
    catalog.preload([...PRELOAD, ...BAKU_LANDMARKS.map((l) => l.prop)]);
    // the start gantry is drawn by its own layer: its lights follow the race
    const placements = this.dressing.placements;
    this.gantry = new GantryLayer(
      catalog,
      placements.filter((p) => p.kind === 'startLights'),
    );
    // the marshal posts and marshals by their own layer too: they show their sector's flag
    const marshals: MarshalPlacement[] = [];
    for (const p of placements)
      if (p.kind === 'marshalPost' || p.kind === 'marshal' || p.kind === 'flagMarshal')
        marshals.push({
          kind: p.kind,
          x: p.x,
          y: p.y,
          angle: p.angle,
          lapDistance: track.locate(p.x, p.y).d,
        });
    this.marshals = new MarshalLayer(catalog, marshals);
    this.posts = marshals
      .filter((m) => m.kind === 'marshalPost')
      .map((m) => m.lapDistance)
      .sort((a, b) => a - b);
    this.layers = [
      new PropWarmer(catalog, placements),
      new PropLayer(
        placements.filter((p) => p.kind !== 'startLights' && !isMarshal(p.kind)),
        (p) => catalog.get(modelFor(p)),
      ),
      this.gantry,
      this.marshals,
      new PropLayer(BAKU_LANDMARKS, (p) => catalog.get(p.prop)),
      this.buildings,
    ];
  }

  private readonly gantry: GantryLayer;
  private readonly marshals: MarshalLayer;
  /** lap metres of the marshal posts, in order: they start the marshal sectors */
  readonly posts: readonly number[];

  /** The flag the marshals show at a lap distance, read every frame. */
  showFlags(read: (lapDistance: number) => PostShow): void {
    this.marshals.flagAt = read;
  }

  /** What the start gantry shows, read every frame (red lights 0..5, green for the formation lap). */
  showLamps(read: () => GantryLamps): void {
    this.gantry.lamps = read;
  }

  /** Points the buildings must not hide from now on (they fade when standing in front of one). */
  reveal(points: readonly RevealPoint[]): void {
    this.buildings.setReveal(points);
  }
}

/** What the start gantry shows. */
export interface GantryLamps {
  readonly red: number;
  readonly green: boolean;
}

const GANTRY_MODELS: readonly PropId[] = [
  'startGantry0',
  'startGantry1',
  'startGantry2',
  'startGantry3',
  'startGantry4',
  'startGantry5',
  'startGantryGreen',
];

/** The start gantry with its lights as the race has them: one prop layer per lamp state, the right one drawn. */
class GantryLayer implements SceneLayer {
  lamps: () => GantryLamps = () => ({ red: 0, green: false });
  private readonly layers = new Map<PropId, PropLayer<Placement>>();
  private warmed = false;

  constructor(
    private readonly catalog: PropCatalog,
    private readonly placements: readonly Placement[],
  ) {}

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    if (this.placements.length === 0) return;
    if (!this.warmed) {
      this.warmed = true;
      this.catalog.warm(GANTRY_MODELS, 0);
    }
    const { red, green } = this.lamps();
    const id = green
      ? 'startGantryGreen'
      : (GANTRY_MODELS[Math.max(0, Math.min(5, red))] ?? 'startGantry0');
    let layer = this.layers.get(id);
    if (!layer) {
      layer = new PropLayer(this.placements, () => this.catalog.get(id));
      this.layers.set(id, layer);
    }
    layer.collect(cam, width, height, out);
  }
}

/** Cell size of the warm-up grid, metres. */
const WARM_CELL = 64;
/** Props this far around the point the camera looks at are baked ahead, metres. */
const WARM_REACH = 3;
/** Milliseconds of baking per frame while something is waiting. */
const WARM_BUDGET_MS = 3;

/**
 * Bakes the props around the camera a few milliseconds per frame, before they come into view, so that a
 * new model never stalls a frame. It draws nothing: it is a scene layer only to see the camera every frame.
 * The work per frame is a cell lookup unless the camera has moved into a new cell.
 */
class PropWarmer implements SceneLayer {
  private readonly cells = new Map<number, PropId[]>();
  private lastKey = Number.NaN;

  constructor(
    private readonly catalog: PropCatalog,
    placements: readonly Placement[],
  ) {
    const sets = new Map<number, Set<PropId>>();
    for (const p of placements) {
      const key = cellKey(Math.floor(p.x / WARM_CELL), Math.floor(p.y / WARM_CELL));
      let set = sets.get(key);
      if (!set) sets.set(key, (set = new Set()));
      set.add(modelFor(p));
    }
    for (const [key, set] of sets) this.cells.set(key, [...set]);
  }

  collect(cam: FollowCamera): void {
    const cx = Math.floor(cam.x / WARM_CELL);
    const cy = Math.floor(cam.y / WARM_CELL);
    const key = cellKey(cx, cy);
    if (key !== this.lastKey) {
      this.lastKey = key;
      // nearest cells first: the queue is baked in order
      for (const [i, j] of RING_ORDER) {
        const ids = this.cells.get(cellKey(cx + i, cy + j));
        if (ids) this.catalog.warm(ids, 0);
      }
    }
    if (this.catalog.waiting > 0) this.catalog.warm(NONE, WARM_BUDGET_MS);
  }
}

const NONE: readonly PropId[] = [];
const RING_ORDER: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = [];
  for (let j = -WARM_REACH; j <= WARM_REACH; j++)
    for (let i = -WARM_REACH; i <= WARM_REACH; i++) out.push([i, j]);
  return out.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
})();

function cellKey(cx: number, cy: number): number {
  return (cx + 32768) * 65536 + (cy + 32768);
}
