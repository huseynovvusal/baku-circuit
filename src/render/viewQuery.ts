/** Camera override from the page URL, e.g. `?x=-480&y=30&zoom=2`. Used by the screenshot tool. */
export interface ViewOverride {
  /** world metres */
  x?: number;
  y?: number;
  /** CSS pixels per metre */
  zoom?: number;
}

function finite(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const v = Number(raw);
  return Number.isFinite(v) ? v : undefined;
}

export function parseView(search: string): ViewOverride {
  const q = new URLSearchParams(search);
  const out: ViewOverride = {};
  const x = finite(q.get('x'));
  const y = finite(q.get('y'));
  const zoom = finite(q.get('zoom'));
  if (x !== undefined) out.x = x;
  if (y !== undefined) out.y = y;
  if (zoom !== undefined && zoom > 0) out.zoom = zoom;
  return out;
}
