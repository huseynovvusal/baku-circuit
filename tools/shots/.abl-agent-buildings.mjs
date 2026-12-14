import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://localhost:4184/?scene=map');
await page.waitForTimeout(1000);
const r = await page.evaluate(async () => {
  const { Scene } = await import('/src/render/Scene.ts');
  const { FollowCamera } = await import('/src/render/FollowCamera.ts');
  const { BuildingRenderer } = await import('/src/render/buildings/index.ts');
  const { PrismPainter } = await import('/src/render/buildings/PrismPainter.ts');
  const { PixelLine } = await import('/src/render/buildings/PixelLine.ts');
  const { FacadeStrip } = await import('/src/render/buildings/FacadePainter.ts');
  const { bakuTrack, bakuWorld } = await import('/src/world/baku.ts');
  const W = 1200, H = 680;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { alpha: false }); };
  const ctx = mk(), sh = mk();
  const orig = { wall: FacadeStrip.prototype.drawWall, roof: PrismPainter.prototype.roof, line: PixelLine.prototype.draw, vert: PixelLine.prototype.vertical, sp: PrismPainter.prototype.shadowPath, fr: CanvasRenderingContext2D.prototype.fillRect };
  const setups = {
    all: () => {},
    noWallTex: () => { FacadeStrip.prototype.drawWall = function () {}; },
    noRoof: () => { PrismPainter.prototype.roof = function () {}; },
    noLines: () => { PixelLine.prototype.draw = function () {}; PixelLine.prototype.vertical = function () {}; },
    noShadow: () => { PrismPainter.prototype.shadowPath = function () {}; },
  };
  const out = {};
  for (const d of [2600, 3600]) {
    const b = new BuildingRenderer(bakuWorld.buildings);
    const scene = new Scene().add(b);
    const cam = new FollowCamera();
    const p = bakuTrack.pointAt(d + 20);
    cam.lookAt(p[0], p[1], bakuTrack.headingAt(d)); cam.update(W / 2, H * 0.7);
    scene.draw(ctx, sh, cam, W, H);
    const res = {};
    for (const [name, setup] of Object.entries(setups)) {
      setup();
      scene.draw(ctx, sh, cam, W, H); ctx.getImageData(0, 0, 1, 1);
      const t = performance.now();
      for (let i = 0; i < 30; i++) { scene.draw(ctx, sh, cam, W, H); ctx.getImageData(0, 0, 1, 1); }
      res[name] = +((performance.now() - t) / 30).toFixed(2);
      FacadeStrip.prototype.drawWall = orig.wall; PrismPainter.prototype.roof = orig.roof; PixelLine.prototype.draw = orig.line; PixelLine.prototype.vertical = orig.vert; PrismPainter.prototype.shadowPath = orig.sp;
    }
    out['at' + d] = res;
  }
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
