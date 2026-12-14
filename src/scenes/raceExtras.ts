import type { Game, GameOptions } from '@/game/Game';
import { toJson, type Json, type Replay } from '@/race/replay/Replay';
import { ReplayPlayer, ReplayRecorder } from '@/race/replay/ReplayTap';
import { RewindBuffer } from '@/race/replay/Rewind';
import { BroadcastCards, cardTags } from '@/ui/BroadcastCards';
import {
  downloadReplay,
  importReplayFile,
  saveLastReplay,
  type SaveResult,
} from '@/ui/replayStore';
import { ReplayViewer } from '@/ui/ReplayViewer';
import { raceTitles } from '@/ui/titles';
import type { WeekendChoice } from './weekend';

/**
 * What a race page adds to the game beyond the race itself: the broadcast cards, the replay recorder (the
 * race is kept as the last replay once it is classified) and, on the replay page, the playback with its
 * controls. URL: `savereplay=1` keeps the replay at the first picture already (frozen screenshots);
 * on the replay page `seek=<tick>`, `follow=<car id>`, `speed=0.5|1|2|4`, `free=1`.
 */
export interface RaceExtras {
  /** options for the game: the recorder or the replay's own options and player */
  readonly options: Partial<GameOptions>;
  /** watch this race's replay once it is kept (false: it could not be kept) */
  readonly watchReplay?: () => Promise<boolean>;
  /** Once the game is built: cards and controls; returns the per-frame callback. */
  attach(game: Game, options: GameOptions, onFrame: () => void): () => void;
}

/** Game options that only change how the race is shown or stepped, never the race: left out of a replay. */
const NOT_RACE: ReadonlySet<string> = new Set([
  'inputs',
  'rules',
  'photo',
  'freezeAt',
  'viewHeight',
  'fastForward',
]);

/** The options that build the same race again, as plain JSON. */
export function replayOptions(options: GameOptions): { [key: string]: Json } {
  const out: { [key: string]: Json } = {};
  for (const [k, v] of Object.entries(options)) {
    if (NOT_RACE.has(k)) continue;
    const j = toJson(v);
    if (j !== undefined) out[k] = j;
  }
  return out;
}

/** "QRAN PRİ" or "SPRİNT" for the graphics. */
function raceTitle(points: readonly number[] | undefined): string {
  return raceTitles(points).tower;
}

export function raceExtras(
  q: URLSearchParams,
  choice: WeekendChoice | null,
  replay: Replay | null,
): RaceExtras {
  if (replay) return playback(q, replay);
  if (choice?.session !== 'race') return { options: {}, attach: (_g, _o, onFrame) => onFrame };
  const recorder = new ReplayRecorder({ track: 'baku' });
  let saved: Promise<SaveResult> | null = null;
  let game: Game | null = null;
  const save = (): Promise<SaveResult> => {
    if (!saved && game)
      saved = saveLastReplay(recorder.finish(new Date().toISOString(), game.sim.cars));
    return saved ?? Promise.resolve({ ok: false, reason: 'storage', bytes: 0 });
  };
  return {
    options: { inputs: recorder },
    watchReplay: async () => {
      const result = await save();
      if (result.ok) location.search = '?scene=replay';
      return result.ok;
    },
    attach: (g, options, onFrame) => {
      game = g;
      recorder.describe(replayOptions(options), g.race.laps);
      const cards = mountCards(g, raceTitle(options.points));
      const early = q.get('savereplay') === '1';
      return () => {
        cards?.update(g.sim.time);
        if (g.race.results || early) {
          void save().then((r) => {
            document.documentElement.dataset.replaySaved = r.ok ? String(r.bytes) : r.reason;
          });
        }
        onFrame();
      };
    },
  };
}

/** The replay page: the recorded race's options, its inputs played back, the controls. */
function playback(q: URLSearchParams, replay: Replay): RaceExtras {
  const player = new ReplayPlayer(replay);
  const num = (key: string): number | null => {
    const raw = q.get(key);
    const v = raw === null || raw === '' ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  };
  // written by replayOptions from a GameOptions object of the same game
  const recorded = replay.header.options as Partial<GameOptions>;
  return {
    options: { ...recorded, inputs: player, demo: recorded.demo ?? false },
    attach: (game, options, onFrame) => {
      const cards = mountCards(game, raceTitle(options.points));
      const tags = cardTags(game.entries);
      // snapshots at the first step and every lap start: a jump back restores one in the page
      const rewind = new RewindBuffer(() => game.rewindState(), player.marks);
      player.onStep = (tick) => {
        rewind.before(tick);
      };
      const seek = num('seek');
      if (seek !== null) player.seekTo(seek);
      const follow = num('follow');
      const viewer = new ReplayViewer(
        document.body,
        game,
        player,
        tags,
        {
          rewindTo: (tick) => {
            const snap = rewind.at(tick);
            if (!snap) return false;
            snap.restore();
            game.rewound();
            cards?.rewound();
            document.documentElement.dataset.rewind = `${String(snap.tick)}/${String(rewind.count)}/${String(rewind.objects)}`;
            return true;
          },
          reloadAt: (tick, id, speed) => {
            const p = new URLSearchParams({
              scene: 'replay',
              seek: String(tick),
              speed: String(speed),
            });
            if (id !== null) p.set('follow', String(id));
            location.search = `?${p.toString()}`;
          },
          exportFile: () => {
            void downloadReplay(replay);
          },
          importFile: (file) => {
            void importReplayFile(file).then((r) => {
              if (r.ok) location.search = '?scene=replay';
            });
          },
          introduce: (id) => {
            cards?.introduce(id, game.sim.time);
          },
        },
        { speed: num('speed') ?? 1, follow },
      );
      // free=1: the free camera, switched on where the followed car is when the first picture is drawn
      const pin = {
        get x(): number {
          return game.followed.x;
        },
        get y(): number {
          return game.followed.y;
        },
        get angle(): number {
          return game.followed.heading;
        },
      };
      if (q.get('free') === '1') game.freeCam = pin;
      let first = true;
      return () => {
        // the followed car's card with the first picture (a frozen one too)
        if (first && follow !== null) cards?.introduce(follow, game.sim.time);
        first = false;
        if (game.freeCam === pin) game.freeCam = { x: pin.x, y: pin.y, angle: pin.angle };
        viewer.update(performance.now());
        cards?.update(game.sim.time);
        onFrame();
      };
    },
  };
}

function mountCards(game: Game, title: string): BroadcastCards | null {
  const root = document.getElementById('race-hud');
  if (!root) return null;
  return new BroadcastCards(root, cardTags(game.entries), game.race, game.sim.track.length, title);
}
