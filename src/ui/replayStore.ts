import { packReplay, unpackReplay, type Replay } from '@/race/replay/Replay';
import { browserStorage } from './settings';

/**
 * Where the last race's replay is kept: gzipped in IndexedDB (a long race is megabytes, too much for
 * localStorage), with a small note in localStorage so the menu knows one is there without waiting. Files
 * to export and import are the same gzipped bytes. UI layer only.
 */

/** A replay larger than this (gzipped) is not kept, bytes. */
export const MAX_STORED_BYTES = 40 * 1024 * 1024;
export const REPLAY_NOTE_KEY = 'pgp.lastReplay';
const DB_NAME = 'pgp';
const DB_STORE = 'replays';
const LAST = 'last';

/** What the menu shows about the kept replay. */
export interface ReplayNote {
  readonly created: string;
  readonly laps: number;
  readonly cars: number;
  /** gzipped size, bytes */
  readonly bytes: number;
}

export type SaveResult =
  | { readonly ok: true; readonly bytes: number }
  | { readonly ok: false; readonly reason: 'tooBig' | 'storage'; readonly bytes: number };

export function replayNote(): ReplayNote | null {
  try {
    const text = browserStorage()?.getItem(REPLAY_NOTE_KEY) ?? null;
    if (text === null || text === '') return null;
    const n = JSON.parse(text) as Partial<ReplayNote>;
    if (typeof n.laps !== 'number' || typeof n.cars !== 'number') return null;
    return {
      created: typeof n.created === 'string' ? n.created : '',
      laps: n.laps,
      cars: n.cars,
      bytes: typeof n.bytes === 'number' ? n.bytes : 0,
    };
  } catch {
    return null;
  }
}

/** gzip when the browser can; the bytes as they are otherwise (the reader tells by the gzip magic). */
async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') return bytes;
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  if (typeof DecompressionStream === 'undefined') throw new Error('Cannot unpack a gzipped replay');
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The replay as file bytes (gzipped). */
export function replayFile(replay: Replay): Promise<Uint8Array> {
  return gzip(packReplay(replay));
}

/** A replay from file bytes (gzipped or not). */
export async function readReplay(bytes: Uint8Array): Promise<Replay> {
  return unpackReplay(await gunzip(bytes));
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('No IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(DB_STORE);
    };
    req.onsuccess = () => {
      resolve(req.result);
    };
    req.onerror = () => {
      reject(req.error ?? new Error('IndexedDB open failed'));
    };
  });
}

function request<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, mode);
    const req = run(tx.objectStore(DB_STORE));
    tx.oncomplete = () => {
      resolve(req.result);
    };
    tx.onerror = () => {
      reject(tx.error ?? new Error('IndexedDB request failed'));
    };
  });
}

/** Keep a replay as the last race (the one before is replaced), if it is not too big. */
export async function saveLastReplay(replay: Replay): Promise<SaveResult> {
  const file = await replayFile(replay);
  if (file.length > MAX_STORED_BYTES) return { ok: false, reason: 'tooBig', bytes: file.length };
  try {
    const db = await openDb();
    await request(db, 'readwrite', (s) => s.put(file, LAST));
    db.close();
    const h = replay.header;
    const note: ReplayNote = {
      created: h.created,
      laps: h.laps.length,
      cars: h.cars,
      bytes: file.length,
    };
    browserStorage()?.setItem(REPLAY_NOTE_KEY, JSON.stringify(note));
    return { ok: true, bytes: file.length };
  } catch {
    return { ok: false, reason: 'storage', bytes: file.length };
  }
}

/** The kept replay, or null without one (or when it cannot be read). */
export async function loadLastReplay(): Promise<Replay | null> {
  try {
    const db = await openDb();
    const data = await request<unknown>(db, 'readonly', (s) => s.get(LAST));
    db.close();
    if (!(data instanceof Uint8Array) && !(data instanceof ArrayBuffer)) return null;
    return await readReplay(data instanceof Uint8Array ? data : new Uint8Array(data));
  } catch {
    return null;
  }
}

/** Offer the replay as a file to download. */
export async function downloadReplay(replay: Replay): Promise<void> {
  const file = await replayFile(replay);
  const url = URL.createObjectURL(
    new Blob([file as BlobPart], { type: 'application/octet-stream' }),
  );
  const a = document.createElement('a');
  const stamp = (replay.header.created || 'replay').slice(0, 19).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `pgp-baku-${stamp}.pgpr`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 5000);
}

/** Read a replay file the player picked and keep it as the last race. */
export async function importReplayFile(file: Blob): Promise<SaveResult> {
  const replay = await readReplay(new Uint8Array(await file.arrayBuffer()));
  return saveLastReplay(replay);
}
