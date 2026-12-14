import { hashf } from '@/core/rng';
import { GANTRY_SPONSORS } from '@/brands/placement';
import type { DressingContext } from './context';
import { BIG_CORNER_DEG, lapGap, straights } from './lap';
import { claimGantryLegs } from './pit';
import { SIZE } from './types';

/** No two marshal posts are further apart than this along the lap, metres. */
export const MAX_POST_GAP = 230;
const POST_SPACING = 190;
/** Centre of a marshal post behind the barrier, metres beyond the edge of the asphalt. */
const POST_BEYOND = 1.35 + SIZE.marshalPost.depth / 2;
const PERSON_BEYOND = 1.6;
/** Brake boards before a corner that ends a straight at least this long, metres. */
const BRAKE_STRAIGHT = 220;
const GANTRY_SPACING = 380;
/** Banner gantries take turns among this many sponsors (GANTRY_SPONSORS in brands/placement.ts). */
const GANTRY_SPONSOR_COUNT = GANTRY_SPONSORS.length;

/** A gap in the debris fence: the barrier block there is a bare concrete block. */
export interface Opening {
  readonly side: 1 | -1;
  readonly d: number;
}

/**
 * Marshal posts at every corner (on the outside, where the corner starts) and along the straights so that
 * no two are more than MAX_POST_GAP apart, each with marshals in orange beside it and an opening in the
 * fence; photographers in fence openings at the exit of the bigger corners. Returns the openings.
 */
export function dressOfficials(ctx: DressingContext): Opening[] {
  const { track } = ctx;
  const openings: Opening[] = [];
  const posts: { d: number; side: 1 | -1 }[] = [];
  const post = (d: number, side: 1 | -1): boolean => {
    for (const shift of [0, -6, 6, -12, 12, -20, 20])
      for (const s of [side, -side as 1 | -1]) {
        const at = track.wrap(d + shift);
        if (
          !ctx.tryBeside('marshalPost', at, s, POST_BEYOND, SIZE.marshalPost, 'oncoming', 0, {
            roads: false,
          })
        )
          continue;
        posts.push({ d: at, side: s });
        openings.push({ side: s, d: at });
        const flags = hashf(Math.round(at), 3, ctx.seed + 71) < 0.3;
        for (const [k, dd] of [-1.8, 1.8].entries())
          ctx.tryBeside(
            k === 1 && flags ? 'flagMarshal' : 'marshal',
            at + dd,
            s,
            PERSON_BEYOND,
            SIZE.person,
            'track',
            k,
            { roads: false },
          );
        return true;
      }
    return false;
  };

  for (const c of ctx.corners) if (c.angle >= 20) post(c.from - 8, c.outside);
  // fill the long gaps
  const sorted = (): { d: number; side: 1 | -1 }[] => [...posts].sort((a, b) => a.d - b.d);
  const list = sorted();
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const b = list[(i + 1) % list.length];
    if (!a || !b) continue;
    const gap = lapGap(a.d, b.d, track.length) || track.length;
    if (gap <= MAX_POST_GAP) continue;
    const n = Math.ceil(gap / POST_SPACING);
    for (let k = 1; k < n; k++)
      post(a.d + (gap * k) / n, k % 2 === 0 ? a.side : (-a.side as 1 | -1));
  }

  // photographers at the exit of the bigger corners, in an opening of their own
  for (const c of ctx.corners) {
    if (c.angle < 45) continue;
    const d = track.wrap(c.to + 14);
    for (const side of [c.outside, -c.outside as 1 | -1])
      if (ctx.tryBeside('photographer', d, side, 1.5, SIZE.person, 'track', 0, { roads: false })) {
        openings.push({ side, d });
        break;
      }
  }
  return openings;
}

/** Positions of the marshal posts placed so far, lap metres (for tests and reports). */
export function postDistances(ctx: DressingContext): number[] {
  return ctx.placements
    .filter((p) => p.kind === 'marshalPost')
    .map((p) => ctx.track.locate(p.x, p.y).d)
    .sort((a, b) => a - b);
}

/**
 * 150, 100 and 50 m boards on the outside before every corner that ends a long straight, and banner gantries
 * over the long straights (not in the braking zones).
 */
export function dressSigns(ctx: DressingContext): void {
  const { track } = ctx;
  for (const s of straights(ctx.corners, track.length, BRAKE_STRAIGHT)) {
    const c = s.into;
    if (c.angle < BIG_CORNER_DEG) continue;
    for (const [kind, before] of [
      ['board150', 150],
      ['board100', 100],
      ['board50', 50],
    ] as const) {
      const d = track.wrap(c.from - before);
      for (const shift of [0, 3, -3, 6])
        if (
          ctx.tryBeside(
            kind,
            d + shift,
            c.outside,
            1.35 + SIZE.board.length / 2,
            SIZE.board,
            'oncoming',
            0,
            { roads: false },
          )
        )
          break;
    }
  }
  let k = 0;
  for (const s of straights(ctx.corners, track.length, GANTRY_SPACING)) {
    const len = lapGap(s.from, s.to, track.length);
    // clear of the corner behind and of the braking zone ahead
    const usable = len - 120 - 200;
    if (usable < 0) continue;
    const n = Math.max(1, Math.floor(usable / GANTRY_SPACING) + 1);
    for (let i = 0; i < n; i++) {
      const d = track.wrap(s.from + 120 + (n === 1 ? usable / 2 : (usable * i) / (n - 1)));
      // not over the start line, where the start lights hang
      if (Math.min(d, track.length - d) < 80) continue;
      if (!claimGantryLegs(ctx, d)) continue;
      const p = track.pointAt(d);
      ctx.add(
        'bannerGantry',
        p[0],
        p[1],
        ctx.angleFor(d, 1, 'oncoming'),
        k++ % GANTRY_SPONSOR_COUNT,
      );
    }
  }
}
