import { describe, expect, it } from 'vitest';
import { fx } from '@/core/units';
import { buildConcreteBarrier, buildPlasticBarrier } from '@/models/barriers';
import { BARRIER_SPONSORS, GANTRY_SPONSORS } from '@/brands/placement';
import { sponsor } from '@/models/brands';
import { MAIDEN_TOWER } from '@/models/maidenTower';
import { textWidth } from '@/models/pixelFont';
import { isPropId, PROP_IDS, PropCatalog } from '@/models/PropCatalog';
import { PROP_SPECS, voxSizeMetres } from '@/models/propSpecs';
import { BRAKE_DISTANCES, buildBrakeBoard, buildStartGantry } from '@/models/streetFurniture';
import {
  buildBush,
  buildCypress,
  buildDatePalm,
  buildOlive,
  buildPlaneTree,
  buildStonePine,
} from '@/models/trees';
import { Vox, VoxKind } from '@/voxel/Vox';
import { angleCount } from '@/render/BakedSprite';
import { SQUASH } from '@/render/projection';

const VOXEL_M = 0.125;

function count(v: Vox, wanted: (kind: number, colour: number) => boolean): number {
  let n = 0;
  for (let i = 0; i < v.kind.length; i++) if (wanted(v.kind[i] ?? 0, v.colour[i] ?? 0)) n++;
  return n;
}

const filled = (v: Vox): number => count(v, (kind) => kind !== VoxKind.Empty);

function same(a: Vox, b: Vox): boolean {
  if (a.sx !== b.sx || a.sy !== b.sy || a.sz !== b.sz) return false;
  for (let i = 0; i < a.kind.length; i++) {
    if (a.kind[i] !== b.kind[i]) return false;
    if (a.kind[i] && a.colour[i] !== b.colour[i]) return false;
  }
  return true;
}

/** Are the columns x = a and x = b of a volume the same from level z0 up? */
function sameColumn(v: Vox, a: number, b: number, z0: number): boolean {
  for (let z = z0; z < v.sz; z++)
    for (let y = 0; y < v.sy; y++) {
      if (v.kindAt(a, y, z) !== v.kindAt(b, y, z)) return false;
      if (v.kindAt(a, y, z) && v.colourAt(a, y, z) !== v.colourAt(b, y, z)) return false;
    }
  return true;
}

describe('prop catalogue', () => {
  it('builds a model for every id', () => {
    for (const id of PROP_IDS) expect(filled(PROP_SPECS[id].build()), id).toBeGreaterThan(0);
  });

  it('states the size of every model in metres', () => {
    for (const id of PROP_IDS) {
      const spec = PROP_SPECS[id];
      const size = voxSizeMetres(spec.build(), spec.scale);
      expect(spec.height, `${id} height`).toBe(size.height);
      expect(spec.length, `${id} length`).toBeLessThanOrEqual(size.length);
      expect(spec.width, `${id} width`).toBeLessThanOrEqual(size.width);
      // the volume is not much larger than the object, apart from the padding that centres the bastion
      expect(size.length - spec.length, `${id} slack`).toBeLessThanOrEqual(1.25);
    }
  });

  it('makes tiling pieces exactly as long as their spacing', () => {
    const tiling = PROP_IDS.filter((id) => PROP_SPECS[id].tiles);
    expect(tiling).toContain('fenceBarrier');
    for (const id of tiling) {
      const spec = PROP_SPECS[id];
      expect(spec.aligned, id).toBe(true);
      expect(spec.build().sx, id).toBe(Math.round((spec.length * 16) / spec.scale));
    }
  });

  it('gives round props one diameter and no front', () => {
    for (const id of PROP_IDS) {
      const spec = PROP_SPECS[id];
      if (spec.aligned) continue;
      expect(spec.length, id).toBe(spec.width);
      expect(spec.faces, id).toBe('none');
    }
  });

  it('answers questions about a prop without building it', () => {
    const info = new PropCatalog().info('concreteBarrier');
    expect(info).toMatchObject({
      length: 4,
      height: 1,
      aligned: true,
      tiles: true,
      faces: 'track',
    });
    expect(info.origin).toEqual({ x: 0, y: 0 });
  });

  it('has a fenced banner wall for every barrier sponsor and a gantry for every gantry sponsor', () => {
    const cap = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1);
    for (const s of BARRIER_SPONSORS) {
      const id = `adBarrier${cap(s)}`;
      expect(isPropId(id), id).toBe(true);
      if (!isPropId(id)) continue;
      expect(PROP_SPECS[id]).toMatchObject({ length: 4, height: 3.5, tiles: true, faces: 'track' });
    }
    for (const s of GANTRY_SPONSORS) expect(isPropId(`bannerGantry${cap(s)}`), s).toBe(true);
  });

  it('keeps the crowd grandstand an 8 x 12 m module', () => {
    expect(PROP_SPECS.grandstandCrowd).toMatchObject({ length: 8, width: 12, tiles: true });
    expect(PROP_SPECS.bigScreen.height).toBe(9);
    expect(PROP_SPECS.marshal0.height).toBe(1.75);
  });

  it('recognises ids', () => {
    expect(isPropId('maidenTower')).toBe(true);
    expect(isPropId('eiffelTower')).toBe(false);
  });
});

describe('real sizes', () => {
  it('Maiden Tower is 16.5 m across and 29.5 m high', () => {
    const v = PROP_SPECS.maidenTower.build();
    expect(MAIDEN_TOWER.radius * 2).toBe(16.5);
    expect(v.filledHeight() * VOXEL_M).toBe(29.5);
    // the cylinder: widest across y, where the buttress does not reach
    expect(v.sy * VOXEL_M).toBeGreaterThanOrEqual(16.5);
    expect(v.sy * VOXEL_M).toBeLessThanOrEqual(17);
  });

  it('Maiden Tower anchor puts the cylinder on its OSM centre', () => {
    const { anchor, cylinderOffset } = MAIDEN_TOWER;
    expect(anchor.x + cylinderOffset.x).toBeCloseTo(-491.39, 6);
    expect(anchor.y + cylinderOffset.y).toBeCloseTo(316.8, 6);
    // the buttress runs east, so the model centre lies east of the cylinder centre
    expect(cylinderOffset.x).toBeLessThan(-4);
    expect(cylinderOffset.y).toBe(0);
    expect(PROP_SPECS.maidenTower.origin).toEqual(cylinderOffset);
  });

  it('Maiden Tower is hollow, to keep it cheap', () => {
    const v = PROP_SPECS.maidenTower.build();
    expect(filled(v)).toBeLessThan(0.08 * v.sx * v.sy * v.sz);
  });

  it('concrete block is 4 m x 1 m, the fence reaches 3.5 m', () => {
    const block = buildConcreteBarrier();
    expect([block.sx, block.filledHeight()]).toEqual([fx(4), fx(1)]);
    expect(block.sy / 16).toBeCloseTo(0.6, 1);
    expect(buildConcreteBarrier({ fence: true }).filledHeight()).toBe(fx(3.5));
  });

  it('people are 1.75 m, the TecPro wall 1.2 m, the lamp 9.5 m', () => {
    expect(PROP_SPECS.marshal0.height).toBe(1.75);
    expect(PROP_SPECS.photographer.height).toBe(1.75);
    expect(PROP_SPECS.tecproBarrier.height).toBeCloseTo(1.2, 1);
    expect(PROP_SPECS.streetLamp.height).toBe(9.5);
  });

  it('street lamp is 9 to 10 m, the grandstand 20 m long', () => {
    expect(PROP_SPECS.streetLamp.height).toBeGreaterThanOrEqual(9);
    expect(PROP_SPECS.streetLamp.height).toBeLessThanOrEqual(10);
    expect(PROP_SPECS.grandstand.length).toBe(20);
    expect(PROP_SPECS.cityWall.height).toBeGreaterThan(8);
    expect(PROP_SPECS.cityWall.height).toBeLessThan(10);
  });
});

describe('barriers tile', () => {
  it('the fence repeats every 2 m, so pieces can follow each other', () => {
    const v = buildConcreteBarrier({ fence: true, lengthM: 8 });
    for (let x = 0; x < fx(2); x++)
      expect(sameColumn(v, x, x + fx(2), fx(1)), `column ${String(x)}`).toBe(true);
  });

  it('has one fence post per 2 m and a mesh that leaves the fence open', () => {
    const v = buildConcreteBarrier({ fence: true });
    const fenceVoxels = (x: number, kind?: VoxKind): number => {
      let n = 0;
      for (let z = fx(1) + 1; z < v.sz; z++)
        for (let y = 0; y < v.sy; y++)
          if (kind === undefined ? v.kindAt(x, y, z) : v.kindAt(x, y, z) === kind) n++;
      return n;
    };
    const height = v.sz - fx(1) - 1;
    // a post is solid steel up its whole column, two voxels deep; the mesh is flat wire
    const posts = Array.from({ length: v.sx }, (_, x) => x).filter(
      (x) => fenceVoxels(x, VoxKind.Solid) >= 2 * height,
    );
    expect(posts).toEqual([0, 1, 32, 33]);
    const between = Array.from({ length: v.sx }, (_, x) => x)
      .filter((x) => !posts.includes(x))
      .map((x) => fenceVoxels(x));
    const open = between.reduce((sum, n) => sum + n, 0) / (between.length * 2 * height);
    expect(open).toBeLessThan(0.6);
  });

  it('a banner covers the track side only', () => {
    const plain = buildConcreteBarrier({ fence: true });
    const s = sponsor('qigilcim');
    const printed = buildConcreteBarrier({ fence: true, banner: s });
    const face = (v: Vox, y: number): number => v.colourAt(3, y, 7);
    const trackSide = (printed.sy + fx(0.625)) / 2 - 1;
    expect(face(printed, trackSide)).toBe(s.field);
    const back = (printed.sy - fx(0.625)) / 2;
    expect(face(printed, back)).toBe(face(plain, back));
    expect(printed.sx).toBe(plain.sx);
  });

  it('plastic blocks keep alternating across a joint', () => {
    const v = buildPlasticBarrier(4);
    const top = v.sz - 2;
    const colourOfBlock = (i: number): number => v.colourAt(i * fx(1) + 6, 2, top);
    expect(colourOfBlock(0)).toBe(colourOfBlock(2));
    expect(colourOfBlock(1)).toBe(colourOfBlock(3));
    expect(colourOfBlock(0)).not.toBe(colourOfBlock(1));
  });
});

describe('variants', () => {
  const builders = [buildDatePalm, buildPlaneTree, buildCypress, buildBush, buildStonePine];

  it('are deterministic', () => {
    for (const build of builders)
      for (let variant = 0; variant < 3; variant++)
        expect(same(build(variant), build(variant)), `${build.name} ${String(variant)}`).toBe(true);
  });

  it('olives come in two shapes, each stable', () => {
    expect(same(buildOlive(0), buildOlive(0))).toBe(true);
    expect(same(buildOlive(0), buildOlive(1))).toBe(false);
  });

  it('differ from each other', () => {
    for (const build of builders) {
      expect(same(build(0), build(1)), build.name).toBe(false);
      expect(same(build(1), build(2)), build.name).toBe(false);
    }
  });
});

describe('signs', () => {
  it('measures text', () => {
    expect(textWidth('')).toBe(0);
    expect(textWidth('50')).toBe(7);
    expect(textWidth('150')).toBe(11);
  });

  it('prints different digits on the three brake boards', () => {
    const ink = (v: Vox): number => count(v, (kind, colour) => kind !== 0 && colour === 0x1b1b20);
    const boards = BRAKE_DISTANCES.map((d) => ink(buildBrakeBoard(d)));
    expect(new Set(boards).size).toBe(4);
  });

  it('lights as many start pods as asked', () => {
    const lit = (n: number): number =>
      count(buildStartGantry({ lit: n }), (kind) => kind === VoxKind.Emissive);
    expect(lit(0)).toBe(0);
    expect(lit(1)).toBeGreaterThan(0);
    expect(lit(5)).toBe(5 * lit(1));
  });
});

describe('big props turn smoothly with the view', () => {
  /** Game pixels the far end of a prop jumps when the view turns by one baked angle (as BakedSprite bakes). */
  const rimStep = (id: (typeof PROP_IDS)[number]): number => {
    const spec = PROP_SPECS[id];
    const vox = spec.build();
    // the radius and cell of the shaded slices (one voxel of padding each side), see VoxelModel
    const R = Math.ceil(Math.hypot(vox.sx + 2, vox.sy + 2) / 2) + 1;
    const cell = (2 * R + 2) * (Math.ceil(2 * R * SQUASH) + vox.filledHeight() + 3);
    return (2 * Math.PI * R * spec.scale) / angleCount(spec.angles, R * spec.scale, cell);
  };

  it('stands and the fortress wall do not jump more than about 10 game pixels per baked angle', () => {
    for (const id of [
      'grandstand',
      'grandstandRoof',
      'grandstandCrowd',
      'cityWall',
      'cityWallShort',
      'cityWallTower',
      'cityGate',
    ] as const)
      expect(rimStep(id), id).toBeLessThanOrEqual(10);
  });
});
