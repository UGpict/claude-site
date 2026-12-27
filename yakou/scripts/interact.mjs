// Stage-2 check: hint, tap ripple latency, drag wake, tide streak. Writes shots/interact/*.png.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = 'shots/interact';
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5198, strictPort: true }, logLevel: 'error' });
await server.listen();
const url = `http://localhost:5198${server.config.base}?seed=1&debug=1`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
await page.goto(url);

await page.waitForTimeout(4500);
console.log('hint opacity at 4.5s:', await page.$eval('#hint', (e) => getComputedStyle(e).opacity));
await page.screenshot({ path: `${out}/1-hint.png` });

// latency: time from pointerdown to the next painted frame
const latency = await page.evaluate(() => new Promise((resolve) => {
  const c = document.querySelector('canvas');
  const t0 = performance.now();
  c.dispatchEvent(new PointerEvent('pointerdown', { clientX: 720, clientY: 450, pointerId: 1, bubbles: true }));
  requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - t0)));
}));
console.log(`tap → ripple painted within ${latency.toFixed(0)} ms`);
await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerup', { clientX: 720, clientY: 450, pointerId: 1, bubbles: true })));
await page.waitForTimeout(350);
await page.screenshot({ path: `${out}/2-ripple.png` });
console.log('hint opacity after tap:', await page.$eval('#hint', (e) => getComputedStyle(e).opacity));
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/3-seed-grown.png` });

await page.mouse.move(300, 700);
await page.mouse.down();
for (let i = 0; i <= 30; i++) await page.mouse.move(300 + i * 25, 700 - Math.sin(i / 5) * 120, { steps: 2 });
await page.screenshot({ path: `${out}/4-wake.png` });
await page.mouse.up();

// rate limit: 10 quick taps, at most 4 seeds
const before = await page.$eval('.debug', (e) => e.textContent);
for (let i = 0; i < 10; i++) { await page.mouse.click(200 + i * 100, 200); }
await page.waitForTimeout(300);
console.log('debug after 10 taps:', (await page.$eval('.debug', (e) => e.textContent)).replace(/\n/g, ' | '));
void before;

// tide streak: wait until one is travelling
for (let i = 0; i < 120; i++) {
  const txt = await page.$eval('.debug', (e) => e.textContent);
  const m = /tide in ([\d.]+)/.exec(txt);
  if (m && Number(m[1]) > 9.0) break;
  await page.waitForTimeout(100);
}
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/5-tide.png` });

await page.waitForTimeout(9000);
console.log('body idle after 9s quiet:', await page.evaluate(() => document.body.classList.contains('idle')));

await browser.close();
await server.close();
