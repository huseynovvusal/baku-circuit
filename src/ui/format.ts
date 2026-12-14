/** Pure formatting and small rules for the broadcast graphics. No DOM here, so all of it is testable. */

/** Upper speed of each gear in km/h, eight forward gears; the eighth tops out at TOP_SPEED. */
const GEAR_TOPS = [85, 130, 170, 210, 250, 285, 315] as const;
const TOP_SPEED = 345;

export function gearAt(kmh: number, reversing: boolean): string {
  if (reversing) return 'R';
  if (kmh < 1) return 'N';
  const i = GEAR_TOPS.findIndex((top) => kmh < top);
  return String(i < 0 ? GEAR_TOPS.length + 1 : i + 1);
}

/** Engine speed as a share of the limiter, 0..1: road speed over the top speed of the gear engaged. */
export function revShare(kmh: number): number {
  if (kmh < 1) return 0.18;
  const top = GEAR_TOPS.find((t) => kmh < t) ?? TOP_SPEED;
  return Math.min(1, Math.max(0, kmh / top));
}

/** Shift lights lit for an engine speed: they start at 80 % of the limiter and are all on at 98 %. */
export function shiftLightsLit(rev: number, lights: number): number {
  const t = (rev - 0.8) / 0.18;
  return Math.max(0, Math.min(lights, Math.round(t * lights)));
}

/** 23.4567 -> "23.457", 83.4567 -> "1:23.457". */
export function formatSplit(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const m = Math.floor(ms / 60000);
  const s = ((ms % 60000) / 1000).toFixed(3);
  return m > 0 ? `${String(m)}:${s.padStart(6, '0')}` : s;
}

/** A gap or interval in the timing tower: "+1.234", "+1 DÖV" for lapped cars, "" when not known yet. */
export function formatGap(seconds: number | null, lapsDown: number): string {
  if (lapsDown >= 1) return `+${String(lapsDown)} DÖV`;
  if (seconds === null) return '';
  return `+${formatSplit(Math.max(0, seconds))}`;
}

export type SectorColour = 'purple' | 'green' | 'yellow';

/**
 * Colour of a time set just now: purple for the best of the session, green for the driver's own best,
 * yellow otherwise. `ownBest` and `fieldBest` include the time itself where it is the best.
 */
export function sectorColour(
  time: number,
  ownBest: number | null,
  fieldBest: number | null,
): SectorColour {
  const eps = 1e-6;
  if (fieldBest === null || time <= fieldBest + eps) return 'purple';
  if (ownBest === null || time <= ownBest + eps) return 'green';
  return 'yellow';
}

/** Tyre compound letter from the index into the compound colours (soft, medium, hard). */
export function compoundLetter(index: number): 'S' | 'M' | 'H' {
  return index === 0 ? 'S' : index === 1 ? 'M' : 'H';
}

/** CSS colour from a 0xRRGGBB number. */
export function hex(rgb: number): string {
  return `#${(rgb & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** Below this luma a body colour is near black: the trim stands for the team instead. */
const NEAR_BLACK_LUMA = 40;
/** The least luma a team stripe needs to read on the near-black panels; darker colours are brightened. */
const STRIPE_LUMA = 72;

function luma(c: number): number {
  return 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
}

/**
 * The colour that stands for a team on dark graphics: its body colour, or the trim if the body is near black,
 * brightened (same hue, every channel scaled) until it reads as a thin stripe on the tower's black.
 */
export function teamColour(body: number, trim: number): number {
  const base = luma(body) < NEAR_BLACK_LUMA && luma(trim) > luma(body) ? trim : body;
  const l = luma(base);
  if (l >= STRIPE_LUMA || l === 0) return base;
  const k = STRIPE_LUMA / l;
  const ch = (shift: number): number => Math.min(255, Math.round(((base >> shift) & 255) * k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
