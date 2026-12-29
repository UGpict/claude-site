// UI states for review (HIG pass): top bar, settings popover (normal and confirming), dex card, finale choices.
// Usage: node scripts/ui-shots.mjs [--label=hig] → shots/ui/<label>/*.png
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const label = arg('label', 'hig');
const out = `shots/ui/${label}`;
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5193, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:5193${server.config.base}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

for (const [size, vp] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844, deviceScaleFactor: 2, hasTouch: true, isMobile: true }]]) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, ...vp });
  await page.goto(`${base}?seed=1&dex=5&style=plankton2`);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${size}-bar.png` });
  await page.click('.controls .gear');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${size}-settings.png` });
  await page.click('.controls .restart');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${size}-settings-confirm.png` });
  await page.click('.controls .cancel');
  await page.keyboard.press('Escape');
  await page.click('.dex button.known');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${size}-card.png` });
  await page.goto(`${base}?seed=1&finale=1`);
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${size}-finale.png` });
  await page.close();
}
await browser.close();
await server.close();
console.log(out);
