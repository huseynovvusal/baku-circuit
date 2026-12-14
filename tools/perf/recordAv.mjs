/**
 * Records a gameplay clip with the game's own sound, in sync, as an mp4 (H.264 + AAC 192k).
 *   node tools/perf/recordAv.mjs --out=/some/dir/clip [--url='?demo=1&cars=10&at=0'] [--seconds=10]
 *   options: --fps=30 --width=1280 --height=720 --crf=18 --warm=3.5 (seconds of zero-time frames before
 *   the clip, so ground tiles and props are built) --port=4184 --dev (Vite dev server instead of a build)
 *   --check (puts a flash + click marker at 1 s and measures the audio/video offset in the finished mp4)
 *
 * Why not record in real time: headless Chromium on a shared machine renders far slower than real time, so
 * a live capture either drops frames or stretches the sound. Instead the page runs in recording mode
 * (`rec=<seconds>`, src/audio/capture.ts): this tool steps every frame with an exact timestamp of k / fps,
 * takes a screenshot of each, and the game schedules its sound for the same frames on an OfflineAudioContext
 * at the same times. Frame k and the sound it causes both sit at k / fps, whatever the machine's speed, and
 * the sound is rendered at its natural rate (no time stretch, no dropouts). It is slower than real time.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, createServer, preview } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const out = option('out');
if (!out) throw new Error('--out=<path without extension> is required');
const dev = args.includes('--dev');
const check = args.includes('--check');
const port = Number(option('port') ?? 4184);
const query = option('url') ?? '?demo=1&cars=10&at=0';
const seconds = Number(option('seconds') ?? 10);
const fps = Number(option('fps') ?? 30);
const width = Number(option('width') ?? 1280);
const height = Number(option('height') ?? 720);
const crf = option('crf') ?? '18';
const warm = Number(option('warm') ?? 3.5);
const distDir = option('dist') ?? `${root}node_modules/.av-dist`;
const ffmpeg = '/usr/bin/ffmpeg';
const MARK_AT = 1;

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

const run = (a, opts) => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...a], opts);

async function record(base) {
  const frames = `${out}-frames`;
  await rm(frames, { recursive: true, force: true });
  await mkdir(frames, { recursive: true });
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    const sep = query.includes('?') ? '&' : '?';
    await page.goto(`${base.replace(/\/$/, '')}/${query}${sep}rec=${String(seconds + 1)}`);
    await page.waitForFunction(() => '__av' in window, null, { timeout: 60000 });
    const step = (ms) => page.evaluate((m) => window.__av.step(m), ms);
    // loading: frames that take no game time, with real time between them for the page's own work
    // (the dev server may reload the page once while it optimises dependencies: wait for the hook again)
    const t0 = Date.now();
    while (Date.now() - t0 < 90000) {
      try {
        await step(0);
        if (await page.evaluate(() => document.documentElement.dataset.ready === '1')) break;
      } catch {
        await page.waitForFunction(() => '__av' in window, null, { timeout: 60000 });
      }
      await page.waitForTimeout(20);
    }
    const warmEnd = Date.now() + warm * 1000;
    while (Date.now() < warmEnd) {
      await step(0);
      await page.waitForTimeout(20);
    }
    const cdp = await page.context().newCDPSession(page);
    await page.evaluate(() => window.__av.begin());
    const count = Math.round(seconds * fps);
    const started = Date.now();
    for (let k = 0; k < count; k++) {
      if (check && k === Math.round(MARK_AT * fps)) await page.evaluate(() => window.__av.marker());
      await step(1000 / fps);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94 });
      await writeFile(
        join(frames, `${String(k).padStart(5, '0')}.jpg`),
        Buffer.from(shot.data, 'base64'),
      );
      if (k % (fps * 2) === 0) process.stdout.write(`frame ${String(k)}/${String(count)}\r`);
    }
    const wav = await page.evaluate(() => window.__av.recording());
    await writeFile(`${out}.wav`, Buffer.from(wav, 'base64'));
    console.log(
      `${String(count)} frames in ${((Date.now() - started) / 1000).toFixed(0)} s of recording`,
    );
  } finally {
    await browser.close();
  }
  return frames;
}

function mux(frames, quality) {
  run([
    '-framerate',
    String(fps),
    '-i',
    join(frames, '%05d.jpg'),
    '-i',
    `${out}.wav`,
    '-map',
    '0:v',
    '-map',
    '1:a',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    String(quality),
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-t',
    String(seconds),
    '-movflags',
    '+faststart',
    `${out}.mp4`,
  ]);
}

/** Time of the white flash (video) and of the 7 kHz click (audio) in the finished mp4, seconds. */
function measureSync() {
  const w = 32;
  const h = 18;
  const gray = run(
    ['-i', `${out}.mp4`, '-vf', `scale=${w}:${h},format=gray`, '-f', 'rawvideo', '-'],
    {
      maxBuffer: 1 << 28,
    },
  );
  let flash = -1;
  for (let k = 0; k * w * h < gray.length; k++) {
    let sum = 0;
    for (let i = 0; i < w * h; i++) sum += gray[k * w * h + i];
    if (sum / (w * h) > 235) {
      flash = k / fps;
      break;
    }
  }
  const rate = 48000;
  const pcm = run(['-i', `${out}.mp4`, '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'], {
    maxBuffer: 1 << 28,
  });
  const n = pcm.length / 2;
  const hop = 48;
  const w0 = (2 * Math.PI * 7000) / rate;
  const power = [];
  for (let s = 0; s + hop <= n; s += hop) {
    // Goertzel at 7 kHz over one millisecond
    let q1 = 0;
    let q2 = 0;
    for (let i = 0; i < hop; i++) {
      const q0 = 2 * Math.cos(w0) * q1 - q2 + pcm.readInt16LE((s + i) * 2) / 32768;
      q2 = q1;
      q1 = q0;
    }
    power.push(q1 * q1 + q2 * q2 - 2 * Math.cos(w0) * q1 * q2);
  }
  const peak = Math.max(...power);
  const onset = power.findIndex((p) => p > peak * 0.25);
  return { flash, click: (onset * hop) / rate };
}

const server = await serve();
try {
  if (!server.url) throw new Error('Server did not report a local URL');
  const frames = await record(server.url);
  let quality = Number(crf);
  mux(frames, quality);
  // keep a clip small enough to pass around
  while ((await stat(`${out}.mp4`)).size > 8e6 && quality < 28) {
    quality += 2;
    mux(frames, quality);
  }
  const size = (await stat(`${out}.mp4`)).size;
  console.log(`${out}.mp4: ${(size / 1e6).toFixed(1)} MB, crf ${String(quality)}`);
  if (check) {
    const { flash, click } = measureSync();
    console.log(
      `sync: flash ${flash.toFixed(3)} s, click ${click.toFixed(3)} s, audio - video ${((click - flash) * 1000).toFixed(1)} ms`,
    );
  }
  await rm(frames, { recursive: true, force: true });
} finally {
  await server.close();
}
