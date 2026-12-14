/** Raw shapes as exported by tools/geo. Units: metres, x east, y south, origin in track.json. */
export type Pt = [number, number];

export type CornerDir = 'L' | 'R';
/** [sample index along the lap, direction, turning angle in degrees] */
export type RawCorner = [number, CornerDir, number];

/** One numbered corner, as written by tools/geo/corners.py. */
export interface CornerInfo {
  /** official name, 'T1' to 'T20' */
  name: string;
  dir: CornerDir;
  /** total turning, degrees */
  angle: number;
  /** apex sample index and its lap distance in metres */
  index: number;
  at: number;
  apex: Pt;
  /** lap distances where the turning starts and ends, metres */
  from: number;
  to: number;
  /** smallest radius of the centre line, metres */
  radius: number;
  street: string;
}

/** Lap distances (metres) that describe the pit lane polyline `pit`. */
export interface PitLaneInfo {
  /** where the lane leaves the lap and where it rejoins it */
  entry: number;
  exit: number;
  /** the stretch where a wall separates the lane from the track */
  wallFrom: number;
  wallTo: number;
  /** length of the lane, metres */
  length: number;
  /** metres from the track centre line to the lane centre line along the pit wall */
  offset: number;
}

export interface TrackFile {
  /** centre line, sample 0 is the start line */
  pts: Pt[];
  /** street name under every sample */
  names: string[];
  lat0: number;
  lon0: number;
  /** apex of every corner in lap order: corner k + 1 is T(k + 1) */
  corners: RawCorner[];
  /** pit lane centre line, racing direction */
  pit: Pt[];
  /** metres between samples */
  step?: number;
  /** lap length, metres */
  length?: number;
  /** metres above sea level at every sample */
  elev?: number[];
  /** track width in metres at every sample */
  width?: number[];
  cornerInfo?: CornerInfo[];
  pitLane?: PitLaneInfo;
  /** data credits that the game must show */
  sources?: string[];
}

export interface Building {
  id: string | null;
  name: string | null;
  kind: string;
  h: number | null;
  poly: Pt[];
}

export interface WorldFile {
  origin: { lat: number; lon: number };
  buildings: Building[];
  trees: { p: Pt; species: string | null }[];
  treeRows: Pt[][];
  parks: Pt[][];
  water: Pt[][];
  roads: { kind: string; name: string | null; pts: Pt[] }[];
  coastline: Pt[][];
  /** open water, closed polygons built from the coastline */
  sea: Pt[][];
}
