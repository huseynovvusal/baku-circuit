import { describe, expect, it } from 'vitest';
import { archTop, buildCityGate, GATE_BAY_M } from '@/models/landmarks/cityGate';
import {
  DOUBLE_GATES,
  FORTRESS_LINE,
  FORTRESS_TOWERS,
  layFortress,
  type FortressPiece,
} from '@/models/landmarks/fortressWall';
import { BASTION_RADIUS_M, WALL_THICKNESS_M } from '@/models/oldCityWall';
import { PROP_SPECS } from '@/models/propSpecs';
import { bakuTrack, bakuWorld } from '@/world/baku';

const pieces = layFortress();

/** Footprint of a piece across the wall: metres to the town side (negative) and to the outside. */
function across(p: FortressPiece): [number, number] {
  const half = PROP_SPECS[p.prop].width / 2;
  if (p.prop === 'cityWallTower')
    return [-WALL_THICKNESS_M / 2 - 0.125, WALL_THICKNESS_M / 2 + BASTION_RADIUS_M + 0.125];
  return [-half, half];
}

/** Points on the outline and inside of a piece's footprint, world metres. */
function footprint(p: FortressPiece, step = 0.5, fromW?: number): [number, number][] {
  const L = PROP_SPECS[p.prop].length;
  const [w0full, w1] = across(p);
  const w0 = fromW ?? w0full;
  const tower = p.prop === 'cityWallTower';
  const c = Math.cos(p.angle);
  const s = Math.sin(p.angle);
  const out: [number, number][] = [];
  for (let u = -L / 2; u <= L / 2 + 1e-9; u += step)
    for (let w = w0; w <= w1 + 1e-9; w += step) {
      // a tower is the wall strip plus a half disc in front of it
      const disc = w - WALL_THICKNESS_M / 2;
      if (tower && disc > 0 && Math.hypot(u, disc) > BASTION_RADIUS_M + 0.125) continue;
      out.push([p.x + u * c - w * s, p.y + u * s + w * c]);
    }
  return out;
}

describe('Old City fortress wall', () => {
  it('lays plain pieces, towers and the two gate bays', () => {
    const count = (prop: FortressPiece['prop']): number =>
      pieces.filter((p) => p.prop === prop).length;
    expect(count('cityGate')).toBe(2);
    expect(count('cityWallTower')).toBe(FORTRESS_TOWERS.length);
    expect(count('cityWall')).toBeGreaterThan(50);
    for (const p of pieces) {
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.angle)).toBe(true);
    }
  });

  it('leaves no gap along the wall line', () => {
    let worst = 0;
    for (let i = 0; i + 1 < FORTRESS_LINE.length; i++) {
      const a = FORTRESS_LINE[i] ?? [0, 0];
      const b = FORTRESS_LINE[i + 1] ?? a;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = 0; t <= len; t += 0.5) {
        const x = a[0] + ((b[0] - a[0]) * t) / len;
        const y = a[1] + ((b[1] - a[1]) * t) / len;
        // distance along the wall to the nearest piece that covers this point
        let nearest = Infinity;
        for (const p of pieces) {
          const dx = x - p.x;
          const dy = y - p.y;
          const u = Math.abs(dx * Math.cos(p.angle) + dy * Math.sin(p.angle));
          const w = -dx * Math.sin(p.angle) + dy * Math.cos(p.angle);
          if (Math.abs(w) > 1) continue;
          nearest = Math.min(nearest, Math.max(0, u - PROP_SPECS[p.prop].length / 2));
        }
        worst = Math.max(worst, nearest);
      }
    }
    expect(worst).toBeLessThan(0.3);
  });

  it('keeps every piece clear of the track and its barriers', () => {
    let tightest = Infinity;
    for (const p of pieces)
      for (const [x, y] of footprint(p)) {
        const at = bakuTrack.locate(x, y);
        const clear = Math.abs(at.offset) - bakuTrack.widthAt(at.d) / 2;
        tightest = Math.min(tightest, clear);
      }
    // barriers stand 0.6 m outside the edge and are 0.6 m thick
    expect(tightest).toBeGreaterThan(1.5);
  });

  it('turns the outer face (+y) away from the Old City', () => {
    // the Maiden Tower stands inside the walls
    const inside = { x: -700, y: 300 };
    for (const p of pieces) {
      const outX = -Math.sin(p.angle);
      const outY = Math.cos(p.angle);
      expect(
        (inside.x - p.x) * outX + (inside.y - p.y) * outY,
        `${p.prop} ${p.x} ${p.y}`,
      ).toBeLessThan(0);
    }
  });

  it('puts the Double Gates on the mapped notch, facing the track at T11', () => {
    const bays = pieces.filter((p) => p.prop === 'cityGate');
    const mx = bays.reduce((s, p) => s + p.x, 0) / bays.length;
    const my = bays.reduce((s, p) => s + p.y, 0) / bays.length;
    expect(Math.hypot(mx - DOUBLE_GATES[0], my - DOUBLE_GATES[1])).toBeLessThan(1);
    // the outer face looks north, at the track
    for (const p of bays) expect(Math.cos(p.angle)).toBeLessThan(-0.99);
    const t11 = bakuTrack.locate(mx, my - 12);
    expect(Math.abs(t11.offset)).toBeLessThan(6);
  });

  it('stands where the mapped wall is, not through other buildings', () => {
    // houses inside the walls are built against them: only the outer half has to be free
    const wallIds = new Set(['way/1502989778', 'way/1502989779']);
    const others = bakuWorld.buildings.filter((b) => !wallIds.has(b.id ?? ''));
    const inside = (x: number, y: number, poly: readonly (readonly number[])[]): boolean => {
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i] ?? [0, 0];
        const b = poly[j] ?? [0, 0];
        const ay = a[1] ?? 0;
        const by = b[1] ?? 0;
        const ax = a[0] ?? 0;
        const bx = b[0] ?? 0;
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
      }
      return hit;
    };
    const near = others.filter((b) =>
      b.poly.some(([x = 0, y = 0]) => x < -480 && x > -960 && y > 0 && y < 520),
    );
    const hits: string[] = [];
    for (const p of pieces)
      for (const [x, y] of footprint(p, 1, 0))
        for (const b of near) if (inside(x, y, b.poly)) hits.push(`${p.prop}@${b.id ?? '?'}`);
    expect(hits).toEqual([]);
  });
});

describe('Double Gates bay', () => {
  it('has a pointed arch through the wall, lower than the wall walk', () => {
    const v = buildCityGate();
    expect(v.sx).toBe(GATE_BAY_M * 8);
    const mid = v.sx / 2;
    const apex = archTop(0);
    expect(apex).toBeGreaterThan(6 * 8 - 3);
    expect(apex).toBeLessThan(7 * 8);
    // open right through at the foot of the arch, solid beside it
    for (let y = 0; y < v.sy; y++) expect(v.kindAt(mid, y, 8)).toBe(0);
    expect(v.kindAt(2, Math.floor(v.sy / 2), 8)).not.toBe(0);
    // pointed: the arch narrows faster near the top than a round one
    expect(archTop(8) - archTop(0)).toBeLessThan(-1.5);
  });
});
