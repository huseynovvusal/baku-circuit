import trackFile from '@assets/tracks/baku/track.json';
import worldFile from '@assets/tracks/baku/world.json';
import { Track } from './track';
import type { TrackFile, WorldFile } from './types';
import { widthWithNarrowZones } from './widthProfile';

/** The castle section (T8 to T11) is 7.6 m wide, the only officially published width. Elsewhere about 12 m. */
const bakuWidth = widthWithNarrowZones([{ from: 2700, to: 2960, width: 7.6, ramp: 50 }]);

export const bakuTrack = Track.fromFile(trackFile as TrackFile, bakuWidth);
export const bakuWorld = worldFile as WorldFile;
