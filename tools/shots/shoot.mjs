/**
 * Headless screenshots of the game.
 *   npm run shots              all shots, against a production build (vite preview)
 *   npm run shots -- p0        only shots whose name contains "p0"
 *   npm run shots -- --dev     use the dev server instead of a build (faster while iterating)
 *   node tools/shots/shoot.mjs --dev --port=4181 --url='?scene=city&x=-490&y=316' --out=/tmp/x.png
 *                              one ad-hoc shot of any URL to any file (1280x720 at 2x), not part of the list
 * First time on a new machine: npx playwright install chromium
 */
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, createServer, preview } from 'vite';
import { shots } from './shots.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const outDir = `${root}docs/screenshots`;
const args = process.argv.slice(2);
const dev = args.includes('--dev');
const filter = args.find((a) => !a.startsWith('--')) ?? '';
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const port = Number(option('port') ?? 4179);
const adHoc = option('url');

async function serve() {
  if (dev) {
    const server = await createServer({
      root,
      logLevel: 'error',
      server: { port, strictPort: true },
    });
    await server.listen();
    return { url: server.resolvedUrls?.local[0], close: () => server.close() };
  }
  await build({ root, logLevel: 'error' });
  const server = await preview({ root, logLevel: 'error', preview: { port, strictPort: true } });
  return { url: server.resolvedUrls?.local[0], close: () => server.close() };
}

const wanted =
  adHoc === undefined
    ? shots.filter((s) => s.name.includes(filter))
    : [
        {
          name: 'ad-hoc',
          query: adHoc,
          viewport: { width: 1280, height: 720 },
          file: option('out'),
        },
      ];
if (wanted.length === 0) {
  console.error(`No shot matches "${filter}"`);
  process.exit(1);
}

const site = await serve();
if (!site.url) throw new Error('Server did not report a local URL');
await mkdir(outDir, { recursive: true });
// PW_CHROMIUM: path to a local Chromium when the bundled build is not installed.
const browser = await chromium.launch(
  process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
);
let failed = 0;
try {
  for (const shot of wanted) {
    const context = await browser.newContext({ viewport: shot.viewport, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(site.url + shot.query);
    // a game URL without t= shows a loading screen first; data-ready comes with the first race frame
    await page.waitForSelector('html[data-ready="1"]', { timeout: 120000 });
    if (shot.steps) await shot.steps(page);
    const file = shot.file ?? `${outDir}/${shot.name}.png`;
    await page.screenshot({ path: file });
    await context.close();
    if (errors.length > 0) {
      failed++;
      console.error(`FAIL ${shot.name}: ${errors.join(' | ')}`);
    } else {
      console.log(`ok   ${shot.file ?? `docs/screenshots/${shot.name}.png`}`);
    }
  }
} finally {
  await browser.close();
  await site.close();
}
process.exit(failed > 0 ? 1 : 0);
