/** Raw shapes as exported by tools/geo. Units: metres, x east, y south, origin in track.json. */
export type Pt = [number, number];

export type CornerDir = 'L' | 'R';
/** [sample index along the lap, direction, turning angle in degrees] */
export type RawCorner = [number, CornerDir, number];

export interface TrackFile {
  pts: Pt[];
  names: string[];
  lat0: number;
  lon0: number;
  corners: RawCorner[];
  pit: Pt[];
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
