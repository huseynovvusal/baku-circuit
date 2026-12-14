import { describe, expect, it } from 'vitest';
import type { Rgb } from '@/core/color';
import { LIVERIES, TEAMS } from '@/models/car/liveries';
import { teamColour } from '@/ui/format';

/** CIE L*a*b* of an sRGB colour (D65). */
function lab(c: Rgb): readonly [number, number, number] {
  const lin = (v: number): number => {
    const u = v / 255;
    return u > 0.04045 ? ((u + 0.055) / 1.055) ** 2.4 : u / 12.92;
  };
  const r = lin((c >> 16) & 255);
  const g = lin((c >> 8) & 255);
  const b = lin(c & 255);
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Perceptual colour difference (CIE76 delta E): about 2 is just visible, over 30 is a different colour. */
function deltaE(a: Rgb, b: Rgb): number {
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/**
 * Real team schemes, past and present, that no team may copy: a main colour and the colours that go with it.
 * Approximate values, enough to catch a scheme that reads like one of them.
 */
const REAL_SCHEMES: readonly { readonly name: string; readonly main: Rgb; readonly with: Rgb[] }[] =
  [
    { name: 'red with yellow or white', main: 0xdc0000, with: [0xffeb00, 0xf2f2f2, 0x111111] },
    { name: 'papaya with blue or black', main: 0xff8000, with: [0x47c7fc, 0x1e3d7a, 0x111111] },
    { name: 'silver with teal', main: 0xc0c2c8, with: [0x00d2be, 0x111111] },
    { name: 'black with teal or silver', main: 0x111111, with: [0x00d2be, 0xc0c2c8] },
    { name: 'navy with red and yellow', main: 0x1e2b5a, with: [0xdc1e3c, 0xffc906] },
    { name: 'British green with lime', main: 0x00594f, with: [0xcedc00, 0x111111] },
    { name: 'blue with pink', main: 0x0090ff, with: [0xfd4bc7, 0xf2f2f2] },
    { name: 'pink with blue', main: 0xf596c8, with: [0x0090ff, 0x1634cb] },
    { name: 'navy with cyan', main: 0x041e42, with: [0x00a3e0, 0xf2f2f2] },
    { name: 'blue with navy or cyan', main: 0x005aff, with: [0x041e42, 0x00a3e0] },
    { name: 'white with blue and red', main: 0xf2f2f2, with: [0x1634cb, 0xdc1e3c] },
    { name: 'blue with white and red', main: 0x1634cb, with: [0xf2f2f2, 0xdc1e3c] },
    { name: 'black with neon green', main: 0x111111, with: [0x52e252] },
    { name: 'white with black and red', main: 0xf2f2f2, with: [0x111111, 0xe6002b, 0xb6babd] },
    { name: 'titanium with black and red', main: 0x9a9ea3, with: [0x111111, 0xf50537] },
    { name: 'black with white or silver', main: 0x111111, with: [0xf2f2f2, 0xc0c2c8] },
    { name: 'black with gold', main: 0x111111, with: [0xc9a227] },
    { name: 'yellow with black', main: 0xf7d917, with: [0x111111] },
    { name: 'white with fluorescent yellow', main: 0xf2f2f2, with: [0xd4f10a, 0x111111] },
    { name: 'yellow with black and blue', main: 0xffd800, with: [0x111111, 0x0055a5] },
  ];

describe('team liveries', () => {
  it('gives every team a body colour clearly apart from every other team', () => {
    for (const [i, a] of TEAMS.entries())
      for (const b of TEAMS.slice(i + 1)) {
        expect(deltaE(a.body, b.body), `${a.name} ${b.name}`).toBeGreaterThan(30);
        // body and spine together: two teams never share both
        const both = Math.hypot(deltaE(a.body, b.body), deltaE(a.trim, b.trim));
        expect(both, `${a.name} ${b.name}`).toBeGreaterThan(55);
      }
  });

  it('keeps the three colours of a team readable against each other', () => {
    for (const t of TEAMS) {
      expect(deltaE(t.body, t.trim), t.name).toBeGreaterThan(40);
      expect(deltaE(t.body, t.accent), t.name).toBeGreaterThan(40);
    }
  });

  it('copies no real team scheme', () => {
    for (const t of TEAMS)
      for (const r of REAL_SCHEMES) {
        if (deltaE(t.body, r.main) >= 25) continue;
        for (const c of r.with)
          for (const own of [t.trim, t.accent])
            expect(deltaE(own, c), `${t.name} reads as ${r.name}`).toBeGreaterThan(25);
      }
  });

  it('shows each team in its own colour on the timing graphics', () => {
    const tags = TEAMS.map((t) => ({ name: t.name, c: teamColour(t.body, t.trim) }));
    for (const [i, a] of tags.entries())
      for (const b of tags.slice(i + 1))
        expect(deltaE(a.c, b.c), `${a.name} ${b.name}`).toBeGreaterThan(25);
  });

  it('takes the timing graphics colour from the livery data', () => {
    for (const l of LIVERIES) {
      const team = TEAMS.find((t) => t.name === l.team);
      expect(team, l.team).toBeDefined();
      expect([l.body, l.trim, l.accent]).toEqual([team?.body, team?.trim, team?.accent]);
    }
  });

  it('keeps every helmet visible against its own car', () => {
    for (const l of LIVERIES) {
      expect(deltaE(l.helmet, l.body), `${l.team} ${String(l.number)}`).toBeGreaterThan(30);
      expect(deltaE(l.helmet, l.trim), `${l.team} ${String(l.number)}`).toBeGreaterThan(30);
    }
  });
});
