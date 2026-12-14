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
  // race weekend dressing round the lap: autopilot, 10 cars, simulate a few seconds and freeze
  { name: 'p2-start-grid', query: '?demo=1&cars=10&at=5930&t=2', viewport: HD },
  { name: 'p2-t1', query: '?demo=1&cars=10&at=150&t=4', viewport: HD },
  { name: 'p2-t3', query: '?demo=1&cars=10&at=1400&t=4', viewport: HD },
  { name: 'p2-castle', query: '?demo=1&cars=10&at=2600&t=4', viewport: HD },
  { name: 'p2-t15', query: '?demo=1&cars=10&at=3600&t=4', viewport: HD },
  { name: 'p2-t16', query: '?demo=1&cars=10&at=3900&t=4', viewport: HD },
  { name: 'p2-seafront', query: '?demo=1&cars=10&at=4900&t=4', viewport: HD },
  { name: 'p2-pit-entry', query: '?demo=1&cars=10&at=5480&t=4', viewport: HD },
  // landmarks: the Old City wall and the Double Gates (fixed camera: px/py metres, pa = direction up the screen)
  { name: 'p2-old-city-gates', query: '?cars=1&t=0.1&px=-570&py=40&pa=90', viewport: HD },
  { name: 'p2-old-city-wall-t10', query: '?demo=1&cars=3&at=2690&t=2', viewport: HD },
  { name: 'p2-old-city-wall-nw', query: '?cars=1&t=0.1&px=-735&py=80&pa=-120', viewport: HD },
  {
    name: 'p2-gallery-city-gate',
    query: '?scene=gallery&model=cityGate,cityWallTower&angles=4',
    viewport: HD,
  },
];
