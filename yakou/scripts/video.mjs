// The 15-second introduction video (spec 8.4). Records 1280×720 with ?capture=1 (no UI) and a scripted hand:
// a few taps that sprout light, one slow drag for the wake, then stillness.
// Usage: npm run video   → shots/video/*.webm  (trim the first 2 s, which is page load; see README)
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

mkdirSync('shots/video', { recursive: true });
const server = await createServer({ server: { port: 5193, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: 'shots/video', size: { width: 1280, height: 720 } } });
const page = await context.newPage();
await page.goto(`http://localhost:5193${server.config.base}?seed=7&capture=1`);
await page.waitForTimeout(4000);
for (const [x, y] of [[420, 300], [860, 420], [640, 560]]) { await page.mouse.click(x, y); await page.waitForTimeout(1200); }
await page.mouse.move(200, 520);
await page.mouse.down();
for (let i = 0; i <= 60; i++) await page.mouse.move(200 + i * 14, 520 - Math.sin(i / 9) * 140, { steps: 2 });
await page.mouse.up();
await page.waitForTimeout(6500);
await context.close();
console.log('saved to', await page.video().path());
await browser.close();
await server.close();
