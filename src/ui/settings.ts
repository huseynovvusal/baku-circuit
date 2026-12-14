/**
 * The player's preferences: sound levels, camera zoom, HUD on or off, whether the controls help was seen.
 * Kept in localStorage by the UI layer only; nothing here reaches the simulation. Pure logic: the storage
 * is passed in, so tests run without a browser.
 */

/** How the chase camera may zoom: as the director likes, never pulled back, or never closed in. */
export type CameraPreference = 'auto' | 'close' | 'wide';

export interface Settings {
  /** 0..1, scales the mixer's master volume */
  readonly master: number;
  /** 0..1, the player's engine and the other cars */
  readonly engine: number;
  /** 0..1, crowd, city and sea */
  readonly ambience: number;
  readonly camera: CameraPreference;
  /** the broadcast graphics over the game */
  readonly hud: boolean;
  /** the controls help was shown once (first run) */
  readonly helpSeen: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  master: 0.8,
  engine: 1,
  ambience: 1,
  camera: 'auto',
  hud: true,
  helpSeen: false,
};

/** localStorage key of the settings. */
export const SETTINGS_KEY = 'pgp.settings';

const CAMERAS: readonly CameraPreference[] = ['auto', 'close', 'wide'];

/** A volume read from anywhere: a number in 0..1 rounded to 0.05, or the fallback. */
export function cleanVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.max(0, Math.min(1, value)) * 20) / 20;
}

/** Settings from stored text; anything missing or broken falls back to the defaults. */
export function parseSettings(text: string | null): Settings {
  if (text === null || text === '') return DEFAULT_SETTINGS;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS;
  const r = raw as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const camera = CAMERAS.find((c) => c === r.camera) ?? d.camera;
  return {
    master: cleanVolume(r.master, d.master),
    engine: cleanVolume(r.engine, d.engine),
    ambience: cleanVolume(r.ambience, d.ambience),
    camera,
    hud: typeof r.hud === 'boolean' ? r.hud : d.hud,
    helpSeen: typeof r.helpSeen === 'boolean' ? r.helpSeen : d.helpSeen,
  };
}

export function serializeSettings(s: Settings): string {
  return JSON.stringify(s);
}

/** The part of Storage the settings need. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Loads the settings once, saves every change, tells listeners. Storage errors never stop the game. */
export class SettingsStore {
  private current: Settings;
  private readonly listeners: ((s: Settings) => void)[] = [];

  constructor(private readonly storage: KeyValueStore | null) {
    let text: string | null = null;
    try {
      text = storage?.getItem(SETTINGS_KEY) ?? null;
    } catch {
      // storage blocked: defaults
    }
    this.current = parseSettings(text);
  }

  get settings(): Settings {
    return this.current;
  }

  update(patch: Partial<Settings>): Settings {
    // through the parser, so a bad value never gets stored
    this.current = parseSettings(serializeSettings({ ...this.current, ...patch }));
    try {
      this.storage?.setItem(SETTINGS_KEY, serializeSettings(this.current));
    } catch {
      // private mode or full: the change still holds for this page
    }
    for (const l of this.listeners) l(this.current);
    return this.current;
  }

  /** Call `listener` after every change; returns the call that stops it. */
  onChange(listener: (s: Settings) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const i = this.listeners.indexOf(listener);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }
}

/**
 * The director's crisp zoom levels (widest first) kept by a camera preference: 'close' drops the pulled-back
 * level, 'wide' drops the closer one. The base view (1) always stays, so the director's own limits hold.
 */
export function zoomLevels(levels: readonly number[], pref: CameraPreference): number[] {
  if (pref === 'close') return levels.filter((z) => z >= 1);
  if (pref === 'wide') return levels.filter((z) => z <= 1);
  return [...levels];
}

/** The browser's localStorage, or null where it cannot be reached. */
export function browserStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
