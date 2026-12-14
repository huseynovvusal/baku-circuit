export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const sign = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0);
/** 0..1 ease with zero slope at both ends. */
export const smoothstep = (t: number): number => t * t * (3 - 2 * t);

/** Shortest signed difference a - b, in (-PI, PI]. */
export function angDiff(a: number, b: number): number {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d <= -Math.PI) d += TAU;
  return d;
}

/** Positive modulo. */
export const mod = (v: number, n: number): number => ((v % n) + n) % n;
