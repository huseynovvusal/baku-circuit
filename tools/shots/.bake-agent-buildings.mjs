import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://localhost:4184/?scene=map');
await page.waitForTimeout(1000);
const r = await page.evaluate(async () => {
  const { Building } = await import('/src/render/buildings/Building.ts');
  const { PrismPainter } = await import('/src/render/buildings/PrismPainter.ts');
  const { bakuWorld } = await import('/src/world/baku.ts');
  const painter = new PrismPainter();
  const t = [];
  let total = 0;
  for (const raw of bakuWorld.buildings) {
    const b = Building.from(raw, painter); if (!b) continue;
    while (!b.baked) { const t0 = performance.now(); const bytes = b.bakeStep(); t.push([performance.now() - t0, bytes, raw.id, raw.h]); total += bytes; }
  }
  t.sort((a, b) => b[0] - a[0]);
  const ms = t.map((x) => x[0]);
  return { steps: t.length, totalMB: +(total / 1048576).toFixed(0), sumMs: +ms.reduce((a, b) => a + b, 0).toFixed(0), p50: +ms[Math.floor(ms.length / 2)].toFixed(2), p95: +ms[Math.floor(ms.length * 0.05)].toFixed(2), top: t.slice(0, 8).map((x) => [+x[0].toFixed(1), +(x[1] / 1048576).toFixed(1), x[2], x[3]]) };
});
console.log(JSON.stringify(r));
await browser.close();
