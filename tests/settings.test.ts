import { describe, expect, it } from 'vitest';
import { mergeInputs, padInput, type PadState } from '@/drivers/GamepadDriver';
import {
  DEFAULT_SETTINGS,
  parseSettings,
  serializeSettings,
  SETTINGS_KEY,
  SettingsStore,
  zoomLevels,
  type KeyValueStore,
} from '@/ui/settings';

class MemoryStore implements KeyValueStore {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('settings', () => {
  it('falls back to the defaults for missing or broken text', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('42')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"master":"loud","camera":"drone","hud":1}')).toEqual(DEFAULT_SETTINGS);
  });

  it('clamps and rounds volumes, keeps what is valid', () => {
    const s = parseSettings(
      '{"master":1.7,"engine":-2,"ambience":0.333,"camera":"wide","hud":false}',
    );
    expect(s.master).toBe(1);
    expect(s.engine).toBe(0);
    expect(s.ambience).toBe(0.35);
    expect(s.camera).toBe('wide');
    expect(s.hud).toBe(false);
    expect(s.helpSeen).toBe(false);
    expect(parseSettings(serializeSettings(s))).toEqual(s);
  });

  it('saves every change and reads it back on the next page', () => {
    const storage = new MemoryStore();
    const store = new SettingsStore(storage);
    expect(store.settings).toEqual(DEFAULT_SETTINGS);
    const heard: number[] = [];
    const stop = store.onChange((s) => heard.push(s.master));
    store.update({ master: 0.4, camera: 'close' });
    store.update({ helpSeen: true });
    stop();
    store.update({ master: 0.2 });
    expect(heard).toEqual([0.4, 0.4]);
    expect(storage.data.has(SETTINGS_KEY)).toBe(true);
    const next = new SettingsStore(storage);
    expect(next.settings).toEqual({
      ...DEFAULT_SETTINGS,
      master: 0.2,
      camera: 'close',
      helpSeen: true,
    });
  });

  it('never lets a bad value into storage and survives a storage that throws', () => {
    const storage = new MemoryStore();
    const store = new SettingsStore(storage);
    store.update({ engine: 7 });
    expect(parseSettings(storage.getItem(SETTINGS_KEY)).engine).toBe(1);
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    const s = new SettingsStore(broken);
    expect(s.update({ hud: false }).hud).toBe(false);
    expect(new SettingsStore(null).settings).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps the director levels the camera preference allows, the base view always', () => {
    const levels = [0.75, 1, 4 / 3];
    expect(zoomLevels(levels, 'auto')).toEqual(levels);
    expect(zoomLevels(levels, 'close')).toEqual([1, 4 / 3]);
    expect(zoomLevels(levels, 'wide')).toEqual([0.75, 1]);
    expect(zoomLevels([1], 'close')).toEqual([1]);
  });
});

const pad = (axes: number[], pressed: Record<number, number> = {}): PadState => ({
  connected: true,
  axes,
  buttons: Array.from({ length: 16 }, (_, i) => ({
    pressed: (pressed[i] ?? 0) > 0.5,
    value: pressed[i] ?? 0,
  })),
});

describe('gamepad', () => {
  it('steers with the stick past a dead zone, pedals on the triggers', () => {
    expect(padInput(pad([0.1, 0])).steer).toBe(0);
    expect(padInput(pad([-1, 0])).steer).toBe(-1);
    expect(padInput(pad([0.575, 0])).steer).toBeCloseTo(0.5, 6);
    const i = padInput(pad([0, 0], { 7: 0.6, 6: 0.25 }));
    expect(i.throttle).toBeCloseTo(0.6, 6);
    expect(i.brake).toBeCloseTo(0.25, 6);
    expect(padInput(pad([0.3, 0], { 15: 1, 0: 1 }))).toMatchObject({ steer: 1, throttle: 1 });
  });

  it('adds the pad to the keyboard: keys steer first, the stronger pedal wins', () => {
    const keys = { steer: 0, throttle: 1, brake: 0 };
    expect(mergeInputs(keys, { steer: -0.4, throttle: 0.2, brake: 0.7 })).toEqual({
      steer: -0.4,
      throttle: 1,
      brake: 0.7,
    });
    expect(mergeInputs({ ...keys, steer: 1 }, { steer: -1, throttle: 0, brake: 0 }).steer).toBe(1);
  });
});
