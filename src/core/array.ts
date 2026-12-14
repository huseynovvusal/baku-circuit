/** Index into an array, wrapping around both ends. Throws on an empty array. */
export function wrapAt<T>(arr: readonly T[], i: number): T {
  const n = arr.length;
  const v = arr[((i % n) + n) % n];
  if (v === undefined) throw new RangeError('wrapAt on an empty array');
  return v;
}
