import { mix, type Rgb } from '@/core/color';
import { hash3, vnoise } from '@/core/rng';
import { Paint, Surface } from '@/world/GroundPlan';

/** What the renderer knows about one ground pixel. */
export interface GroundPixel {
  surface: Surface;
  paint: Paint;
  /** rubber laid down by tyres, 0..255 */
  rubber: number;
  /** pixels to the nearest other surface (1 = touching), capped */
  dist: number;
  /** the nearest other surface, or the pixel's own when none is near */
  next: Surface;
  /** the paint shape ends at this pixel (a 4-neighbour has other paint) */
  paintEdge: boolean;
}

// three tones of asphalt: race track, city street, pit lane
const TRACK = 0x5c5d65;
const STREET = 0x6f6e6d;
const PIT = 0x4b4f5c;
const WHITE = 0xeeede6;
const KERB_RED = 0xc8352c;
const KERB_WHITE = 0xf0efe9;
/** run-off escape paint: Baku paints it green (docs/research/broadcast-style.md, painted surfaces) */
const RUN_GREEN = 0x2f7d55;
const RUN_RED = 0xbf3a31;
const PAVING = 0xc7bfad;
const PAVING_ACCENT = 0xdcd6c8;
const KERB_STONE = 0xdcd8ce;
const GRASS = 0x5c9c47;
const PROMENADE_A = 0xd5cab2;
const PROMENADE_B = 0xbfb397;
const SEA = 0x2c6fae;
const SHALLOW = 0x5aa3d2;
const FOAM = 0xe8f4f8;
const FOOTPRINT = 0x7a7266;

/** Stacking order of surfaces for outlines: the upper one of two neighbours gets the dark edge pixel. */
const RANK: Readonly<Record<number, number>> = {
  [Surface.Paving]: 0,
  [Surface.Promenade]: 1,
  [Surface.Grass]: 2,
  [Surface.Sea]: 3,
  [Surface.Pool]: 3,
  [Surface.Footprint]: 4,
  [Surface.Street]: 5,
  [Surface.Pit]: 6,
  [Surface.Track]: 7,
};

const isRoad = (s: Surface): boolean =>
  s === Surface.Street || s === Surface.Track || s === Surface.Pit;
const isWater = (s: Surface): boolean => s === Surface.Sea || s === Surface.Pool;

/** Whether a paint is drawn on a surface: street markings stay on streets, track paint on the circuit. */
export function paintShows(p: Paint, s: Surface): boolean {
  switch (p) {
    case Paint.None:
      return false;
    case Paint.StreetDash:
    case Paint.Zebra:
      return s === Surface.Street;
    case Paint.Manhole:
      return isRoad(s) || s === Surface.Promenade;
    default:
      return s === Surface.Track || s === Surface.Pit;
  }
}

let memoKey = NaN;
let memoValue = 0;

/**
 * A slow noise field sampled once per 8 x 8 pixel block: tone drifts of a few levels over tens of metres
 * show no steps at that grain, and a tile is scanned row by row, so seven of eight lookups hit the memo.
 */
function slow(wx: number, wy: number, scale: number, seed: number): number {
  const bx = wx >> 3;
  const by = wy >> 3;
  const key = (bx * 73856093) ^ (by * 19349663) ^ (seed * 83492791) ^ scale;
  if (key === memoKey) return memoValue;
  memoKey = key;
  memoValue = vnoise((bx * 8) / scale, (by * 8) / scale, seed);
  return memoValue;
}

/** Add the same amount to all three channels. */
function lift(c: Rgb, v: number): Rgb {
  const r = Math.min(255, Math.max(0, ((c >> 16) & 255) + v));
  const g = Math.min(255, Math.max(0, ((c >> 8) & 255) + v));
  const b = Math.min(255, Math.max(0, (c & 255) + v));
  return (r << 16) | (g << 8) | b;
}

/** Fine aggregate grain of asphalt: mostly the base tone, a few lighter and darker stones. */
function grain(h: number): number {
  const v = h & 255;
  if (v < 22) return -5;
  if (v < 44) return 4;
  if (v < 48) return -11;
  if (v < 50) return 10;
  return 0;
}

/**
 * The colour of one ground pixel at world pixel (wx, wy). Everything is a pure function of the world pixel and
 * what the plan says is there, so the ground never swims as the camera moves.
 */
export function groundColour(px: GroundPixel, wx: number, wy: number): Rgb {
  const h = hash3(wx, wy, 7);
  const s = px.surface;
  const outline = px.dist === 1 && (RANK[px.next] ?? 0) < (RANK[s] ?? 0) && !isWater(s);
  if (paintShows(px.paint, s)) return paint(px, wx, wy, h);
  switch (s) {
    case Surface.Track:
    case Surface.Pit:
    case Surface.Street: {
      const base = s === Surface.Track ? TRACK : s === Surface.Pit ? PIT : STREET;
      if (outline) return lift(base, -26);
      return asphalt(base, wx, wy, h, px.rubber);
    }
    case Surface.Grass:
      return outline ? 0x3f7434 : grass(wx, wy, h);
    case Surface.Sea:
    case Surface.Pool:
      return water(px, wx, wy, h);
    case Surface.Footprint:
      return outline ? 0x575046 : lift(FOOTPRINT, (h & 255) < 30 ? -4 : 0);
    case Surface.Promenade:
      return outline ? 0x8f8676 : promenade(wx, wy, h);
    case Surface.Paving:
    default:
      return paving(px, wx, wy, h);
  }
}

function asphalt(base: Rgb, wx: number, wy: number, h: number, rubber: number): Rgb {
  // a very slow tone drift of +-2 levels, so wide roads are not dead flat; no blotches
  const drift = Math.round((slow(wx, wy, 240, 12) - 0.5) * 5);
  return lift(base, grain(h) + drift - Math.round(rubber * 0.085));
}

function paint(px: GroundPixel, wx: number, wy: number, h: number): Rgb {
  const v = h & 255;
  const dirt = -Math.round(px.rubber * 0.05);
  switch (px.paint) {
    case Paint.Patch: {
      const base = lift(px.surface === Surface.Pit ? PIT : TRACK, -7);
      if (px.paintEdge) return lift(base, -12);
      return lift(base, (v < 30 ? -3 : v < 50 ? 3 : 0) - Math.round(px.rubber * 0.07));
    }
    case Paint.LaneFade: {
      const under = asphalt(px.surface === Surface.Pit ? PIT : TRACK, wx, wy, h, px.rubber);
      return v < 60 ? under : mix(under, WHITE, v < 150 ? 0.22 : 0.3);
    }
    case Paint.StreetDash:
      return v < 30 ? lift(STREET, 10) : lift(0xd9d7ce, v < 60 ? -10 : 0);
    case Paint.Zebra:
      return v < 24 ? lift(STREET, 14) : lift(0xe6e4dc, v < 70 ? -8 : 0);
    case Paint.Manhole: {
      if (px.paintEdge) return 0x36373b;
      // a cast iron lid with a raised grid
      return ((wx + wy) & 3) === 0 || ((wx - wy) & 3) === 0 ? 0x45464b : 0x595a5f;
    }
    case Paint.RunGreen:
      return lift(RUN_GREEN, (v < 30 ? -4 : 0) + dirt);
    case Paint.RunRed:
      return lift(RUN_RED, (v < 30 ? -5 : 0) + dirt);
    case Paint.RunWhite:
      return lift(0xe6e5de, (v < 30 ? -6 : 0) + dirt);
    case Paint.Line:
      return lift(WHITE, (v < 10 ? -8 : v < 30 ? -4 : 0) + dirt);
    case Paint.Chequer:
      return lift(0x232327, v < 30 ? 6 : 0);
    case Paint.KerbRed:
      return px.paintEdge ? 0x8a221d : lift(KERB_RED, (v < 30 ? -8 : 0) + dirt);
    case Paint.KerbWhite:
      return px.paintEdge ? 0xaeaca4 : lift(KERB_WHITE, (v < 30 ? -8 : 0) + dirt);
    default:
      return WHITE;
  }
}

/**
 * Pavement of pale limestone slabs (0.5 m, one joint pixel) with the odd lighter accent slab, a raised kerb
 * stone along roads and a granite border round lawns.
 */
function paving(px: GroundPixel, wx: number, wy: number, h: number): Rgb {
  if (px.dist <= 3 && isRoad(px.next))
    return px.dist === 3 ? 0xb9b2a2 : lift(KERB_STONE, (h & 255) < 40 ? -6 : 0);
  if (px.dist <= 2 && px.next === Surface.Grass) return lift(0xa49d8d, (h & 255) < 40 ? -5 : 0);
  if ((wx & 7) === 0 || (wy & 7) === 0) return 0xafa795;
  const slab = hash3(wx >> 3, wy >> 3, 51) & 255;
  const base = slab < 14 ? PAVING_ACCENT : lift(PAVING, slab < 60 ? -4 : slab > 220 ? 4 : 0);
  return lift(base, (h & 255) < 16 ? -5 : 0);
}

/** Boulevard stone: 1 m slabs in two tones laid in diagonal bands. */
function promenade(wx: number, wy: number, h: number): Rgb {
  if ((wx & 15) === 0 || (wy & 15) === 0) return 0xa69c88;
  const band = (((wx >> 4) + (wy >> 4)) & 3) === 0;
  return lift(band ? PROMENADE_B : PROMENADE_A, (h & 255) < 20 ? -5 : 0);
}

/** Lawn: one green with a slow, small tone drift, fine blade speckle, tufts and the odd flower. */
function grass(wx: number, wy: number, h: number): Rgb {
  const drift = Math.round((slow(wx, wy, 160, 5) - 0.5) * 14);
  const t = h & 1023;
  if (t < 10) return lift(GRASS, drift - 16);
  if (t < 13) return lift(GRASS, drift + 16);
  if (t === 13) return 0xf0e070;
  if (t === 14) return 0xf4f0ea;
  const v = h & 255;
  return lift(GRASS, drift + (v < 50 ? -6 : v < 90 ? 5 : 0));
}

/** Deep blue with slow tone drift and glints, a lighter shallow belt and a foam line at the shore. */
function water(px: GroundPixel, wx: number, wy: number, h: number): Rgb {
  const near = isWater(px.next) ? 99 : px.dist;
  if (near <= 2) return FOAM;
  const pool = px.surface === Surface.Pool;
  let c = lift(pool ? 0x3a86c0 : SEA, Math.round((slow(wx, wy, 260, 9) - 0.5) * 12));
  if (near < 8) c = mix(c, SHALLOW, 0.5 - near * 0.05);
  // short glints drifting in rows
  const row = wy + Math.floor(vnoise(wx / 28, wy / 80, 2) * 20);
  if (row % 34 === 0 && (h & 255) < 40) return 0x84c2e6;
  if ((h & 2047) === 0) return 0xd8f0fa;
  return c;
}
