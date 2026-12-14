import { chromium } from 'playwright';
const [base, ...queries] = process.argv.slice(2);
const browser = await chromium.launch();
for (const q of queries) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  await page.goto(base + q);
  await page.waitForTimeout(1500);
  const r = await page.evaluate(async () => {
    const { BuildingRenderer } = await import('/src/render/buildings/BuildingRenderer.ts');
    const { PrismPainter } = await import('/src/render/buildings/PrismPainter.ts');
    const { PixelLine } = await import('/src/render/buildings/PixelLine.ts');
    let acc = 0, depth = 0;
    const wrap = (proto, name) => { const f = proto[name]; proto[name] = function (...a) { if (depth++ > 0) { try { return f.apply(this, a); } finally { depth--; } } const t = performance.now(); try { return f.apply(this, a); } finally { acc += performance.now() - t; depth--; } }; };
    for (const n of ['wall', 'roof', 'topLine', 'footLine', 'whole', 'shadowPath']) wrap(PrismPainter.prototype, n);
    for (const n of ['draw', 'vertical']) wrap(PixelLine.prototype, n);
    wrap(BuildingRenderer.prototype, 'collect');
    const collect = BuildingRenderer.prototype.collect;
    let off = false;
    BuildingRenderer.prototype.collect = function (...a) { if (!off) collect.apply(this, a); };
    const frames = { on: [], off: [], js: [] };
    let last = performance.now();
    let mode = 'on';
    const tick = (now) => { frames[mode].push(now - last); if (mode === 'on') frames.js.push(acc); acc = 0; last = now; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(4000); mode = 'off'; off = true; await wait(3000);
    const s = (a) => { const b = a.slice(2).sort((x, y) => x - y); return { n: b.length, mean: +(b.reduce((x, y) => x + y, 0) / b.length).toFixed(2), p95: +(b[Math.floor(b.length * 0.95)] ?? 0).toFixed(2), max: +(b[b.length - 1] ?? 0).toFixed(2) }; };
    return { buildingJs: s(frames.js), frameOn: s(frames.on), frameOff: s(frames.off) };
  });
  console.log(q, JSON.stringify(r));
  await page.close();
}
await browser.close();
