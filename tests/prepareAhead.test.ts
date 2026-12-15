import { afterEach, describe, expect, it, vi } from 'vitest';
import { compoundOf } from '@/models/car/rig';
import { LIVERIES } from '@/models/car/liveries';
import { RoofPainter } from '@/render/buildings/RoofPainter';
import { plainSkin } from '@/render/buildings/skins';
import { bandOf, buildCarRig, rigOf } from '@/render/car/CarRig';
import { COMPOUNDS } from '@/sim/Tyres';
import { VoxelModel } from '@/voxel/VoxelModel';

describe('tyre looks made ahead of time', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prepare makes one model per call, and withTyres then makes none', () => {
    // no canvas in the tests: every model is a stand-in, counted
    const made = vi.spyOn(VoxelModel, 'fromVox').mockImplementation(() => ({}) as VoxelModel);
    const livery = LIVERIES[3];
    if (!livery) throw new Error('no livery');
    const rig = buildCarRig(livery);
    expect(rigOf(livery)).toBe(rig);
    const other = COMPOUNDS.find((c) => bandOf(c) !== compoundOf(livery));
    if (!other) throw new Error('no other compound');
    const own = COMPOUNDS.find((c) => bandOf(c) === compoundOf(livery));
    if (own) expect(rig.prepare(own)).toBe(true);
    let steps = 0;
    for (let before = made.mock.calls.length; !rig.prepare(other); steps++) {
      expect(made.mock.calls.length).toBe(before + 1);
      before = made.mock.calls.length;
    }
    // at least the three whole-car models (the wheels may be shared with an earlier rig)
    expect(steps).toBeGreaterThanOrEqual(3);
    const calls = made.mock.calls.length;
    const look = rig.withTyres(other);
    expect(made.mock.calls.length).toBe(calls);
    expect(rig.withTyres(other)).toBe(look);
    expect(rig.prepare(other)).toBe(true);
  });
});

describe('roof painted in parts', () => {
  it('colours the same pixels row band by row band as in one go', () => {
    const w = 37;
    const h = 23;
    const mask = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      mask[i * 4] = (i * 7) % 3 === 0 ? 0 : 255;
      mask[i * 4 + 1] = i % 5 === 0 ? 255 : 0;
      mask[i * 4 + 2] = i % 7 === 0 ? 255 : 0;
    }
    const spec = plainSkin(0x998877).roof;
    const whole = mask.slice();
    RoofPainter.colour(whole, w, 0, h, spec, 42);
    const parts = mask.slice();
    for (let y = 0; y < h; y += 4) RoofPainter.colour(parts, w, y, Math.min(h, y + 4), spec, 42);
    expect(parts).toEqual(whole);
  });
});
