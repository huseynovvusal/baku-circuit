/**
 * Geometric emblems, drawn from shapes in a unit square (x right, y down) so the same mark can be rasterised
 * crisply at any size: 24 px on a board, 9 or 10 px on a banner. Shapes paint in layer order; a later layer
 * covers an earlier one, and 'field' cuts holes. Plain geometry only: no real company's symbol.
 */

export type Paint = 'mark' | 'ink' | 'field';

type Point = readonly [number, number];

export type Shape =
  | { readonly k: 'circle'; readonly x: number; readonly y: number; readonly r: number }
  | { readonly k: 'poly'; readonly p: readonly Point[] }
  | {
      readonly k: 'rect';
      readonly x0: number;
      readonly y0: number;
      readonly x1: number;
      readonly y1: number;
      /** corner radius */
      readonly r?: number;
    };

export interface Layer {
  readonly shape: Shape;
  readonly paint: Paint;
}

export interface EmblemSpec {
  readonly layers: readonly Layer[];
  /** a letter drawn over the shapes, centred, in the large pixel font */
  readonly monogram?: { readonly ch: string; readonly paint: Paint };
}

const circle = (x: number, y: number, r: number, paint: Paint): Layer => ({
  shape: { k: 'circle', x, y, r },
  paint,
});
const rect = (x0: number, y0: number, x1: number, y1: number, paint: Paint, r = 0): Layer => ({
  shape: { k: 'rect', x0, y0, x1, y1, r },
  paint,
});
const poly = (paint: Paint, ...p: Point[]): Layer => ({ shape: { k: 'poly', p }, paint });

/** Polygon `p` turned by `a` radians about (cx, cy). */
const turn = (p: readonly Point[], a: number, cx = 0.5, cy = 0.5): Point[] =>
  p.map(([x, y]) => [
    cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a),
    cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a),
  ]);

const hexagon = (r: number): Point[] =>
  [0, 1, 2, 3, 4, 5].map((i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)];
  });

/** A thick zigzag band across the square, top edge at `y`, two waves long. */
const zigzag = (y: number, t: number): Layer => {
  const top: Point[] = [0, 0.25, 0.5, 0.75, 1].map((x, i) => [x, y + (i % 2 === 0 ? 0.14 : 0)]);
  const bottom: Point[] = top.map(([x, yy]): Point => [x, yy + t]).reverse();
  return poly('field', ...top, ...bottom);
};

const BLADE: readonly Point[] = [
  [0.5, 0.5],
  [0.66, 0.4],
  [0.62, 0.02],
  [0.42, 0.04],
  [0.38, 0.44],
];

/** Emblems of the 'mark' layout, by sponsor id. */
export const EMBLEMS: Readonly<Record<string, EmblemSpec>> = {
  // tile crossed by two zigzag waves
  dalga: {
    layers: [rect(0.02, 0.02, 0.98, 0.98, 'mark', 0.22), ...[0.2, 0.5].map((y) => zigzag(y, 0.13))],
  },
  // rounded tile with three columns cut out of it: a pillar of the community
  sutun: {
    layers: [
      rect(0.02, 0.02, 0.98, 0.98, 'mark', 0.2),
      rect(0.16, 0.18, 0.84, 0.28, 'field'),
      rect(0.2, 0.34, 0.32, 0.72, 'field'),
      rect(0.44, 0.34, 0.56, 0.72, 'field'),
      rect(0.68, 0.34, 0.8, 0.72, 'field'),
      rect(0.16, 0.76, 0.84, 0.84, 'field'),
    ],
  },
  // roundel with a pair of wings seen head-on
  durna: {
    layers: [
      circle(0.5, 0.5, 0.49, 'mark'),
      poly(
        'field',
        [0.12, 0.36],
        [0.5, 0.58],
        [0.88, 0.36],
        [0.88, 0.52],
        [0.5, 0.76],
        [0.12, 0.52],
      ),
    ],
  },
  // two upward chevrons stacked: rising
  samavi: {
    layers: [
      poly(
        'mark',
        [0.02, 0.62],
        [0.5, 0.14],
        [0.98, 0.62],
        [0.78, 0.62],
        [0.5, 0.36],
        [0.22, 0.62],
      ),
      poly('ink', [0.02, 0.92], [0.5, 0.44], [0.98, 0.92], [0.78, 0.92], [0.5, 0.66], [0.22, 0.92]),
    ],
  },
  // shield with an oil drop
  surax: {
    layers: [
      poly('mark', [0.08, 0.04], [0.92, 0.04], [0.92, 0.5], [0.5, 0.98], [0.08, 0.5]),
      circle(0.5, 0.56, 0.17, 'field'),
      poly('field', [0.5, 0.18], [0.35, 0.5], [0.65, 0.5]),
    ],
  },
  // ring with the initial inside
  samur: {
    layers: [circle(0.5, 0.5, 0.5, 'mark'), circle(0.5, 0.5, 0.39, 'field')],
    monogram: { ch: 'S', paint: 'ink' },
  },
  // one heavy forward chevron
  cevik: {
    layers: [
      poly(
        'mark',
        [0.06, 0.06],
        [0.44, 0.06],
        [0.94, 0.5],
        [0.44, 0.94],
        [0.06, 0.94],
        [0.52, 0.5],
      ),
    ],
  },
  // a thick arch: shelter
  qalxan: {
    layers: [
      circle(0.5, 0.46, 0.44, 'mark'),
      rect(0.06, 0.46, 0.94, 0.96, 'mark'),
      circle(0.5, 0.52, 0.2, 'field'),
      rect(0.3, 0.52, 0.7, 1, 'field'),
    ],
  },
  // sun on the horizon over the sea
  manzara: {
    layers: [
      circle(0.5, 0.58, 0.36, 'mark'),
      rect(0, 0.58, 1, 1, 'field'),
      rect(0.04, 0.64, 0.96, 0.74, 'ink'),
      rect(0.18, 0.78, 0.82, 0.86, 'ink'),
      rect(0.32, 0.9, 0.68, 0.98, 'ink'),
    ],
  },
  // a water drop with a highlight
  bulaq: {
    layers: [
      circle(0.5, 0.64, 0.33, 'mark'),
      poly('mark', [0.5, 0.02], [0.2, 0.52], [0.8, 0.52]),
      circle(0.4, 0.66, 0.09, 'field'),
    ],
  },
  qepik: {
    layers: [rect(0.02, 0.02, 0.98, 0.98, 'mark', 0.5)],
    monogram: { ch: 'Q', paint: 'field' },
  },
  // two cornel cherries on thin stems with a leaf
  zogal: {
    layers: [
      poly('ink', [0.28, 0.5], [0.54, 0.08], [0.6, 0.11], [0.35, 0.52]),
      poly('ink', [0.66, 0.52], [0.55, 0.1], [0.61, 0.08], [0.73, 0.5]),
      poly('ink', [0.58, 0.1], [0.78, 0.0], [0.98, 0.06], [0.8, 0.18]),
      circle(0.3, 0.7, 0.24, 'mark'),
      circle(0.71, 0.72, 0.24, 'mark'),
      circle(0.23, 0.63, 0.06, 'field'),
    ],
  },
  // ring with a pear-shaped tea glass on its saucer
  armudu: {
    layers: [
      circle(0.5, 0.5, 0.5, 'mark'),
      circle(0.5, 0.5, 0.41, 'field'),
      poly('ink', [0.34, 0.2], [0.66, 0.2], [0.55, 0.44], [0.45, 0.44]),
      circle(0.5, 0.58, 0.15, 'ink'),
      rect(0.24, 0.74, 0.76, 0.8, 'ink', 0.03),
    ],
  },
  // three rotor blades about a hub
  kulek: {
    layers: [
      poly('mark', ...BLADE),
      poly('mark', ...turn(BLADE, (2 * Math.PI) / 3)),
      poly('mark', ...turn(BLADE, (4 * Math.PI) / 3)),
      circle(0.5, 0.5, 0.1, 'ink'),
    ],
  },
  // equaliser bars, the middle one in ink
  aheng: {
    layers: [
      rect(0.02, 0.34, 0.16, 0.66, 'mark', 0.07),
      rect(0.22, 0.18, 0.36, 0.82, 'mark', 0.07),
      rect(0.43, 0.02, 0.57, 0.98, 'ink', 0.07),
      rect(0.64, 0.18, 0.78, 0.82, 'mark', 0.07),
      rect(0.84, 0.34, 0.98, 0.66, 'mark', 0.07),
    ],
  },
  // swallowtail house flag with a disc
  liman: {
    layers: [
      poly('mark', [0.04, 0.14], [0.96, 0.14], [0.7, 0.5], [0.96, 0.86], [0.04, 0.86]),
      circle(0.34, 0.5, 0.17, 'field'),
    ],
  },
  // hexagon with a keyhole
  kilid: {
    layers: [
      poly('mark', ...hexagon(0.5)),
      circle(0.5, 0.42, 0.13, 'field'),
      poly('field', [0.44, 0.44], [0.56, 0.44], [0.61, 0.74], [0.39, 0.74]),
    ],
  },
};

/** Pictograms on the colour band of the 'block' layout, painted in the field colour. */
export const PICTOGRAMS: Readonly<Record<string, EmblemSpec>> = {
  // tyre tread: three slanted bars
  qaya: {
    layers: [0, 1, 2].map((i) =>
      poly(
        'field',
        [0.02 + i * 0.34, 1],
        [0.2 + i * 0.34, 1],
        [0.5 + i * 0.34, 0],
        [0.32 + i * 0.34, 0],
      ),
    ),
  },
  // forward arrow
  korpu: {
    layers: [
      poly(
        'field',
        [0.06, 0.38],
        [0.5, 0.38],
        [0.5, 0.14],
        [0.94, 0.5],
        [0.5, 0.86],
        [0.5, 0.62],
        [0.06, 0.62],
      ),
    ],
  },
  // I-beam
  polad: {
    layers: [
      rect(0.08, 0.1, 0.92, 0.3, 'field'),
      rect(0.38, 0.3, 0.62, 0.7, 'field'),
      rect(0.08, 0.7, 0.92, 0.9, 'field'),
    ],
  },
};

function inside(s: Shape, x: number, y: number): boolean {
  switch (s.k) {
    case 'circle':
      return (x - s.x) ** 2 + (y - s.y) ** 2 <= s.r * s.r;
    case 'rect': {
      if (x < s.x0 || x > s.x1 || y < s.y0 || y > s.y1) return false;
      const r = s.r ?? 0;
      if (r <= 0) return true;
      const cx = Math.min(Math.max(x, s.x0 + r), s.x1 - r);
      const cy = Math.min(Math.max(y, s.y0 + r), s.y1 - r);
      return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
    }
    case 'poly': {
      let hit = false;
      const p = s.p;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const a = p[i];
        const b = p[j];
        if (!a || !b) continue;
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
          hit = !hit;
      }
      return hit;
    }
  }
}

const SS = 4;

/**
 * The layers of `spec` on a w x h pixel grid: each pixel takes the paint most of its 4 x 4 samples got
 * (undefined: nothing painted there). Pure and deterministic.
 */
export function rasterize(spec: EmblemSpec, w: number, h: number): (Paint | undefined)[] {
  const out: (Paint | undefined)[] = [];
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const votes = new Map<Paint | undefined, number>();
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / w;
          const y = (py + (sy + 0.5) / SS) / h;
          let paint: Paint | undefined;
          for (const l of spec.layers) if (inside(l.shape, x, y)) paint = l.paint;
          votes.set(paint, (votes.get(paint) ?? 0) + 1);
        }
      let best: Paint | undefined;
      let most = -1;
      for (const [p, n] of votes)
        if (n > most) {
          most = n;
          best = p;
        }
      out.push(best);
    }
  return out;
}
