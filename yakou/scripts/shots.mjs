// Stage-1 captures (spec 8): ?seed=1 at 10s, 60s and 180s, at 1440×900 and 390×844.
// Usage: npm run shots [-- --out=dir --times=10,60,180 --query=seed=1]
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'shots'));
const times = arg('times', '10,60,180').split(',').map(Number);
const query = arg('query', 'seed=1');
mkdirSync(out, { recursive: true });

const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:5199${server.config.base}`;

// Real GPU through the installed Chrome when available; SwiftShader runs at ~2 fps and the sim falls behind.
// --nogl disables WebGL to check the Canvas 2D fallback.
const useGpu = process.argv.includes('--swiftshader') ? false : true;
const noGl = process.argv.includes('--nogl') ? ['--disable-webgl', '--disable-webgl2'] : [];
const browser = useGpu
  ? await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', ...noGl] })
  : await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sizes = [
  { name: 'desktop', width: 1440, height: 900, scale: 1 },
  { name: 'phone', width: 390, height: 844, scale: 2 },
];

await Promise.all(sizes.map(async (s) => {
  const page = await browser.newPage({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${s.name}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`[${s.name}] pageerror: ${e.message}`));
  await page.goto(`${base}?${query}&debug=1`);
  const t0 = Date.now();
  for (const t of times) {
    const wait = t * 1000 - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    const hud = await page.locator('.debug').textContent().catch(() => '');
    await page.evaluate(() => { const d = document.querySelector('.debug'); if (d) d.style.visibility = 'hidden'; });
    const file = `${out}/${s.name}-${t}s.png`;
    await page.screenshot({ path: file });
    await page.evaluate(() => { const d = document.querySelector('.debug'); if (d) d.style.visibility = 'visible'; });
    console.log(`${file}  |  ${hud?.replace(/\n/g, '  |  ')}`);
  }
  await page.close();
}));

await browser.close();
await server.close();
