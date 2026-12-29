// Phase 3 review frames on a paused clock (v2 10, 13): a collection (name, motes, dex) and the finale "沖へ".
// Usage: node scripts/dex-shots.mjs [--label=p3] [--dist=<built dir>] → shots/dex/<label>/*.png
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const label = arg('label', 'p3');
const dist = arg('dist', '');
const port = Number(arg('port', '5198'));
const out = `shots/dex/${label}`;
mkdirSync(out, { recursive: true });
const server = dist
  ? await preview({ preview: { port, strictPort: true }, build: { outDir: dist }, logLevel: 'error' })
  : await createServer({ server: { port, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
if (!dist) await server.listen();
const base = `http://localhost:${port}${server.config.base}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

async function open(q, vp = { width: 1440, height: 900 }) {
  const page = await browser.newPage({ viewport: vp });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(`${base}?seed=1&debug=1&${q}`);
  return page;
}
const run = (page, s) => page.clock.runFor(s * 1000);

// collection: wait for a creature, tap it, watch the name, the motes and the dex
{
  const page = await open('dex=3');
  await run(page, 20);
  let t = null;
  for (let i = 0; i < 60 && !t; i++) { t = (await page.evaluate(() => window.__yakou.targets()))[0]; if (!t) await run(page, 1); }
  if (t) {
    const x = (t.x0 + t.x1) / 2, y = (t.y0 + t.y1) / 2;
    await page.screenshot({ path: `${out}/collect-0-before.png` });
    await page.mouse.click(x, y);
    let at = 0;
    for (const s of [0.3, 1, 2, 3.5, 6]) {
      await run(page, s - at); at = s;
      await page.screenshot({ path: `${out}/collect-${s}s.png` });
    }
    console.log('collected at', Math.round(x), Math.round(y));
  } else console.log('no target in 80 s');
  await page.close();
}
// finale
for (const [name, vp] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const page = await open('finale=1&capture=1', vp);
  let at = 0;
  for (const s of [2, 5, 8, 10, 14]) {
    await run(page, s - at); at = s;
    await page.screenshot({ path: `${out}/finale-${name}-${s}s.png` });
  }
  await page.close();
}
await browser.close();
if (dist) await new Promise((r) => server.httpServer.close(r)); else await server.close();
console.log(out);
