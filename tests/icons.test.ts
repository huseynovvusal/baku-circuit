import { describe, expect, it } from 'vitest';
import { GAMEPAD, KEYBOARD, REPLAY } from '@/ui/ControlsHelp';
import { ICON_NAMES, iconSvg } from '@/ui/icons';

describe('icon set', () => {
  it('draws every icon on the one 24-unit grid in the current colour', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length);
    for (const name of ICON_NAMES) {
      const svg = iconSvg(name);
      expect(svg.startsWith('<svg ')).toBe(true);
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('width="1em"');
      expect(svg).toContain('currentColor');
      expect(svg).toContain(`ico-${name}`);
      // no fixed colours: only currentColor and the punched-out letter colour
      expect(svg.replace(/var\(--ico-knock, #0b0b10\)/g, '')).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    }
  });

  it('strokes the line icons 2 units wide with square ends', () => {
    const svg = iconSvg('arrowUp');
    expect(svg).toContain('stroke-width="2"');
    expect(svg).toContain('stroke-linecap="square"');
  });

  it('hides decoration from screen readers and names an icon with a title', () => {
    expect(iconSvg('play')).toContain('aria-hidden="true"');
    const named = iconSvg('pause', { title: 'DAYAN <1>' });
    expect(named).toContain('role="img"');
    expect(named).toContain('aria-label="DAYAN &lt;1&gt;"');
    expect(named).not.toContain('aria-hidden');
  });
});

describe('controls help keys', () => {
  const tokens = (list: typeof KEYBOARD): string[] => list.flatMap(([, k]) => k);

  it('draws arrows as icons, not unicode glyphs', () => {
    for (const k of [...tokens(KEYBOARD), ...tokens(GAMEPAD), ...tokens(REPLAY)])
      expect(k).not.toMatch(/[←-⇿■-◿✀-➿]/);
  });

  it('names only pad buttons the icon set draws', () => {
    const names: readonly string[] = ICON_NAMES;
    for (const k of tokens(GAMEPAD)) expect(names).toContain(k);
  });
});
