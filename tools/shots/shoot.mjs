/**
 * Headless screenshots of the game.
 *   npm run shots              all shots, against a production build (vite preview)
 *   npm run shots -- p0        only shots whose name contains "p0"
 *   npm run shots -- --dev     use the dev server instead of a build (faster while iterating)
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

async function serve() {
  if (dev) {
    const server = await createServer({ root, logLevel: 'error', server: { port: 4179 } });
    await server.listen();
    return { url: server.resolvedUrls?.local[0], close: () => server.close() };
  }
  await build({ root, logLevel: 'error' });
  const server = await preview({ root, logLevel: 'error', preview: { port: 4179 } });
  return { url: server.resolvedUrls?.local[0], close: () => server.close() };
}

const wanted = shots.filter((s) => s.name.includes(filter));
if (wanted.length === 0) {
  console.error(`No shot matches "${filter}"`);
  process.exit(1);
}

const site = await serve();
if (!site.url) throw new Error('Server did not report a local URL');
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
let failed = 0;
try {
  for (const shot of wanted) {
    const context = await browser.newContext({ viewport: shot.viewport, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(site.url + shot.query);
    await page.waitForSelector('html[data-ready="1"]', { timeout: 15000 });
    if (shot.steps) await shot.steps(page);
    const file = `${outDir}/${shot.name}.png`;
    await page.screenshot({ path: file });
    await context.close();
    if (errors.length > 0) {
      failed++;
      console.error(`FAIL ${shot.name}: ${errors.join(' | ')}`);
    } else {
      console.log(`ok   docs/screenshots/${shot.name}.png`);
    }
  }
} finally {
  await browser.close();
  await site.close();
}
process.exit(failed > 0 ? 1 : 0);
