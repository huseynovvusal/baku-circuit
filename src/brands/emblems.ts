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

/** A bar of width `w` from radius r0 to r1 about (cx, cy), at angle `a` (0 = right, turning clockwise). */
const bar = (
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  a: number,
  w: number,
  paint: Paint,
): Layer =>
  poly(
    paint,
    ...turn(
      [
        [cx + r0, cy - w / 2],
        [cx + r1, cy - w / 2],
        [cx + r1, cy + w / 2],
        [cx + r0, cy + w / 2],
      ],
      a,
      cx,
      cy,
    ),
  );

/** A four-pointed star: tips at radius r on the axes, waist at radius r * waist on the diagonals. */
const star4 = (cx: number, cy: number, r: number, waist: number, paint: Paint): Layer =>
  poly(
    paint,
    ...Array.from({ length: 8 }, (_, i): Point => {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const k = i % 2 === 0 ? r : r * waist;
      return [cx + k * Math.cos(a), cy + k * Math.sin(a)];
    }),
  );

/** A band that runs left to right in a wave, `t` thick, centred on height y. */
const wave = (y: number, amp: number, t: number, paint: Paint): Layer => {
  const top: Point[] = [];
  const bottom: Point[] = [];
  for (let i = 0; i <= 12; i++) {
    const x = i / 12;
    const yy = y + amp * Math.sin(x * Math.PI * 2);
    top.push([x, yy - t / 2]);
    bottom.push([x, yy + t / 2]);
  }
  return poly(paint, ...top, ...bottom.reverse());
};

/** A flame-like band that rises from the bottom to the top in a wave, `t` thick, centred on x. */
const rising = (x: number, amp: number, t: number, paint: Paint): Layer => {
  const left: Point[] = [];
  const right: Point[] = [];
  for (let i = 0; i <= 12; i++) {
    const y = 0.04 + (i / 12) * 0.92;
    const xx = x + amp * Math.sin(y * Math.PI * 2.2);
    // narrower towards the top, like a tongue of flame
    const half = (t / 2) * (0.45 + 0.55 * (i / 12));
    left.push([xx - half, y]);
    right.push([xx + half, y]);
  }
  return poly(paint, ...left, ...right.reverse());
};

/** Emblems of the 'mark' layout, by sponsor id. Plain shapes of Azerbaijani things, no real mark. */
export const EMBLEMS: Readonly<Record<string, EmblemSpec>> = {
  // a big spark and a small one
  qigilcim: {
    layers: [star4(0.42, 0.56, 0.44, 0.3, 'mark'), star4(0.8, 0.2, 0.2, 0.32, 'ink')],
  },
  // a six-armed snow crystal
  covgun: {
    layers: [
      ...[0, 1, 2, 3, 4, 5].map((k) => bar(0.5, 0.5, 0, 0.47, (k * Math.PI) / 3, 0.13, 'mark')),
      circle(0.5, 0.5, 0.16, 'ink'),
    ],
  },
  // a torch: cup on a handle, a flame above it
  mesel: {
    layers: [
      poly('ink', [0.42, 0.62], [0.58, 0.62], [0.54, 0.98], [0.46, 0.98]),
      rect(0.28, 0.5, 0.72, 0.64, 'ink', 0.04),
      circle(0.5, 0.36, 0.17, 'mark'),
      poly('mark', [0.33, 0.36], [0.5, 0.0], [0.67, 0.36]),
      circle(0.5, 0.39, 0.07, 'ink'),
    ],
  },
  // a cog with an oil drop in its hub
  surtku: {
    layers: [
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) =>
        bar(0.5, 0.5, 0.3, 0.49, (k * Math.PI) / 4, 0.15, 'mark'),
      ),
      circle(0.5, 0.5, 0.36, 'mark'),
      circle(0.5, 0.5, 0.22, 'field'),
      circle(0.5, 0.56, 0.1, 'ink'),
      poly('ink', [0.5, 0.34], [0.41, 0.54], [0.59, 0.54]),
    ],
  },
  // a dowry chest with a lock
  qenaet: {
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
  // a stork in flight: wings up in a wide V, long neck forward
  leylek: {
    layers: [
      poly('mark', [0.0, 0.04], [0.5, 0.62], [1.0, 0.04], [0.84, 0.02], [0.5, 0.36], [0.16, 0.02]),
      poly('ink', [0.2, 0.62], [0.5, 0.5], [0.94, 0.72], [0.9, 0.8], [0.5, 0.66], [0.22, 0.72]),
      circle(0.9, 0.76, 0.07, 'ink'),
      poly('mark', [0.94, 0.72], [1.0, 0.8], [0.93, 0.8]),
    ],
  },
  // a stone bridge arch with its deck, signal waves above it
  korpu: {
    layers: [
      circle(0.5, 0.9, 0.46, 'mark'),
      circle(0.5, 0.9, 0.26, 'field'),
      rect(0, 0.9, 1, 1, 'field'),
      rect(0.0, 0.4, 1.0, 0.52, 'ink'),
      wave(0.16, 0.05, 0.12, 'mark'),
    ],
  },
  // a low sun behind three bands of mist
  ciskin: {
    layers: [
      circle(0.66, 0.36, 0.28, 'ink'),
      rect(0.04, 0.3, 0.7, 0.44, 'mark', 0.07),
      rect(0.24, 0.52, 0.96, 0.66, 'mark', 0.07),
      rect(0.1, 0.74, 0.8, 0.88, 'mark', 0.07),
    ],
  },
  // a gazelle's head with lyre-shaped horns
  ceyran: {
    layers: [
      poly('mark', [0.36, 0.36], [0.2, 0.14], [0.26, 0.0], [0.34, 0.12], [0.44, 0.34]),
      poly('mark', [0.64, 0.36], [0.8, 0.14], [0.74, 0.0], [0.66, 0.12], [0.56, 0.34]),
      poly('ink', [0.3, 0.36], [0.7, 0.36], [0.6, 0.86], [0.5, 0.98], [0.4, 0.86]),
      poly('ink', [0.3, 0.38], [0.12, 0.5], [0.32, 0.5]),
      poly('ink', [0.7, 0.38], [0.88, 0.5], [0.68, 0.5]),
      circle(0.41, 0.52, 0.045, 'field'),
      circle(0.59, 0.52, 0.045, 'field'),
    ],
  },
  // a falcon with spread wings, head turned
  togrul: {
    layers: [
      poly('mark', [0.0, 0.3], [0.5, 0.62], [1.0, 0.3], [0.9, 0.56], [0.5, 0.9], [0.1, 0.56]),
      circle(0.5, 0.36, 0.14, 'ink'),
      poly('ink', [0.6, 0.32], [0.76, 0.38], [0.6, 0.44]),
      poly('ink', [0.4, 0.62], [0.6, 0.62], [0.5, 0.98]),
    ],
  },
  // an armudu (pear-shaped) tea glass on its saucer
  armudu: {
    layers: [
      poly(
        'ink',
        [0.3, 0.04],
        [0.7, 0.04],
        [0.6, 0.38],
        [0.78, 0.6],
        [0.72, 0.8],
        [0.6, 0.86],
        [0.4, 0.86],
        [0.28, 0.8],
        [0.22, 0.6],
        [0.4, 0.38],
      ),
      rect(0.28, 0.04, 0.72, 0.11, 'mark'),
      rect(0.06, 0.88, 0.94, 0.97, 'mark', 0.04),
    ],
  },
  // two coins, one with a hole like an old qəpik
  qepik: {
    layers: [
      circle(0.36, 0.58, 0.34, 'ink'),
      circle(0.64, 0.42, 0.36, 'field'),
      circle(0.64, 0.42, 0.32, 'mark'),
      circle(0.64, 0.42, 0.11, 'field'),
    ],
  },
  // a calligrapher's pen nib with its slit and breather hole
  xettat: {
    layers: [
      poly('mark', [0.5, 0.98], [0.16, 0.42], [0.3, 0.04], [0.7, 0.04], [0.84, 0.42]),
      rect(0.47, 0.5, 0.53, 0.98, 'field'),
      circle(0.5, 0.44, 0.09, 'field'),
      rect(0.3, 0.04, 0.7, 0.14, 'ink'),
    ],
  },
  // an ear of barley on its stalk
  arpali: {
    layers: [
      rect(0.47, 0.1, 0.53, 0.98, 'ink'),
      ...[0.18, 0.36, 0.54].flatMap((y) => [
        ellipse(0.38, y + 0.06, 0.13, 0.07, -0.6, 'mark'),
        ellipse(0.62, y + 0.06, 0.13, 0.07, 0.6, 'mark'),
      ]),
      ellipse(0.5, 0.08, 0.07, 0.1, 0, 'mark'),
    ],
  },
  // three tongues of heat haze
  qizmar: {
    layers: [
      rising(0.2, 0.06, 0.18, 'mark'),
      rising(0.5, 0.06, 0.18, 'ink'),
      rising(0.8, 0.06, 0.18, 'mark'),
    ],
  },
  // a drop of spring water in a stone ring
  cesme: {
    layers: [
      circle(0.5, 0.5, 0.49, 'ink'),
      circle(0.5, 0.5, 0.38, 'field'),
      circle(0.5, 0.6, 0.2, 'mark'),
      poly('mark', [0.5, 0.16], [0.31, 0.56], [0.69, 0.56]),
    ],
  },
  // a coffee bean
  kozleme: {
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
