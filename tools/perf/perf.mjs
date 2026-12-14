/**
 * Frame-time measurements of the demo drive in headless Chromium.
 *   node tools/perf/perf.mjs                       default matrix against a production build (vite preview)
 *   node tools/perf/perf.mjs --dev                 use the dev server instead
 *   node tools/perf/perf.mjs --only=c10-1280x720@2 only cases whose name contains this text
 *   node tools/perf/perf.mjs --profile=c20-1280x720@2-at0  CPU profile of one case, top self-time functions
 *   options: --port=4183 --warmup=3 --seconds=20 --repeat=1 --out=<results.json> --dist=<build dir>
 * Each case loads `/?demo=1&cars=N&at=D`, waits for the first frame, warms up, then records every
 * frame: the interval between frames and the time spent inside the requestAnimationFrame callbacks (script
 * plus canvas calls issued by the game). Several callbacks run in one frame (the game loop and the menu shell's
 * gamepad tick): they share the frame's timestamp and count as one frame, their times summed. Long tasks (over
 * 50 ms) come from PerformanceObserver.
 * A reload during a case (with --dev, any source edit reloads the page and clears the recorder) would leave
 * nothing recorded: the dev server runs without HMR or file watching, and a case that still records fewer than
 * two frames or sees a reload is run again (up to two more times), then reported with `reloads` set.
 */
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { SourceMap } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, createServer, preview } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const dev = args.includes('--dev');
const port = Number(option('port') ?? 4183);
const warmup = Number(option('warmup') ?? 3);
const seconds = Number(option('seconds') ?? 20);
const repeat = Number(option('repeat') ?? 1);
const only = option('only') ?? '';
const profileCase = option('profile');
const outFile = option('out');
const distDir = option('dist') ?? `${root}node_modules/.perf-dist`;

const VIEWPORTS = {
  '1280x720@1': { width: 1280, height: 720, dpr: 1 },
  '1280x720@2': { width: 1280, height: 720, dpr: 2 },
  '1920x1080@1': { width: 1920, height: 1080, dpr: 1 },
  'phone390x844@3': { width: 390, height: 844, dpr: 3, mobile: true },
};
const STARTS = [0, 2600, 3600];

/** Full matrix for 10 cars, the other car counts only at 1280x720 DPR 2. */
function matrix() {
  const cases = [];
  for (const cars of [1, 10, 20])
    for (const [vp, viewport] of Object.entries(VIEWPORTS))
      for (const at of STARTS) {
        if (cars !== 10 && vp !== '1280x720@2') continue;
        cases.push({ name: `c${cars}-${vp}-at${at}`, cars, at, viewport });
      }
  return cases;
}

async function serve() {
  if (dev) {
    const server = await createServer({
      root,
      logLevel: 'error',
      // no HMR and no watcher: other edits to the tree must not reload the page mid-measurement
      server: { port, strictPort: true, hmr: false, watch: null },
    });
    await server.listen();
    return { url: server.resolvedUrls?.local[0], close: () => server.close() };
  }
  await build({
    root,
    logLevel: 'error',
    build: { outDir: distDir, emptyOutDir: true, sourcemap: Boolean(profileCase) },
  });
  const server = await preview({
    root,
    logLevel: 'error',
    build: { outDir: distDir },
    preview: { port, strictPort: true },
  });
  return { url: server.resolvedUrls?.local[0], close: () => server.close() };
}

/** Runs in the page before any game code: wraps requestAnimationFrame to time every callback. */
function instrument() {
  const rec = { on: false, stamps: [], script: [], callbacks: 0, longTasks: [], firstFrame: null };
  window.__perf = rec;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    raf((now) => {
      const t0 = performance.now();
      cb(now);
      const t1 = performance.now();
      if (rec.firstFrame === null) rec.firstFrame = t1;
      if (rec.on) {
        rec.callbacks++;
        // callbacks of the same frame get the same timestamp: one frame, their script times added up
        const last = rec.stamps.length - 1;
        if (last >= 0 && rec.stamps[last] === now) rec.script[last] += t1 - t0;
        else {
          rec.stamps.push(now);
          rec.script.push(t1 - t0);
        }
      }
    });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries())
      if (rec.on) rec.longTasks.push({ start: e.startTime, ms: e.duration });
  }).observe({ type: 'longtask', buffered: false });
}

const pct = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
const r1 = (v) => Math.round(v * 10) / 10;

function summarise(raw) {
  const iv = [];
  for (let i = 1; i < raw.stamps.length; i++) iv.push(raw.stamps[i] - raw.stamps[i - 1]);
  const s = [...iv].sort((a, b) => a - b);
  const sc = [...raw.script].sort((a, b) => a - b);
  const total = raw.stamps.length > 1 ? raw.stamps.at(-1) - raw.stamps[0] : 0;
  return {
    frames: raw.stamps.length,
    callbacks: raw.callbacks,
    fps: total > 0 ? r1((iv.length / total) * 1000) : 0,
    p50: r1(pct(s, 50)),
    p95: r1(pct(s, 95)),
    p99: r1(pct(s, 99)),
    max: r1(s.at(-1) ?? 0),
    over20: iv.filter((v) => v > 20).length,
    over33: iv.filter((v) => v > 33).length,
    scriptP50: r1(pct(sc, 50)),
    scriptP95: r1(pct(sc, 95)),
    scriptMax: r1(sc.at(-1) ?? 0),
    longTasks: raw.longTasks.length,
    longestTask: r1(Math.max(0, ...raw.longTasks.map((t) => t.ms))),
    firstFrameMs: r1(raw.firstFrame ?? -1),
    heapMB: raw.heap ? r1(raw.heap / 1048576) : null,
  };
}

async function runOnce(browser, base, c, profile) {
  const v = c.viewport;
  const context = await browser.newContext({
    viewport: { width: v.width, height: v.height },
    deviceScaleFactor: v.dpr,
    isMobile: v.mobile ?? false,
  });
  await context.addInitScript(instrument);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto(`${base}?demo=1&cars=${c.cars}&at=${c.at}`);
  await page.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  await page.waitForTimeout(warmup * 1000);
  let cdp = null;
  if (profile) {
    cdp = await context.newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  const loadsBefore = loads;
  await page.evaluate(() => {
    window.__perf.on = true;
  });
  await page.waitForTimeout(seconds * 1000);
  const empty = {
    stamps: [],
    script: [],
    callbacks: 0,
    longTasks: [],
    firstFrame: null,
    heap: null,
  };
  const raw = await page
    .evaluate(() => {
      const p = window.__perf;
      p.on = false;
      return { ...p, heap: performance.memory?.usedJSHeapSize ?? null };
    })
    .catch(() => empty); // the page was navigating
  const reloads = loads - loadsBefore;
  let prof = null;
  if (cdp) prof = (await cdp.send('Profiler.stop')).profile;
  await context.close();
  return { name: c.name, ...summarise(raw), reloads, errors, raw, prof };
}

/** One case, run again (up to twice) if the page reloaded or nothing was recorded. */
async function runCase(browser, base, c, profile) {
  let r = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    r = await runOnce(browser, base, c, profile);
    if (r.reloads === 0 && r.frames >= 2) return r;
    console.error(`${c.name}: ${r.frames} frames, ${r.reloads} reloads; running it again`);
  }
  return r;
}

const maps = new Map();
/** Source map of a built bundle, so a profile of the minified build still names src files and lines. */
function mapFor(url) {
  const m = /\/(assets\/[^/?]+\.js)/.exec(url);
  if (dev || !m?.[1]) return null;
  if (!maps.has(m[1])) {
    try {
      maps.set(m[1], new SourceMap(JSON.parse(readFileSync(`${distDir}/${m[1]}.map`, 'utf8'))));
    } catch {
      maps.set(m[1], null);
    }
  }
  return maps.get(m[1]);
}

const label = (f) => {
  const origin = mapFor(f.url)?.findOrigin(f.lineNumber + 1, f.columnNumber + 1);
  if (origin?.fileName) {
    const file = origin.fileName.replace(/^.*?\/(src|node_modules)\//, '$1/');
    return `${origin.name ?? f.functionName} ${file}:${origin.lineNumber}`;
  }
  const file = f.url.replace(/^.*?\/(src|assets|node_modules)\//, '$1/').replace(/\?.*$/, '');
  return `${f.functionName || '(anonymous)'} ${file}:${f.lineNumber + 1}`;
};

/**
 * Self time per function (summed over all nodes with the same function, file and line), over samples
 * `from` to `to`. With `inclusive`, time of every function on the stack (each counted once per sample).
 */
function topSelf(profile, n, from = 0, to = profile.samples.length, inclusive = false) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const parent = new Map();
  for (const node of profile.nodes) for (const c of node.children ?? []) parent.set(c, node.id);
  const by = new Map();
  let total = 0;
  for (let i = from; i < to; i++) {
    const t = (profile.timeDeltas[i + 1] ?? 0) / 1000;
    total += t;
    let id = profile.samples[i];
    const seen = new Set();
    while (id !== undefined) {
      const node = nodes.get(id);
      if (!node) break;
      const key = label(node.callFrame);
      if (!seen.has(key)) by.set(key, (by.get(key) ?? 0) + t);
      seen.add(key);
      if (!inclusive) break;
      id = parent.get(id);
    }
  }
  return [...by.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([fn, ms]) => ({ fn, ms: Math.round(ms), pct: r1((ms / total) * 100) }));
}

/** The longest run of samples with no idle time between them: the worst stall in the profile. */
function longestBusy(profile) {
  const idle = new Set(
    profile.nodes.filter((node) => node.callFrame.functionName === '(idle)').map((node) => node.id),
  );
  let best = { from: 0, to: 0, ms: 0 };
  let start = 0;
  let ms = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    if (idle.has(profile.samples[i])) {
      start = i + 1;
      ms = 0;
      continue;
    }
    ms += (profile.timeDeltas[i + 1] ?? 0) / 1000;
    if (ms > best.ms) best = { from: start, to: i + 1, ms };
  }
  return best;
}

const cases = profileCase
  ? matrix().filter((c) => c.name === profileCase)
  : matrix().filter((c) => c.name.includes(only));
if (cases.length === 0) {
  console.error('No case matches');
  process.exit(1);
}
const site = await serve();
if (!site.url) throw new Error('Server did not report a local URL');
const browser = await chromium.launch();
const results = [];
try {
  for (const c of cases)
    for (let k = 0; k < repeat; k++) {
      const r = await runCase(browser, site.url, c, Boolean(profileCase));
      const { raw, prof, ...summary } = r;
      results.push({ ...summary, mode: dev ? 'dev' : 'build' });
      console.log(JSON.stringify(summary));
      if (prof) {
        console.log('top self time, whole run');
        console.table(topSelf(prof, 15));
        console.log('top inclusive time, whole run');
        console.table(topSelf(prof, 25, 0, prof.samples.length, true));
        const stall = longestBusy(prof);
        console.log(`longest busy stretch: ${r1(stall.ms)} ms, inclusive time inside it`);
        console.table(topSelf(prof, 20, stall.from, stall.to, true));
        const big = raw.longTasks.sort((a, b) => b.ms - a.ms).slice(0, 10);
        console.log('long tasks (ms):', big.map((t) => r1(t.ms)).join(', ') || 'none');
        if (outFile)
          await writeFile(outFile.replace(/\.json$/, '.cpuprofile'), JSON.stringify(prof));
      }
      if (outFile) {
        await writeFile(outFile, JSON.stringify(results, null, 1));
        await writeFile(
          outFile.replace(/\.json$/, `.${c.name}.${k}.frames.json`),
          JSON.stringify(raw),
        );
      }
    }
} finally {
  await browser.close();
  await site.close();
}
