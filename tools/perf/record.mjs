/**
 * Records the demo drive as a video, then makes an mp4 and a GIF with ffmpeg.
 *   node tools/perf/record.mjs --out=/some/dir/drive [--url='?demo=1&cars=10&at=0'] [--seconds=14] [--dev] [--hq]
 *   options: --port=4183 --width=1280 --height=720 --fps=10 (GIF frame rate) --gifWidth=426 --crf=16
 * Default: Playwright recordVideo, 25 fps at most, VP8 at about 1.5 Mbit/s. That blurs pixel art and smears
 * thin lines, so it shows layout and pop-in, not fine detail. Writes <out>.webm too.
 * --hq: every composited frame as a lossless PNG over the DevTools screencast, kept in <out>-frames/ (file
 * names carry the frame time in ms), and an mp4 with the real frame times (variable frame rate, crf 10).
 * Use it to look for glitches frame by frame. It costs more CPU than the default.
 * --warm[=<metres>]: the game's loading phase prepares that much lap from the start (buildings and ground,
 * default seconds x 70 m) before the race starts, so the clip starts with everything built. Recording
 * always starts once the page is ready (loading done, first frame drawn).
 * Writes <out>.mp4, <out>.gif and a few still frames <out>-f<N>.png for a close look.
 * A 14 s GIF at the defaults is about 6 MB.
 * Recording costs CPU, so frame pacing in the clip is a little worse than without it.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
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
const hq = args.includes('--hq');
const crf = option('crf') ?? (hq ? '10' : '16');
const warmArg = args.find((a) => a === '--warm' || a.startsWith('--warm='));
const warm = warmArg === undefined ? null : Number(option('warm') ?? seconds * 70);
const url = (base) => base + query + (warm === null ? '' : `&warm=${String(Math.round(warm))}`);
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

const run = (a) => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...a]);
const x264 = ['-c:v', 'libx264', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-crf', crf];

/** Playwright's own recorder: low CPU cost, low quality. */
async function recordVideo(browser, url) {
  const tmp = `${out}-video`;
  await mkdir(tmp, { recursive: true });
  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      recordVideo: { dir: tmp, size: { width, height } },
    });
    const page = await context.newPage();
    const t0 = Date.now();
    await page.goto(url);
    await page.waitForSelector('html[data-ready="1"]', { timeout: 180000 });
    const lead = (Date.now() - t0) / 1000 + 1;
    await page.waitForTimeout((seconds + 1) * 1000);
    await context.close();
    const [file] = (await readdir(tmp)).filter((f) => f.endsWith('.webm'));
    if (!file) throw new Error('no video recorded');
    await rename(join(tmp, file), `${out}.webm`);
    run([
      '-i',
      `${out}.webm`,
      '-ss',
      lead.toFixed(2),
      '-t',
      String(seconds),
      ...x264,
      `${out}.mp4`,
    ]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/** Lossless PNG frames over the DevTools screencast, one per composited frame, with their times. */
async function recordScreencast(browser, url) {
  const dir = `${out}-frames`;
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForSelector('html[data-ready="1"]', { timeout: 180000 });
  const cdp = await context.newCDPSession(page);
  const frames = [];
  const writes = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const t = metadata.timestamp ?? Date.now() / 1000;
    const name = `${String(frames.length).padStart(5, '0')}-${String(Math.round(t * 1000))}.png`;
    frames.push({ name, t });
    writes.push(writeFile(join(dir, name), Buffer.from(data, 'base64')));
  });
  await cdp.send('Page.startScreencast', { format: 'png', maxWidth: width, maxHeight: height });
  await page.waitForTimeout(seconds * 1000);
  await cdp.send('Page.stopScreencast');
  await Promise.all(writes);
  await context.close();
  if (frames.length < 2) throw new Error('no frames recorded');
  // concat list with each frame's real duration (the last one gets the mean)
  const span = (frames.at(-1).t - frames[0].t) / (frames.length - 1);
  const list = frames
    .map((f, i) => {
      const d = i + 1 < frames.length ? frames[i + 1].t - f.t : span;
      return `file '${f.name}'\nduration ${d.toFixed(4)}`;
    })
    .join('\n');
  await writeFile(join(dir, 'frames.txt'), `${list}\nfile '${frames.at(-1).name}'\n`);
  run([
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    join(dir, 'frames.txt'),
    '-fps_mode',
    'vfr',
    ...x264,
    `${out}.mp4`,
  ]);
  const gaps = frames.slice(1).map((f, i) => (f.t - (frames[i]?.t ?? f.t)) * 1000);
  gaps.sort((a, b) => a - b);
  const q = (p) => gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))].toFixed(1);
  console.log(
    `${String(frames.length)} frames in ${String(seconds)} s; frame gap ms p50 ${q(0.5)} p95 ${q(0.95)} max ${q(1)}`,
  );
}

const site = await serve();
const browser = await chromium.launch();
try {
  if (hq) await recordScreencast(browser, url(site.url));
  else await recordVideo(browser, url(site.url));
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
}
