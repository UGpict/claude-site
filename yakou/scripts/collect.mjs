// Stage-3 check: collect all 12 by tapping what the detector reports; then reload and confirm the save.
// Usage: node scripts/collect.mjs [--query=seed=1] [--max=600]
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = 'shots/collect';
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5197, strictPort: true }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:5197${server.config.base}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(`${base}?debug=1`);
await page.evaluate(() => localStorage.clear());
await page.reload();
const t0 = Date.now();
const max = Number(arg('max', '600')) * 1000;
let shot = false;
while (Date.now() - t0 < max) {
  const targets = await page.evaluate(() => window.__yakou.targets());
  const have = await page.evaluate(() => window.__yakou.collected());
  if (have.length === 12) break;
  const t = targets[0];
  if (t) {
    await page.mouse.click((t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2);
    const after = await page.evaluate(() => window.__yakou.collected());
    if (after.length > have.length) {
      console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s  collected ${after.filter((x) => !have.includes(x))} → ${after.length}/12`);
      if (!shot) { await page.waitForTimeout(700); await page.screenshot({ path: `${out}/1-collect.png` }); shot = true; }
    }
  }
  await page.waitForTimeout(400);
}
const final = await page.evaluate(() => window.__yakou.collected());
console.log('final', final.length, final.join(','));
await page.screenshot({ path: `${out}/2-dex-full.png` });
await page.click('.dex li:nth-child(3) button');
await page.screenshot({ path: `${out}/3-card.png` });
await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const popBefore = await page.evaluate(() => window.__yakou.population());
await page.evaluate(() => { const ev = new Event('pagehide'); window.dispatchEvent(ev); });
await page.reload();
await page.waitForTimeout(500);
console.log('after reload: dex', (await page.evaluate(() => window.__yakou.collected())).length, ' population', popBefore, '→', await page.evaluate(() => window.__yakou.population()));
await browser.close();
await server.close();
