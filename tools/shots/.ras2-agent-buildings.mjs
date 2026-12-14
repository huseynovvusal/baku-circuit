import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://localhost:4184/?scene=map');
const r = await page.evaluate(() => {
  const W = 1200, H = 680;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d', { alpha: false });
  const mkSrc = (w, h) => { const s = document.createElement('canvas'); s.width = w; s.height = h; const sc = s.getContext('2d'); for (let i = 0; i < 3000; i++) { sc.fillStyle = `hsl(${i % 360},50%,50%)`; sc.fillRect(Math.random() * w, Math.random() * h, 8, 8); } return s; };
  ctx.imageSmoothingEnabled = false;
  const time = (f) => { f(); ctx.getImageData(0, 0, 1, 1); const t = performance.now(); for (let i = 0; i < 30; i++) { f(); ctx.getImageData(0, 0, 1, 1); } return +((performance.now() - t) / 30).toFixed(2); };
  const out = {};
  for (const [w, h] of [[1024, 300], [4000, 300], [8000, 300], [16000, 300]]) {
    const s = mkSrc(w, h);
    out[w] = time(() => { ctx.setTransform(1, 0.3, 0, 1.2, 0, 0); ctx.drawImage(s, 0, 0, 1000, 300, 0, 0, 1000, 300); ctx.setTransform(1, -0.2, 0, 1.2, 0, 300); ctx.drawImage(s, 0, 0, 1000, 300, 0, 0, 1000, 300); });
  }
  out.smoothOn = (() => { ctx.imageSmoothingEnabled = true; const s = mkSrc(1024, 300); const v = time(() => { ctx.setTransform(1, 0.3, 0, 1.2, 0, 0); ctx.drawImage(s, 0, 0, 1000, 300, 0, 0, 1000, 300); ctx.setTransform(1, -0.2, 0, 1.2, 0, 300); ctx.drawImage(s, 0, 0, 1000, 300, 0, 0, 1000, 300); }); ctx.imageSmoothingEnabled = false; return v; })();
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
