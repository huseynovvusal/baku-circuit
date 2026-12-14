import trackFile from '@assets/tracks/baku/track.json';
import worldFile from '@assets/tracks/baku/world.json';
import { Track } from './track';
import type { TrackFile, WorldFile } from './types';
import { widthFromSamples } from './widthProfile';

const file = trackFile as TrackFile;

/**
 * Width comes from the data (tools/geo/width.py): 7.6 m in the castle section (T8 to T12), the only officially
 * published width, 14 m on streets with four lanes or more, 12 m elsewhere.
 */
const bakuWidth = widthFromSamples(file.width ?? [], Track.measure(file.pts));

export const bakuTrack = Track.fromFile(file, bakuWidth);
export const bakuWorld = worldFile as WorldFile;
/** Corner names, apexes and radii (T1 to T20), elevation per sample and the pit lane distances. */
export const bakuCorners = file.cornerInfo ?? [];
export const bakuElevation: readonly number[] = file.elev ?? [];
export const bakuPitLane = file.pitLane ?? null;
