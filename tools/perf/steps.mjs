/**
 * Replays recorded frame times through the game's fixed-step rule (120 Hz, leftover carried, no render
 * interpolation) and reports how many simulation steps each drawn frame gets. Uneven step counts at an even
 * frame rate show up as judder: the world moves 1, 2 or 3 steps (8.3 ms each) between pictures.
 *   node tools/perf/steps.mjs <case>.frames.json [...]   files written by perf.mjs --out
 *   node tools/perf/steps.mjs --hz=60,120,144            synthetic displays with 0.3 ms timestamp jitter
 */
import { readFile } from 'node:fs/promises';

const STEP = 1 / 120;

function stepsFor(stamps) {
  let pending = 0;
  const counts = new Map();
  let changes = 0;
  let prev = -1;
  for (let i = 1; i < stamps.length; i++) {
    pending += Math.min(0.1, (stamps[i] - stamps[i - 1]) / 1000);
    const due = Math.floor(pending / STEP + 1e-9);
    pending -= due * STEP;
    counts.set(due, (counts.get(due) ?? 0) + 1);
    if (prev >= 0 && due !== prev) changes++;
    prev = due;
  }
  const n = stamps.length - 1;
  const share = [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([k, v]) => `${k}:${((v / n) * 100).toFixed(1)}%`)
    .join(' ');
  return `${share}  uneven-frame changes: ${((changes / n) * 100).toFixed(1)}% of frames`;
}

const args = process.argv.slice(2);
const hz = args.find((a) => a.startsWith('--hz='));
if (hz) {
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (const f of hz.slice(5).split(',').map(Number)) {
    const stamps = Array.from({ length: f * 20 }, (_, i) => (i * 1000) / f + rnd() * 0.6);
    console.log(`${f} Hz display: ${stepsFor(stamps)}`);
  }
}
for (const file of args.filter((a) => !a.startsWith('--'))) {
  const raw = JSON.parse(await readFile(file, 'utf8'));
  console.log(`${file.replace(/^.*\//, '')}: ${stepsFor(raw.stamps)}`);
}
