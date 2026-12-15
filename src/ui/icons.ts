/**
 * The game's own icon set: small inline SVGs drawn for this project (no icon pack). One grid for all of them:
 * a 24 x 24 view box, 2-unit strokes with square ends and mitred joins (they sit next to the slanted Saira
 * caps), solid shapes where a broadcast graphic would use a solid glyph (transport, pad buttons). Every
 * colour is `currentColor`; letters punched out of a solid pad button use `--ico-knock` (default near-black).
 *
 * `iconSvg` returns markup (pure, no DOM, used by the tests); `icon` returns the SVG element.
 */

/** Stroke-drawn icons: outlines on the 24 grid. */
const LINE = {
  // replay and media
  speed:
    '<path d="M5.07 17A8 8 0 1 1 18.93 17"/><path d="M12 13l4-4.5"/><circle cx="12" cy="13" r="1.6" fill="currentColor" stroke="none"/>',
  camera: '<path d="M3 7h12v10H3z"/><path d="M15 10.5l6-3.5v10l-6-3.5"/>',
  follow:
    '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>',
  freeCam:
    '<path d="M12 4v16M4 12h16"/><path d="M9 6.5l3-3 3 3M9 17.5l3 3 3-3M6.5 9l-3 3 3 3M17.5 9l3 3-3 3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  restart: '<path d="M19.5 13A7.5 7.5 0 1 1 17 6.4"/><path d="M19.5 3.5v5h-5"/>',
  // menus
  settings:
    '<path d="M3 6h18M3 12h18M3 18h18"/><path d="M7 4h3v4H7zM14 10h3v4h-3zM9 16h3v4H9z" fill="currentColor"/>',
  back: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  home: '<path d="M3 11.5L12 4l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>',
  calendar:
    '<path d="M3 5h18v15H3zM3 10h18M8 3v4M16 3v4"/><path d="M6.5 13h3v3h-3z" fill="currentColor"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M3 5h2.5v2H3zM3 11h2.5v2H3zM3 17h2.5v2H3z" fill="currentColor"/>',
  sound:
    '<path d="M3 9h4l5-4v14l-5-4H3z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/>',
  // race
  tyre: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
  pit: '<path d="M3 21V8.5L12 4l9 4.5V21"/><path d="M7 21v-9h10v9M7 15h10M7 18h10"/>',
  trophy:
    '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v4M8 20h8"/>',
  timer:
    '<circle cx="12" cy="13.5" r="7.5"/><path d="M9.5 3h5M12 3v3M12 13.5V9.5M18 6.5l1.5-1.5"/>',
  // arrows
  arrowUp: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 4v15M6 13l6 6 6-6"/>',
  arrowLeft: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
  arrowRight: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  arrowsUpDown: '<path d="M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4"/>',
  arrowsLeftRight: '<path d="M20 8H5M9 4L5 8l4 4M4 16h15M15 12l4 4-4 4"/>',
  chevronUp: '<path d="M5 15.5l7-7 7 7"/>',
  chevronDown: '<path d="M5 8.5l7 7 7-7"/>',
  chevronLeft: '<path d="M15.5 5l-7 7 7 7"/>',
  chevronRight: '<path d="M8.5 5l7 7-7 7"/>',
  // states
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  warning:
    '<path d="M12 3L22 20H2z"/><path d="M12 9v5"/><path d="M11 16.5h2v2h-2z" fill="currentColor" stroke="none"/>',
  // devices and key glyphs
  keyboard:
    '<path d="M2 6h20v12H2z"/><path d="M8 14.5h8"/><path d="M5 9h2v2H5zM9 9h2v2H9zM13 9h2v2h-2zM17 9h2v2h-2z" fill="currentColor" stroke="none"/>',
  gamepad:
    '<path d="M7.5 7h9c2.3 0 3.8 1.4 4.3 3.7l1 5.3c.4 2.2-1.7 3.4-3.2 2l-2.4-2.5h-8.4L5.4 18c-1.5 1.4-3.6.2-3.2-2l1-5.3C3.7 8.4 5.2 7 7.5 7z"/><path d="M7.5 10v4M5.5 12h4"/><path d="M15 10h2v2h-2zM17.5 12.5h2v2h-2z" fill="currentColor" stroke="none"/>',
  space: '<path d="M4 10v5h16v-5"/>',
  enter: '<path d="M19 5v8H6"/><path d="M10 9l-4 4 4 4"/>',
} as const;

/** Solid icons: filled shapes. */
const SOLID = {
  play: '<path d="M7 4.5v15l12.5-7.5z"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
  stop: '<path d="M6 6h12v12H6z"/>',
  stepBack: '<path d="M5 5h2.5v14H5zM19 5v14L8.5 12z"/>',
  stepForward: '<path d="M16.5 5H19v14h-2.5zM5 5v14l10.5-7z"/>',
  rewind: '<path d="M12 6v12l-9-6zM21 6v12l-9-6z"/>',
  fastForward: '<path d="M3 6v12l9-6zM12 6v12l9-6z"/>',
  flag:
    '<path d="M4 3h2v18H4z"/><path d="M7 4h13v10H7z" fill="none" stroke="currentColor" stroke-width="1.5"/>' +
    '<path d="M7 4h3.25v5H7zM13.5 4h3.25v5H13.5zM10.25 9h3.25v5h-3.25zM16.75 9H20v5h-3.25z"/>',
} as const;

/** The letter punched out of a solid pad shape. */
function knock(text: string, y: number, size: number): string {
  return (
    `<text x="12" y="${String(y)}" text-anchor="middle" font-size="${String(size)}" font-weight="800" ` +
    `font-family="Saira, 'Arial Narrow', Arial, sans-serif" style="fill: var(--ico-knock, #0b0b10)">${text}</text>`
  );
}

const faceButton = (letter: string): string =>
  `<circle cx="12" cy="12" r="10"/>${knock(letter, 16.2, 12)}`;
const bumper = (label: string): string =>
  `<path d="M1 19.5C1 10.5 5 6 10 6h4c5 0 9 4.5 9 13.5z"/>${knock(label, 16.8, 10)}`;
const trigger = (label: string): string =>
  `<path d="M2.5 22.5V11C2.5 5.5 6.5 1.5 12 1.5s9.5 4 9.5 9.5v11.5z"/>${knock(label, 17.2, 10.5)}`;
const stick = (letter: string): string =>
  '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/>' +
  `<circle cx="12" cy="12" r="7.2"/>${knock(letter, 15.8, 10.5)}`;
/** The pad's cross with the arms in use marked by solid arrow heads. */
const dpad = (arms: { up?: boolean; down?: boolean; left?: boolean; right?: boolean }): string =>
  '<path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" fill="none" stroke="currentColor" stroke-width="1.5"/>' +
  (arms.up ? '<path d="M12 4.5l2.5 3.5h-5z"/>' : '') +
  (arms.down ? '<path d="M12 19.5L9.5 16h5z"/>' : '') +
  (arms.left ? '<path d="M4.5 12L8 9.5v5z"/>' : '') +
  (arms.right ? '<path d="M19.5 12L16 14.5v-5z"/>' : '');

/** Gamepad buttons (standard mapping, face buttons named A B X Y). */
const PAD = {
  padA: faceButton('A'),
  padB: faceButton('B'),
  padX: faceButton('X'),
  padY: faceButton('Y'),
  padLB: bumper('LB'),
  padRB: bumper('RB'),
  padLT: trigger('LT'),
  padRT: trigger('RT'),
  padStart:
    '<rect x="2" y="6" width="20" height="12" rx="6"/>' +
    '<path d="M8 9.5h8M8 12h8M8 14.5h8" style="stroke: var(--ico-knock, #0b0b10)" stroke-width="1.4" fill="none"/>',
  padSelect:
    '<rect x="2" y="6" width="20" height="12" rx="6"/>' +
    '<path d="M8 9h5v4H8zM11 11h5v4h-5z" style="stroke: var(--ico-knock, #0b0b10)" stroke-width="1.4" fill="none"/>',
  dpad: dpad({ up: true, down: true, left: true, right: true }),
  dpadUpDown: dpad({ up: true, down: true }),
  dpadLeftRight: dpad({ left: true, right: true }),
  stickL: stick('L'),
  stickR: stick('R'),
} as const;

export type LineIcon = keyof typeof LINE;
export type SolidIcon = keyof typeof SOLID;
export type PadIcon = keyof typeof PAD;
export type IconName = LineIcon | SolidIcon | PadIcon;

/** Every icon name, in set order (gallery and tests). */
export const ICON_NAMES: readonly IconName[] = [
  ...(Object.keys(SOLID) as SolidIcon[]),
  ...(Object.keys(LINE) as LineIcon[]),
  ...(Object.keys(PAD) as PadIcon[]),
];

export interface IconOptions {
  /** extra class names besides `ico` */
  readonly className?: string;
  /** an accessible name; left out, the icon is decoration (aria-hidden) */
  readonly title?: string;
}

function parts(name: IconName): { readonly attrs: string; readonly body: string } {
  if (name in LINE)
    return {
      attrs:
        'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"',
      body: LINE[name as LineIcon],
    };
  if (name in SOLID) return { attrs: 'fill="currentColor"', body: SOLID[name as SolidIcon] };
  return { attrs: 'fill="currentColor"', body: PAD[name as PadIcon] };
}

const escapeText = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The icon as SVG markup, sized 1em so it follows the text around it. Pure. */
export function iconSvg(name: IconName, o: IconOptions = {}): string {
  const { attrs, body } = parts(name);
  const cls = `ico ico-${name}${o.className ? ` ${o.className}` : ''}`;
  const a11y = o.title
    ? `role="img" aria-label="${escapeText(o.title)}"`
    : 'aria-hidden="true" focusable="false"';
  const title = o.title ? `<title>${escapeText(o.title)}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em" class="${cls}" ${a11y} ${attrs}>${title}${body}</svg>`;
}

/** The icon as an element, ready to append. */
export function icon(name: IconName, o: IconOptions = {}): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = iconSvg(name, o);
  return t.content.firstElementChild as SVGSVGElement;
}
