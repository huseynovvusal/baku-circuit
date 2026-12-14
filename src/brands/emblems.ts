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

/** Ellipse with radii rx, ry about (cx, cy), turned by `a` radians, as a polygon. */
const ellipse = (cx: number, cy: number, rx: number, ry: number, a: number, paint: Paint): Layer =>
  poly(
    paint,
    ...turn(
      Array.from({ length: 28 }, (_, i): Point => {
        const t = (i / 28) * Math.PI * 2;
        return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
      }),
      a,
      cx,
      cy,
    ),
  );

/** A thin bar from radius r0 to r1 about (cx, cy), at angle `a` (0 = right, turning clockwise). */
const spoke = (cx: number, cy: number, r0: number, r1: number, a: number, paint: Paint): Layer =>
  poly(
    paint,
    ...turn(
      [
        [cx + r0, cy - 0.025],
        [cx + r1, cy - 0.025],
        [cx + r1, cy + 0.025],
        [cx + r0, cy + 0.025],
      ],
      a,
      cx,
      cy,
    ),
  );

/** Emblems of the 'mark' layout, by sponsor id. */
export const EMBLEMS: Readonly<Record<string, EmblemSpec>> = {
  // a ram's head with curled horns
  qocaq: {
    layers: [
      circle(0.22, 0.36, 0.2, 'ink'),
      circle(0.22, 0.38, 0.09, 'field'),
      circle(0.78, 0.36, 0.2, 'ink'),
      circle(0.78, 0.38, 0.09, 'field'),
      poly('mark', [0.3, 0.2], [0.7, 0.2], [0.66, 0.72], [0.5, 0.96], [0.34, 0.72]),
      circle(0.41, 0.46, 0.05, 'field'),
      circle(0.59, 0.46, 0.05, 'field'),
    ],
  },
  // a horned div (folk-tale ogre) with slanted eyes
  div: {
    layers: [
      poly('ink', [0.12, 0.02], [0.32, 0.34], [0.18, 0.42]),
      poly('ink', [0.88, 0.02], [0.82, 0.42], [0.68, 0.34]),
      circle(0.5, 0.6, 0.38, 'ink'),
      poly('mark', [0.22, 0.48], [0.45, 0.58], [0.43, 0.67], [0.25, 0.6]),
      poly('mark', [0.78, 0.48], [0.55, 0.58], [0.57, 0.67], [0.75, 0.6]),
      rect(0.36, 0.78, 0.64, 0.84, 'field'),
    ],
  },
  // a snail: spiral shell on a foot
  ilbiz: {
    layers: [
      circle(0.6, 0.44, 0.38, 'ink'),
      circle(0.6, 0.44, 0.26, 'field'),
      circle(0.6, 0.44, 0.15, 'ink'),
      rect(0.6, 0.39, 0.92, 0.47, 'field'),
      rect(0.02, 0.8, 0.98, 0.94, 'mark', 0.07),
      poly('mark', [0.02, 0.94], [0.06, 0.56], [0.18, 0.56], [0.24, 0.86]),
      poly('mark', [0.07, 0.58], [0.02, 0.3], [0.07, 0.3], [0.13, 0.58]),
    ],
  },
  // an oil drop with a 1 in it
  yagli: {
    layers: [circle(0.5, 0.64, 0.34, 'mark'), poly('mark', [0.5, 0.02], [0.2, 0.52], [0.8, 0.52])],
    monogram: { ch: '1', paint: 'field' },
  },
  // a dowry chest with a lock
  sandiq: {
    layers: [
      rect(0.04, 0.12, 0.96, 0.44, 'ink', 0.2),
      rect(0.04, 0.48, 0.96, 0.9, 'ink', 0.04),
      rect(0.18, 0.48, 0.26, 0.9, 'mark'),
      rect(0.74, 0.48, 0.82, 0.9, 'mark'),
      rect(0.4, 0.34, 0.6, 0.62, 'mark', 0.04),
      circle(0.5, 0.47, 0.04, 'ink'),
    ],
  },
  // a gold coin stamped K
  kismis: {
    layers: [circle(0.5, 0.5, 0.49, 'mark')],
    monogram: { ch: 'K', paint: 'field' },
  },
  // a buta (paisley) in flight
  emir: {
    layers: [
      circle(0.4, 0.64, 0.32, 'mark'),
      poly('mark', [0.1, 0.56], [0.4, 0.18], [0.72, 0.02], [0.96, 0.06], [0.7, 0.2], [0.68, 0.52]),
      circle(0.4, 0.64, 0.14, 'field'),
      circle(0.4, 0.64, 0.06, 'mark'),
    ],
  },
  // a speech bubble shouting
  alofon: {
    layers: [
      rect(0.04, 0.04, 0.96, 0.82, 'ink', 0.24),
      poly('ink', [0.2, 0.7], [0.44, 0.7], [0.1, 0.98]),
    ],
    monogram: { ch: '!', paint: 'field' },
  },
  // a coffee cup for reading the grounds, an eye on it
  falci: {
    layers: [
      poly('ink', [0.3, 0.2], [0.34, 0.02], [0.4, 0.02], [0.36, 0.2]),
      poly('ink', [0.5, 0.2], [0.54, 0.02], [0.6, 0.02], [0.56, 0.2]),
      circle(0.82, 0.46, 0.14, 'ink'),
      circle(0.82, 0.46, 0.06, 'field'),
      poly('ink', [0.06, 0.26], [0.82, 0.26], [0.72, 0.78], [0.16, 0.78]),
      rect(0.02, 0.8, 0.96, 0.92, 'ink', 0.06),
      ellipse(0.44, 0.52, 0.18, 0.09, 0, 'mark'),
      circle(0.44, 0.52, 0.05, 'ink'),
    ],
  },
  // a cat sitting up, tail raised
  pisik: {
    layers: [
      rect(0.8, 0.5, 0.94, 0.98, 'mark', 0.07),
      poly('ink', [0.3, 0.3], [0.3, 0.02], [0.47, 0.16]),
      poly('ink', [0.7, 0.3], [0.7, 0.02], [0.53, 0.16]),
      circle(0.5, 0.34, 0.22, 'ink'),
      poly('ink', [0.32, 0.5], [0.68, 0.5], [0.84, 0.98], [0.16, 0.98]),
      circle(0.42, 0.33, 0.045, 'field'),
      circle(0.58, 0.33, 0.045, 'field'),
    ],
  },
  // two lentils
  mercimek: {
    layers: [
      ellipse(0.62, 0.66, 0.34, 0.22, -0.5, 'ink'),
      ellipse(0.4, 0.38, 0.38, 0.25, -0.5, 'mark'),
      ellipse(0.4, 0.38, 0.24, 0.035, -0.5, 'field'),
    ],
  },
  // an armudu (pear-shaped) tea glass on its saucer
  cayton: {
    layers: [
      poly(
        'ink',
        [0.27, 0.04],
        [0.73, 0.04],
        [0.58, 0.42],
        [0.74, 0.7],
        [0.62, 0.86],
        [0.38, 0.86],
        [0.26, 0.7],
        [0.42, 0.42],
      ),
      rect(0.25, 0.04, 0.75, 0.11, 'mark'),
      rect(0.06, 0.88, 0.94, 0.97, 'mark', 0.04),
    ],
  },
  // two coins, one with a hole like an old qəpik
  pulpay: {
    layers: [
      circle(0.36, 0.58, 0.34, 'ink'),
      circle(0.64, 0.42, 0.36, 'field'),
      circle(0.64, 0.42, 0.32, 'mark'),
      circle(0.64, 0.42, 0.11, 'field'),
    ],
  },
  // a spiky microbe
  mikrob: {
    layers: [
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => spoke(0.5, 0.5, 0.2, 0.44, (k * Math.PI) / 4, 'mark')),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) =>
        circle(
          0.5 + 0.42 * Math.cos((k * Math.PI) / 4),
          0.5 + 0.42 * Math.sin((k * Math.PI) / 4),
          0.07,
          'mark',
        ),
      ),
      circle(0.5, 0.5, 0.3, 'mark'),
      circle(0.5, 0.5, 0.12, 'ink'),
      circle(0.36, 0.38, 0.04, 'field'),
      circle(0.64, 0.64, 0.04, 'field'),
    ],
  },
  // a pomegranate
  heykel: {
    layers: [
      circle(0.5, 0.6, 0.38, 'mark'),
      poly(
        'mark',
        [0.36, 0.3],
        [0.37, 0.03],
        [0.45, 0.15],
        [0.5, 0.02],
        [0.55, 0.15],
        [0.63, 0.03],
        [0.64, 0.3],
      ),
      circle(0.36, 0.52, 0.08, 'ink'),
    ],
  },
  // a macaroni elbow with ridges
  makaron: {
    layers: [
      circle(0.1, 0.9, 0.86, 'ink'),
      circle(0.1, 0.9, 0.44, 'field'),
      rect(0, 0, 0.1, 1, 'field'),
      rect(0, 0.9, 1, 1, 'field'),
      ...[0.3, 0.75, 1.2].map((a) => spoke(0.1, 0.9, 0.44, 0.86, -a, 'mark')),
    ],
  },
  // a drop of qatıq in an orange disc
  qatiqade: {
    layers: [
      circle(0.5, 0.5, 0.49, 'mark'),
      circle(0.5, 0.62, 0.22, 'ink'),
      poly('ink', [0.5, 0.12], [0.29, 0.56], [0.71, 0.56]),
    ],
  },
  // a coffee bean
  levengi: {
    layers: [
      ellipse(0.5, 0.5, 0.44, 0.3, -0.8, 'mark'),
      ellipse(0.5, 0.5, 0.32, 0.04, -0.8, 'field'),
    ],
  },
};

/** Pictograms on the colour band of the 'block' layout, painted in the field colour. */
export const PICTOGRAMS: Readonly<Record<string, EmblemSpec>> = {
  // an umbrella
  arxayin: {
    layers: [
      circle(0.5, 0.56, 0.46, 'field'),
      rect(0, 0.56, 1, 1, 'mark'),
      circle(0.2, 0.56, 0.12, 'mark'),
      circle(0.5, 0.56, 0.12, 'mark'),
      circle(0.8, 0.56, 0.12, 'mark'),
      rect(0.46, 0.4, 0.54, 0.9, 'field'),
      rect(0.3, 0.82, 0.54, 0.9, 'field'),
      rect(0.3, 0.72, 0.38, 0.9, 'field'),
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
