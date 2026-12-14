/**
 * For every pixel of a kind map: how far (chessboard pixels, capped) to the nearest pixel of another kind,
 * and which kind that is. Two chamfer passes; exact for distance 1, a close estimate beyond. Pixels with no
 * other kind within the cap keep `cap` and their own kind.
 */
export function edgeField(
  kinds: Uint8Array,
  size: number,
  cap: number,
  dist: Uint8Array,
  next: Uint8Array,
): void {
  dist.fill(cap);
  next.set(kinds);
  const forward = [-1, -size - 1, -size, -size + 1];
  const backward = [1, size + 1, size, size - 1];
  pass(kinds, size, dist, next, forward, 0, 1);
  pass(kinds, size, dist, next, backward, size - 1, -1);
}

function pass(
  kinds: Uint8Array,
  size: number,
  dist: Uint8Array,
  next: Uint8Array,
  offsets: readonly number[],
  start: number,
  dir: 1 | -1,
): void {
  const off = Int32Array.from(offsets);
  for (let y = start; y >= 0 && y < size; y += dir) {
    // the first and last pixel of a row and the first row have neighbours missing: skip them, the cap hides it
    if (y === 0 || y === size - 1) continue;
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + (dir > 0 ? x : size - 1 - x);
      const k = kinds[i] as number;
      let d = dist[i] as number;
      if (d === 1) continue;
      let nk = next[i] as number;
      for (let n = 0; n < 4; n++) {
        const j = i + (off[n] as number);
        const kj = kinds[j] as number;
        if (kj !== k) {
          d = 1;
          nk = kj;
          break;
        }
        const dj = (dist[j] as number) + 1;
        if (dj < d) {
          d = dj;
          nk = next[j] as number;
        }
      }
      dist[i] = d;
      next[i] = nk;
    }
  }
}
