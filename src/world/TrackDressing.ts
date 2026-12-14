import { dressBarriers, impactZones } from './dressing/barriers';
import { DressingContext } from './dressing/context';
import { FreeSpace } from './dressing/FreeSpace';
import { dressLamps, dressTrees } from './dressing/greenery';
import { lapCorners, pitFacts, SponsorPlan } from './dressing/lap';
import { dressOfficials, dressSigns } from './dressing/officials';
import { dressPit, mappedPitBuildings } from './dressing/pit';
import { dressCrowd, dressStands, spectatorZones, type SpectatorZone } from './dressing/stands';
import type { DressingKind, Placement } from './dressing/types';
import type { Track } from './track';
import type { TrackWalls } from './TrackWalls';
import type { CornerInfo, PitLaneInfo, WorldFile } from './types';

export { BARRIER_LENGTH } from './dressing/barriers';
export { SPONSORS, type DressingKind, type Placement, type Sponsor } from './dressing/types';

/** Extra track data the dressing uses when it is there. */
export interface DressingOptions {
  /** corner extents (where the turning starts and ends); without them a corner is taken as 60 m long */
  readonly corners?: readonly CornerInfo[];
  /** pit lane distances; without them there is no pit building and no main grandstand */
  readonly pitLane?: PitLaneInfo | null;
  readonly seed?: number;
}

/**
 * Decides where everything around the track stands on a race weekend: barriers with sponsor banners and
 * TecPro, the pit building and paddock, grandstands and crowds with big screens, marshals and photographers,
 * brake boards and gantries, street lamps and the city's trees. Space comes from the map (buildings, water,
 * other streets), not from fixed lap distances. Pure data in, pure data out: the same inputs always give the
 * same placements. Order matters: bigger things take their ground first.
 */
export class TrackDressing {
  readonly placements: Placement[];
  readonly zones: readonly SpectatorZone[];
  /** ids of map buildings that dressing models stand in place of; the building layer should skip them */
  readonly replacedBuildings: readonly string[];

  constructor(track: Track, walls: TrackWalls, world: WorldFile, options: DressingOptions = {}) {
    const seed = options.seed ?? 1;
    const corners = lapCorners(track, options.corners);
    const replaced = mappedPitBuildings(track, world);
    this.replacedBuildings = replaced.map((b) => b.id).filter((id): id is string => id !== null);
    const space = new FreeSpace(track, world, new Set(replaced));
    const ctx = new DressingContext(
      track,
      space,
      corners,
      pitFacts(options.pitLane),
      new SponsorPlan(track, corners, seed),
      seed,
    );
    dressPit(ctx);
    // marshal posts before the stands: on a straight lined with stands the posts stand between them
    const openings = dressOfficials(ctx);
    this.zones = spectatorZones(ctx);
    dressStands(ctx, this.zones);
    dressSigns(ctx);
    dressBarriers(ctx, walls, openings, impactZones(ctx));
    dressCrowd(ctx, this.zones);
    dressLamps(ctx);
    dressTrees(ctx);
    this.placements = ctx.placements;
  }

  /** Number of placements of each kind. */
  counts(): Partial<Record<DressingKind, number>> {
    const out: Partial<Record<DressingKind, number>> = {};
    for (const p of this.placements) out[p.kind] = (out[p.kind] ?? 0) + 1;
    return out;
  }
}
