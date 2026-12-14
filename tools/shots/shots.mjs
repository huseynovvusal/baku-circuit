/**
 * Screenshot list. One entry = one PNG in docs/screenshots/<name>.png.
 * name:     "<phase>-<short-name>", e.g. "p0-map-overview"
 * query:    URL query string for the app (camera, later scene and seed)
 * viewport: CSS pixels, rendered at 2x
 * steps:    optional async (page) => void, runs after the first frame (key presses, waits)
 */
const HD = { width: 1280, height: 720 };

export const shots = [
  { name: 'p0-map-overview', query: '?scene=map', viewport: HD },
  { name: 'p0-map-start-pit', query: '?scene=map&x=780&y=-420&zoom=1.1', viewport: HD },
  { name: 'p0-map-castle', query: '?scene=map&x=-560&y=40&zoom=2.4', viewport: HD },
  { name: 'p1-gallery', query: '?scene=gallery', viewport: HD },
];
