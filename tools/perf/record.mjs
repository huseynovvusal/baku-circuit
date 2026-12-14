/**
 * Records the demo drive as a video (Playwright recordVideo), then makes an mp4 and a GIF with ffmpeg.
 *   node tools/perf/record.mjs --out=/some/dir/drive [--url='?demo=1&cars=10&at=0'] [--seconds=14] [--dev]
 *   options: --port=4183 --width=1280 --height=720 --fps=10 (GIF frame rate) --gifWidth=426
 * Playwright records at 25 fps at most, so the clip shows layout and pop-in, not exact frame pacing.
 * A 14 s GIF at the defaults is about 6 MB.
 * Writes <out>.webm, <out>.mp4, <out>.gif and a few still frames <out>-f<N>.png for a close look.
 * Recording costs CPU, so frame pacing in the clip is a little worse than without it.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, createServer, preview } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const dev = args.includes('--dev');
const port = Number(option('port') ?? 4183);
const out = option('out');
const query = option('url') ?? '?demo=1&cars=10&at=0';
const seconds = Number(option('seconds') ?? 14);
const width = Number(option('width') ?? 1280);
const height = Number(option('height') ?? 720);
const gifFps = Number(option('fps') ?? 10);
const gifWidth = Number(option('gifWidth') ?? 426);
const distDir = option('dist') ?? `${root}node_modules/.perf-dist`;
if (!out) throw new Error('--out=<path without extension> is required');
const ffmpeg = '/usr/bin/ffmpeg';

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
  await build({ root, logLevel: 'error', build: { outDir: distDir, emptyOutDir: true } });
  const server = await preview({
    root,
    logLevel: 'error',
    build: { outDir: distDir },
    preview: { port, strictPort: true },
  });
  return { url: server.resolvedUrls?.local[0], close: () => server.close() };
}

const tmp = `${out}-video`;
await mkdir(tmp, { recursive: true });
const site = await serve();
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    recordVideo: { dir: tmp, size: { width, height } },
  });
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(site.url + query);
  await page.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  const lead = (Date.now() - t0) / 1000 + 1;
  await page.waitForTimeout((seconds + 1) * 1000);
  await context.close();
  const [file] = (await readdir(tmp)).filter((f) => f.endsWith('.webm'));
  if (!file) throw new Error('no video recorded');
  await rename(join(tmp, file), `${out}.webm`);
  const cut = ['-ss', lead.toFixed(2), '-t', String(seconds)];
  const run = (a) => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...a]);
  run([
    '-i',
    `${out}.webm`,
    ...cut,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '20',
    `${out}.mp4`,
  ]);
  const pal = `${out}-palette.png`;
  const scale = `fps=${gifFps},scale=${gifWidth}:-1:flags=lanczos`;
  run(['-i', `${out}.mp4`, '-vf', `${scale},palettegen=max_colors=48:stats_mode=diff`, pal]);
  run([
    '-i',
    `${out}.mp4`,
    '-i',
    pal,
    '-lavfi',
    `${scale}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    `${out}.gif`,
  ]);
  await rm(pal);
  for (const t of [2, 2.1, 2.2, 6, 10])
    run(['-ss', String(t), '-i', `${out}.mp4`, '-frames:v', '1', `${out}-f${String(t * 10)}.png`]);
  console.log(`ok ${out}.mp4 ${out}.gif (${dirname(out)})`);
} finally {
  await browser.close();
  await site.close();
  await rm(tmp, { recursive: true, force: true });
}
