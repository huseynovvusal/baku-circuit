import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://localhost:4184/?scene=map');
const r = await page.evaluate(() => {
  const W = 1200, H = 680;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d', { alpha: false });
  const s = document.createElement('canvas'); s.width = 1024; s.height = 1024; const sc = s.getContext('2d');
  for (let i = 0; i < 3000; i++) { sc.fillStyle = `hsl(${i % 360},50%,50%)`; sc.fillRect(Math.random() * 1024, Math.random() * 1024, 8, 8); }
  ctx.imageSmoothingEnabled = false;
  const gl = document.createElement('canvas').getContext('webgl');
  const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'none';
  const time = (f) => { f(); ctx.getImageData(0, 0, 1, 1); const t = performance.now(); for (let i = 0; i < 30; i++) { f(); ctx.getImageData(0, 0, 1, 1); } return +((performance.now() - t) / 30).toFixed(2); };
  return {
    renderer,
    nothing: time(() => {}),
    blitFull: time(() => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(s, 0, 0, W, H, 0, 0, W, H); }),
    shearFull: time(() => { ctx.setTransform(1, 0.3, 0, 1, 0, -200); ctx.drawImage(s, 0, 0, 1024, 1024, 0, 0, W, H); }),
    shearHalfAlpha: time(() => { ctx.globalAlpha = 0.5; ctx.setTransform(1, 0.3, 0, 1, 0, -200); ctx.drawImage(s, 0, 0, 1024, 1024, 0, 0, W, H); ctx.globalAlpha = 1; }),
    fillShearFull: time(() => { ctx.setTransform(1, 0.3, 0, 1, 0, -200); ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(0, 0, W, H); }),
    rotScaleFull: time(() => { ctx.setTransform(0.9, 0.3, -0.3, 0.7, 300, 0); ctx.drawImage(s, 0, 0, 1024, 1024, 0, 0, W, H); }),
  };
});
console.log(JSON.stringify(r));
await browser.close();
