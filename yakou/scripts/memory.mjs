// Phase 4 (v2 12): no memory growth over a long run. The page runs on a paused clock for --minutes of shown time,
// tapping now and then (ripples, tap light, collections, names, motes) and dragging, with GC before each sample.
// Usage: node scripts/memory.mjs [--minutes=30] [--every=5] [--phone]
import { preview } from 'vite';
import { chromium } from 'playwright';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const minutes = Number(arg('minutes', '30')), every = Number(arg('every', '5'));
const phone = process.argv.includes('--phone');
const vp = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const server = await preview({ preview: { port: 5203, strictPort: true }, build: { outDir: '../public/portfolio/yakou' }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: vp });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.clock.install({ time: 0 });
await page.clock.pauseAt(1000);
await page.goto('http://localhost:5203/portfolio/yakou/?debug=1');
await page.evaluate(() => localStorage.clear());
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');

async function sample(min) {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  const y = await page.evaluate(() => ({ dex: window.__yakou.collected().length, pop: window.__yakou.population() }));
  return { min, heapMB: +(m.JSHeapUsedSize / 2 ** 20).toFixed(2), nodes: m.Nodes, listeners: m.JSEventListeners, docs: m.Documents, ...y };
}

const rows = [await sample(0)];
let x = 0;
for (let s = 1; s <= minutes * 60; s++) {
  await page.clock.runFor(1000);
  if (s % 7 === 0) {
    // only tap the water: a target under the back link or a button would leave the page or open a panel
    const t = (await page.evaluate(() => window.__yakou.targets().filter((r) => document.elementFromPoint((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)?.tagName === 'CANVAS')))[0];
    if (t) await page.mouse.click((t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2);
    else { x = (x + 137) % vp.width; await page.mouse.click(x, vp.height * 0.4); }
  }
  if (s % 45 === 0) {
    await page.mouse.move(vp.width * 0.2, vp.height * 0.5); await page.mouse.down();
    for (let i = 1; i <= 10; i++) { await page.mouse.move(vp.width * (0.2 + i * 0.05), vp.height * 0.5); await page.clock.runFor(50); }
    await page.mouse.up();
  }
  if (s % (every * 60) === 0) rows.push(await sample(s / 60));
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
console.table(rows);
// growth: compare the second half's samples with the first sample after warm-up
const warm = rows.find((r) => r.min >= every) ?? rows[0], last = rows.at(-1);
console.log(JSON.stringify({ viewport: `${vp.width}x${vp.height}`, minutes, heapGrowthMB: +(last.heapMB - warm.heapMB).toFixed(2), nodeGrowth: last.nodes - warm.nodes, listenerGrowth: last.listeners - warm.listeners, errors }));
