import { describe, expect, it } from 'vitest';
import { bakuTrack, bakuWorld } from '@/world/baku';
import { pointInPolygon, PolygonIndex, distanceToPolyline } from '@/world/PolygonIndex';
import { PropCatalog, type PropId } from '@/models/PropCatalog';
import { bakuCorners, bakuPitLane } from '@/world/baku';
import { PALM_BELT } from '@/world/dressing/greenery';
import { MAX_POST_GAP } from '@/world/dressing/officials';
import { SIZE, TITLE_SPONSOR_INDEX, TITLE_SPONSOR_INDEX_B } from '@/world/dressing/types';
import { BARRIER_LENGTH, TrackDressing, type DressingKind } from '@/world/TrackDressing';
import { BARRIER_SETBACK, TrackWalls } from '@/world/TrackWalls';

describe('polygon helpers', () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ] as [number, number][];

  it('tells inside from outside', () => {
    expect(pointInPolygon(5, 5, square)).toBe(true);
    expect(pointInPolygon(15, 5, square)).toBe(false);
    const index = new PolygonIndex([square]);
    expect(index.contains(1, 9)).toBe(true);
    expect(index.contains(-1, 9)).toBe(false);
    expect(index.contains(500, 500)).toBe(false);
  });

  it('measures the distance to a line', () => {
    expect(
      distanceToPolyline(5, 3, [
        [0, 0],
        [10, 0],
      ]),
    ).toBeCloseTo(3);
    expect(
      distanceToPolyline(13, 4, [
        [0, 0],
        [10, 0],
      ]),
    ).toBeCloseTo(5);
  });
});

describe('TrackDressing on Baku', () => {
  const walls = new TrackWalls(bakuTrack);
  const options = { corners: bakuCorners, pitLane: bakuPitLane };
  const dressing = new TrackDressing(bakuTrack, walls, bakuWorld, options);
  const of = (kind: DressingKind) => dressing.placements.filter((p) => p.kind === kind);
  const replaced = new Set(dressing.replacedBuildings);
  const buildings = new PolygonIndex(
    bakuWorld.buildings.filter((b) => b.id === null || !replaced.has(b.id)).map((b) => b.poly),
  );
  const water = new PolygonIndex([...bakuWorld.sea, ...bakuWorld.water]);
  const overTrack = new Set<DressingKind>(['startLights', 'bannerGantry']);

  it('lines both sides of the lap with barrier blocks', () => {
    const blocks = [...of('adBarrier'), ...of('barrierOpen')];
    const expected = (2 * bakuTrack.length) / BARRIER_LENGTH;
    // the left wall gives way to the pit lane where it leaves and joins the track
    expect(blocks.length).toBeGreaterThan(expected * 0.9);
    expect(blocks.length).toBeLessThan(expected * 1.1);
    expect(of('tecpro').length).toBeGreaterThan(100);
  });

  it('keeps everything off the asphalt', () => {
    for (const p of dressing.placements) {
      if (overTrack.has(p.kind)) continue;
      const at = bakuTrack.locate(p.x, p.y);
      const edge = bakuTrack.widthAt(at.d) / 2;
      expect(Math.abs(at.offset), `${p.kind} at ${String(Math.round(at.d))} m`).toBeGreaterThan(
        // a straight block across the inside of a tight corner cuts in a little
        edge + BARRIER_SETBACK - 1,
      );
    }
  });

  it('puts nothing inside a building or in the water', () => {
    // barrier blocks follow the wall line; where a mapped building touches the kerb a block or two cut into it
    const walled = new Set<DressingKind>(['adBarrier', 'barrierOpen', 'tecpro']);
    const cut = dressing.placements.filter(
      (p) => walled.has(p.kind) && buildings.contains(p.x, p.y),
    );
    expect(cut.length).toBeLessThan(6);
    for (const p of dressing.placements) {
      if (overTrack.has(p.kind) || walled.has(p.kind)) continue;
      expect(
        buildings.contains(p.x, p.y),
        `${p.kind} at ${String(Math.round(p.x))}, ${String(Math.round(p.y))}`,
      ).toBe(false);
      expect(water.contains(p.x, p.y)).toBe(false);
    }
  });

  it('runs sponsors per stretch: long runs of one banner', () => {
    // the two halves of the title sponsor's name on the pit wall are one banner
    const sponsorOf = (v: number | undefined): number | undefined =>
      v === TITLE_SPONSOR_INDEX_B ? TITLE_SPONSOR_INDEX : v;
    const banners = of('adBarrier');
    let changes = 0;
    for (let i = 1; i < banners.length; i++)
      if (sponsorOf(banners[i]?.variant) !== sponsorOf(banners[i - 1]?.variant)) changes++;
    expect(new Set(banners.map((b) => b.variant)).size).toBeGreaterThan(3);
    // a run is on average at least 60 m (15 blocks), openings and TecPro zones included
    expect(banners.length / Math.max(1, changes)).toBeGreaterThan(15);
  });

  it('builds the pit straight: pit garages, start lights, main stand opposite', () => {
    expect(of('pitBuilding').length).toBeGreaterThan(30);
    expect(of('startLights')).toHaveLength(1);
    expect(of('grandstandRoof').length).toBeGreaterThan(5);
    for (const p of of('pitBuilding')) expect(bakuTrack.locate(p.x, p.y).offset).toBeLessThan(0);
    for (const p of of('grandstandRoof'))
      expect(bakuTrack.locate(p.x, p.y).offset).toBeGreaterThan(0);
  });

  it('turns every stand and screen to face the track', () => {
    for (const p of [
      ...of('grandstand'),
      ...of('grandstandRoof'),
      ...of('crowdStand'),
      ...of('bigScreen'),
    ]) {
      // the front (+y in the model) looks to the right of the angle
      const fx = p.x - Math.sin(p.angle) * 3;
      const fy = p.y + Math.cos(p.angle) * 3;
      const here = Math.abs(bakuTrack.locate(p.x, p.y).offset);
      expect(Math.abs(bakuTrack.locate(fx, fy).offset)).toBeLessThan(here);
    }
  });

  it('keeps marshal posts at most MAX_POST_GAP apart', () => {
    const ds = of('marshalPost')
      .map((p) => bakuTrack.locate(p.x, p.y).d)
      .sort((a, b) => a - b);
    expect(ds.length).toBeGreaterThan(20);
    for (let i = 0; i < ds.length; i++) {
      const a = ds[i] ?? 0;
      const b = ds[(i + 1) % ds.length] ?? 0;
      const gap = (b - a + bakuTrack.length) % bakuTrack.length;
      expect(gap, `after ${String(Math.round(a))} m`).toBeLessThan(MAX_POST_GAP + 20);
    }
  });

  it('plants palms only on the seafront, and only a few', () => {
    const palms = of('palm');
    const trees = [...palms, ...of('plane'), ...of('pine'), ...of('olive'), ...of('cypress')];
    expect(palms.length).toBeGreaterThan(20);
    expect(palms.length).toBeLessThan(trees.length * 0.1);
    for (const p of palms) {
      const shore = Math.min(
        ...bakuWorld.coastline.map((line) => distanceToPolyline(p.x, p.y, line)),
      );
      expect(shore).toBeLessThan(PALM_BELT + 10);
    }
  });

  it('puts brake boards before the big stops', () => {
    expect(of('board100').length).toBeGreaterThan(3);
    expect(Math.abs(of('board150').length - of('board50').length)).toBeLessThanOrEqual(1);
  });

  it('is the same every time', () => {
    const again = new TrackDressing(bakuTrack, walls, bakuWorld, options);
    expect(again.placements).toEqual(dressing.placements);
  });
});

describe('PropCatalog footprints the dressing assumes', () => {
  const catalog = new PropCatalog();
  it('match the prop specs', () => {
    const pairs: [PropId, { length: number; depth: number }][] = [
      ['adBarrierQigilcim', SIZE.block],
      ['tecproBarrier', SIZE.tecpro],
      ['grandstand', SIZE.grandstand],
      ['grandstandCrowd', SIZE.crowdStand],
      ['pitBuilding', SIZE.pitBuilding],
      ['tent', SIZE.tent],
      ['bigScreen', SIZE.bigScreen],
      ['bannerGantryZogal', SIZE.gantry],
    ];
    for (const [id, size] of pairs) {
      const info = catalog.info(id);
      expect(info.length, id).toBeCloseTo(size.length, 1);
      expect(info.width, id).toBeCloseTo(size.depth, 1);
    }
  });
});
