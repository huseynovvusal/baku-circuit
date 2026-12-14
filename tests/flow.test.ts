import { describe, expect, it } from 'vitest';
import {
  entryScreen,
  menuChoice,
  nextSession,
  quickRace,
  raceEndActions,
  raceEndChoice,
  UiFlow,
  weekendStart,
} from '@/scenes/flow';
import { choiceQuery, DEFAULT_CHOICE, readChoice, type WeekendChoice } from '@/scenes/weekend';

const q = (text: string): URLSearchParams => new URLSearchParams(text);

describe('entry screen', () => {
  it('opens the title only on a bare URL, the menu on session=menu, the game otherwise', () => {
    expect(entryScreen(q(''))).toBe('title');
    expect(entryScreen(q('session=menu'))).toBe('menu');
    expect(entryScreen(q('session=menu&cars=10'))).toBe('menu');
    for (const keep of ['demo=1&t=5', 'at=150', 't=0.1', 'scene=gallery', 'session=race', 'demo=0'])
      expect(entryScreen(q(keep))).toBe('game');
  });
});

describe('overlay flow', () => {
  it('goes from the title to the menu, panels stack over the menu and close back to it', () => {
    const f = new UiFlow('title');
    let changes = 0;
    f.onChange(() => changes++);
    expect(f.top).toBe('title');
    expect(f.paused).toBe(false);
    f.escape();
    f.open('settings');
    expect(f.top).toBe('title');
    f.continueFromTitle();
    expect(f.top).toBe('menu');
    f.escape();
    expect(f.top).toBe('menu');
    f.open('settings');
    f.open('settings');
    expect(f.screens).toEqual(['menu', 'settings']);
    f.escape();
    expect(f.top).toBe('menu');
    f.open('sessions');
    f.back();
    f.back();
    expect(f.top).toBe('menu');
    expect(f.inMenus).toBe(true);
    expect(changes).toBe(5);
  });

  it('pauses the game on Esc, resumes on Esc, panels return to the pause menu', () => {
    const f = new UiFlow('game');
    expect(f.top).toBeNull();
    expect(f.paused).toBe(false);
    f.escape();
    expect(f.top).toBe('pause');
    expect(f.paused).toBe(true);
    f.open('settings');
    f.escape();
    expect(f.top).toBe('pause');
    f.open('controls');
    f.resume();
    expect(f.top).toBeNull();
    expect(f.paused).toBe(false);
    f.escape();
    f.escape();
    expect(f.paused).toBe(false);
    // a panel can also open straight over the running game (it pauses it)
    f.open('settings');
    expect(f.top).toBe('settings');
    expect(f.paused).toBe(true);
  });

  it('shows the controls help on the first drive, the game paused under it', () => {
    const f = new UiFlow('game', true);
    expect(f.top).toBe('controls');
    expect(f.paused).toBe(true);
    f.back();
    expect(f.paused).toBe(false);
    expect(new UiFlow('menu', true).screens).toEqual(['menu']);
  });

  it('does not open panels from the bare menu backdrop', () => {
    const f = new UiFlow('menu');
    f.back();
    expect(f.top).toBe('menu');
    f.resume();
    expect(f.top).toBe('menu');
  });
});

describe('weekend progression', () => {
  const base: WeekendChoice = { ...DEFAULT_CHOICE, session: 'menu', dist: 25, cars: 16 };

  it('runs practice, qualifying, race, then back to the menu', () => {
    const fp = weekendStart(base);
    expect(fp).toMatchObject({
      session: 'practice',
      weekend: true,
      grid: null,
      dist: 25,
      cars: 16,
    });
    const quali = nextSession(fp);
    expect(quali).toMatchObject({ session: 'quali', weekend: true });
    const race = nextSession(quali, [3, 0, 1, 2]);
    expect(race).toMatchObject({ session: 'race', weekend: true, grid: [3, 0, 1, 2] });
    expect(nextSession(quali).grid).toBe('quali');
    const menu = nextSession(race);
    expect(menu.session).toBe('menu');
    expect(menu.weekend).toBeUndefined();
    expect(menu.grid).toBeNull();
  });

  it('keeps the weekend in the URL across pages', () => {
    const fp = weekendStart(base);
    const url = choiceQuery(fp);
    expect(url).toContain('wk=1');
    const read = readChoice(q(url.slice(1)));
    expect(read?.weekend).toBe(true);
    expect(readChoice(q(choiceQuery(nextSession(fp)).slice(1)))?.session).toBe('quali');
    expect(choiceQuery(quickRace(fp))).toBe('?session=race&dist=25&cars=16');
    // from a menu reached after an autopilot race, the quick starts still put the player in the car
    const watched = { ...base, demo: true };
    expect(quickRace(watched).demo).toBe(false);
    expect(weekendStart(watched).demo).toBe(false);
  });

  it('offers the menu after a race; a single race reruns, a weekend starts again', () => {
    const single = quickRace(base);
    expect(raceEndActions(single).map((a) => a.target)).toEqual(['menu', 'restart']);
    expect(raceEndChoice(single, 'restart')).toBeNull();
    expect(raceEndChoice(single, 'menu')).toEqual(menuChoice(single));
    const weekendRace = nextSession(nextSession(weekendStart(base)));
    expect(raceEndActions(weekendRace).map((a) => a.target)).toEqual(['menu', 'weekend']);
    expect(raceEndChoice(weekendRace, 'weekend')?.session).toBe('practice');
  });
});
