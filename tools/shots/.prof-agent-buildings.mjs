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
  const { PrismPainter } = await import('/src/render/buildings/PrismPainter.ts');
  const { PixelLine } = await import('/src/render/buildings/PixelLine.ts');
  const { bakuTrack, bakuWorld } = await import('/src/world/baku.ts');
  const W = 1200, H = 680;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { alpha: false }); };
  const ctx = mk(), sh = mk();
  const acc = {};
  const wrap = (proto, name, label) => { const f = proto[name]; proto[name] = function (...a) { const t = performance.now(); const r = f.apply(this, a); acc[label] = (acc[label] ?? 0) + performance.now() - t; return r; }; };
  wrap(PrismPainter.prototype, 'roof', 'roof');
  wrap(PrismPainter.prototype, 'shadowPath', 'shadowPath');
  wrap(PixelLine.prototype, 'draw', 'lines');
  wrap(PixelLine.prototype, 'vertical', 'lines');
  wrap(BuildingRenderer.prototype, 'collect', 'collect');
  wrap(PrismPainter.prototype, 'wall', 'wall(incl lines)');
  const out = {};
  for (const d of [700, 2600, 3600]) {
    const b = new BuildingRenderer(bakuWorld.buildings);
    const scene = new Scene().add(b);
    const empty = new Scene();
    const cam = new FollowCamera();
    const p = bakuTrack.pointAt(d + 20);
    cam.lookAt(p[0], p[1], bakuTrack.headingAt(d)); cam.update(W / 2, H * 0.7);
    scene.draw(ctx, sh, cam, W, H);
    for (const k in acc) delete acc[k];
    let t = performance.now();
    for (let i = 0; i < 40; i++) { scene.draw(ctx, sh, cam, W, H); ctx.getImageData(0, 0, 1, 1); }
    const total = (performance.now() - t) / 40;
    t = performance.now();
    for (let i = 0; i < 40; i++) { empty.draw(ctx, sh, cam, W, H); ctx.getImageData(0, 0, 1, 1); }
    const base = (performance.now() - t) / 40;
    const per = {}; for (const k in acc) per[k] = +(acc[k] / 40).toFixed(2);
    out['at' + d] = { total: +total.toFixed(2), emptyScene: +base.toFixed(2), ...per };
  }
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
