import { describe, expect, it } from 'vitest';
import { PERIMETER_SPONSORS } from '@/brands/placement';
import { buildConcreteBarrier, BOARD_SEPARATOR } from '@/models/barriers';
import { sponsor } from '@/models/brands';
import { buildBigScreen, buildPitBuilding, readableInk } from '@/models/paddock';
import { onWall, WALL_LIVERIES } from '@/models/propSpecs';
import type { BakedSprite } from '@/render/BakedSprite';
import type { FollowCamera } from '@/render/FollowCamera';
import { PropLayer, type PropPlacement } from '@/render/PropLayer';
import type { SceneItem } from '@/render/Scene';
import { fx } from '@/core/units';
import { bakuCorners, bakuPitLane, bakuTrack, bakuWorld } from '@/world/baku';
import { TrackDressing } from '@/world/TrackDressing';
import { TrackWalls } from '@/world/TrackWalls';

describe('wall boards', () => {
  it('gives every perimeter sponsor a strong Baku field colour', () => {
    const fields = new Set([0xc8202f, 0x0a3d8f, 0x111216, 0x1b2240]);
    for (const id of PERIMETER_SPONSORS) {
      const l = WALL_LIVERIES[id];
      expect(l, id).toBeDefined();
      expect(fields.has(l?.field ?? 0), id).toBe(true);
      expect(onWall(sponsor(id)).field).toBe(l?.field);
    }
  });

  it('parts the boards with a thin purple band', () => {
    const v = buildConcreteBarrier({ fence: true, banner: onWall(sponsor('mesel')) });
    // find the printed face: the outermost layer of the block that carries the field colour
    let face = -1;
    for (let y = v.sy - 1; y >= 0 && face < 0; y--)
      if (v.colourAt(fx(2), y, 4) === 0xc8202f) face = y;
    expect(face).toBeGreaterThan(0);
    expect(v.colourAt(0, face, 4)).toBe(BOARD_SEPARATOR);
    expect(v.colourAt(fx(4) - 1, face, 4)).toBe(BOARD_SEPARATOR);
    expect(v.colourAt(fx(1), face, 4)).not.toBe(BOARD_SEPARATOR);
  });
});

describe('pit building', () => {
  const team = { text: 'ALOV', ink: 0xff7a1a, field: 0x9a1b2f, stripe: 0xffd23a };

  it('has a flat roof carrying the team sign, its name in a readable ink', () => {
    const v = buildPitBuilding(team, team.field);
    const ink = readableInk(team.field, team.ink);
    const z = v.sz - 2;
    const colours = new Map<number, number>();
    for (let x = 0; x < v.sx; x++)
      for (let y = 0; y < v.sy - 3; y++) {
        const c = v.colourAt(x, y, z);
        colours.set(c, (colours.get(c) ?? 0) + 1);
      }
    // the field covers most of the roof, the name a good part of it
    expect(colours.get(team.field) ?? 0).toBeGreaterThan(v.sx * v.sy * 0.3);
    expect(colours.get(ink) ?? 0).toBeGreaterThan(200);
    // flat: the same roof height at both ends of the bay, so bays join into one block
    expect(v.kindAt(0, 20, z)).toBe(v.kindAt(v.sx - 1, 20, z));
  });

  it('picks white or black ink when the team ink does not stand out', () => {
    expect(readableInk(0x9a1b2f, 0xa02030)).toBe(0xf4f2ec);
    expect(readableInk(0xf0f0e0, 0xe8e8d8)).toBe(0x14161c);
    expect(readableInk(0x101010, 0xffffff)).toBe(0xffffff);
  });

  it('shows the running order on the big screen', () => {
    const plain = buildBigScreen([]);
    const listed = buildBigScreen([{ code: 'NUR', colour: 0x12a5c8 }]);
    let differs = 0;
    for (let x = 0; x < plain.sx; x++)
      for (let z = 0; z < plain.sz; z++)
        if (plain.colourAt(x, plain.sy - 1, z) !== listed.colourAt(x, listed.sy - 1, z)) differs++;
    expect(differs).toBeGreaterThan(15);
  });
});

describe('fading as one structure', () => {
  const walls = new TrackWalls(bakuTrack);
  const dressing = new TrackDressing(bakuTrack, walls, bakuWorld, {
    corners: bakuCorners,
    pitLane: bakuPitLane,
  });

  it('groups the modules of a stand run and the pit bays', () => {
    const stands = dressing.placements.filter(
      (p) => p.kind === 'grandstand' || p.kind === 'grandstandRoof' || p.kind === 'crowdStand',
    );
    expect(stands.every((p) => p.group !== undefined)).toBe(true);
    const groups = new Set(stands.map((p) => p.group));
    expect(groups.size).toBeLessThan(stands.length);
    const bays = dressing.placements.filter((p) => p.kind === 'pitBuilding');
    expect(new Set(bays.map((p) => p.group)).size).toBe(1);
  });

  it('fades every piece of a group when one piece covers a car', () => {
    const alphas: number[] = [];
    const sprite = {
      reachX: 10,
      reachUp: 100,
      reachDown: 5,
      followsView: true,
      draw: (ctx: { globalAlpha: number }) => alphas.push(ctx.globalAlpha),
      drawShadow: () => undefined,
    } as unknown as BakedSprite;
    const cam = {
      phi: 0,
      screenX: (x: number) => x,
      screenY: (_x: number, y: number) => y,
      toWorld: (sx: number, sy: number) => [sx, sy],
    } as unknown as FollowCamera;
    const at = (x: number, group?: number): PropPlacement => ({ x, y: 50, angle: 0, group });
    const layer = new PropLayer([at(10, 1), at(30, 1), at(60)], () => sprite);
    const items: SceneItem[] = [];
    layer.collect(cam, 100, 100, items);
    expect(items).toHaveLength(3);
    // the scene marks only the first piece as standing in front of a car
    const first = items.find((i) => (i as unknown as { at: PropPlacement }).at.x === 10);
    if (first) first.fade = true;
    const ctx = { globalAlpha: 1 } as unknown as CanvasRenderingContext2D;
    for (const it of items) it.draw(ctx, cam);
    // both pieces of group 1 are drawn faded, the lone prop solid
    expect(alphas.filter((a) => a < 1)).toHaveLength(2);
    expect(alphas.filter((a) => a === 1)).toHaveLength(1);
  });
});
