import trackFile from '@assets/tracks/baku/track.json';
import worldFile from '@assets/tracks/baku/world.json';
import { Track } from './track';
import type { TrackFile, WorldFile } from './types';

export const bakuTrack = Track.fromFile(trackFile as TrackFile);
export const bakuWorld = worldFile as WorldFile;
