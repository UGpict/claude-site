// OGP image (spec 8.4): 1200×630, ?seed=1&capture=1 at 60 s so long-lived gold lights are present.
// Usage: npm run og [-- --at=60 --seed=1]   → public/og.png
import { createServer } from 'vite';
import { chromium } from 'playwright';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const server = await createServer({ server: { port: 5194, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`http://localhost:5194${server.config.base}?seed=${arg('seed', '1')}&capture=1`);
await page.waitForTimeout(Number(arg('at', '60')) * 1000);
await page.screenshot({ path: 'public/og.png' });
console.log('public/og.png');
await browser.close();
await server.close();
