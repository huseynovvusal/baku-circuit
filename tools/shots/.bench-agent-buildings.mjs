import { chromium } from 'playwright';
const base = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(base + '?scene=map');
await page.waitForTimeout(1500);
const r = await page.evaluate(async () => {
  const { Scene } = await import('/src/render/Scene.ts');
  const { FollowCamera } = await import('/src/render/FollowCamera.ts');
  const { BuildingRenderer } = await import('/src/render/buildings/index.ts');
  const { bakuTrack, bakuWorld } = await import('/src/world/baku.ts');
  const W = 1200, H = 680;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d'); };
  const ctx = mk(), sh = mk();
  const out = {};
  const stat = (a) => { const b = [...a].sort((x, y) => x - y); return { mean: +(b.reduce((x, y) => x + y, 0) / b.length).toFixed(2), p95: +(b[Math.floor(b.length * 0.95)]).toFixed(2), max: +(b[b.length - 1]).toFixed(2) }; };
  // steady state at fixed places
  for (const d of [700, 2600, 3600, 4800]) {
    const b = new BuildingRenderer(bakuWorld.buildings);
    const scene = new Scene().add(b);
    const cam = new FollowCamera();
    const p = bakuTrack.pointAt(d + 20), h = bakuTrack.headingAt(d);
    cam.lookAt(p[0], p[1], h);
    cam.update(W / 2, H * 0.7);
    const t0 = performance.now(); scene.draw(ctx, sh, cam, W, H); const first = performance.now() - t0;
    const ts = [];
    for (let i = 0; i < 60; i++) { const t = performance.now(); scene.draw(ctx, sh, cam, W, H); ctx.getImageData(0, 0, 1, 1); ts.push(performance.now() - t); }
    out['at' + d] = { first: +first.toFixed(1), visible: b.visible, ...stat(ts) };
  }
  // drive along the lap at 80 m/s, 60 fps, from cold
  const b = new BuildingRenderer(bakuWorld.buildings);
  const scene = new Scene().add(b);
  const cam = new FollowCamera();
  const ts = [];
  for (let d = 0; d < bakuTrack.length; d += 80 / 60) {
    const p = bakuTrack.pointAt(d + 20);
    cam.lookAt(p[0], p[1], bakuTrack.headingAt(d)); cam.update(W / 2, H * 0.7);
    const t = performance.now(); scene.draw(ctx, sh, cam, W, H); ctx.getImageData(0, 0, 1, 1); ts.push(performance.now() - t);
  }
  const s = [...ts].sort((x, y) => x - y);
  out.lap = { frames: ts.length, ...stat(ts), over8: ts.filter((t) => t > 8).length, over16: ts.filter((t) => t > 16).length, top5: s.slice(-5).map((x) => +x.toFixed(1)), mb: +(b.bytes / 1048576).toFixed(1), late: b.lateBakes };
  return out;
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
