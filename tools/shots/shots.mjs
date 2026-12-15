/**
 * Screenshot list. One entry = one PNG in docs/screenshots/<name>.png.
 * name:     "<phase>-<short-name>", e.g. "p0-map-overview"
 * query:    URL query string for the app (camera, later scene and seed)
 * viewport: CSS pixels, rendered at 2x
 * steps:    optional async (page) => void, runs after the first frame (key presses, waits)
 */
const HD = { width: 1280, height: 720 };

/** Wait for a picture of the page the steps opened (a fresh page sets data-ready again). */
async function ready(page) {
  await page.waitForSelector('html[data-ready="1"]', { timeout: 120000 });
}

/** Click a menu entry by its label, then give the panel a moment to draw. */
function clickMenu(label) {
  return async (page) => {
    await page.getByRole('button', { name: label }).first().click();
    await page.waitForTimeout(300);
  };
}

/** A race short enough to finish in a frozen shot: 10 cars, one lap, the autopilot in the player's car. */
const SHORT_RACE = '?session=race&cars=10&laps=1&demo=1';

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
  // the finished game: menus, weekend, race flow, flags, results, replay (p3 = release)
  {
    name: 'p3-title',
    query: '',
    viewport: HD,
    steps: async (page) => {
      await page.waitForTimeout(1500);
    },
  },
  { name: 'p3-main-menu', query: '?session=menu&t=2', viewport: HD },
  { name: 'p3-weekend-menu', query: '?session=menu&panel=sessions&t=2', viewport: HD },
  { name: 'p3-settings', query: '?session=menu&t=2', viewport: HD, steps: clickMenu('AYARLAR') },
  { name: 'p3-controls', query: '?session=menu&t=2', viewport: HD, steps: clickMenu('İDARƏETMƏ') },
  { name: 'p3-standings', query: '?session=menu&panel=season&season=demo&t=2', viewport: HD },
  { name: 'p3-quali', query: '?session=quali&quali=short&cars=20&demo=1&t=700', viewport: HD },
  { name: 'p3-start-lights', query: '?session=race&cars=20&dist=10&demo=1&t=3.6', viewport: HD },
  {
    name: 'p3-formation',
    query: '?session=race&cars=20&dist=10&demo=1&formation=1&t=40',
    viewport: HD,
  },
  { name: 'p3-race-pack', query: '?session=race&cars=20&dist=10&demo=1&t=24', viewport: HD },
  { name: 'p3-tyres', query: '?session=race&cars=10&dist=25&demo=1&wear=3&t=330', viewport: HD },
  { name: 'p3-pit-stop', query: '?session=race&cars=10&dist=10&demo=1&box=1&t=150', viewport: HD },
  {
    name: 'p3-safety-car',
    query: '?session=race&cars=20&dist=10&demo=1&incident=2600@30&type=sc&t=40',
    viewport: HD,
  },
  {
    name: 'p3-red-flag',
    query: '?session=race&cars=20&dist=10&demo=1&incident=2600@30&type=red&t=60',
    viewport: HD,
  },
  {
    name: 'p3-restart',
    query: '?session=race&cars=20&dist=10&demo=1&incident=2600@30&type=vsc&t=70',
    viewport: HD,
  },
  {
    // the standing restart after the red flag: the grid card lists the race order, as the tower does
    name: 'p3-restart-grid',
    query: '?session=race&cars=20&dist=10&demo=1&seed=3&incident=2600@30&type=red&t=452',
    viewport: HD,
  },
  {
    // the demo car a second behind at the detection line: Overtake Mode in use on the run to T1 (ÖTMƏ lit)
    name: 'p3-overtake',
    query: '?session=race&cars=20&dist=10&demo=1&t=282.5',
    viewport: HD,
  },
  { name: 'p3-podium', query: `${SHORT_RACE}&t=150`, viewport: HD },
  {
    name: 'p3-replay',
    query: `${SHORT_RACE}&savereplay=1&t=40`,
    viewport: HD,
    steps: async (page) => {
      // the race page kept its replay (IndexedDB, same browser context): watch it from 30 s in
      await page.waitForTimeout(1500);
      await page.goto(new URL('?scene=replay&seek=3600&follow=0', page.url()).href);
      await ready(page);
      await page.waitForTimeout(2500);
    },
  },
];
