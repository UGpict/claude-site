// Frame sequences instead of video (v2 13): how much the picture changes, frame to frame.
//   idle: 30 s untouched from t=60 s, a frame every 250 ms
//   tap:  one tap at the centre at t=60 s, 15 s watched; brightness within 60 px of the tap over time
// Usage: node scripts/motion.mjs --styles=deep,plankton,fluid [--dist=<frozen build>] [--label=before] [--seed=1] [--idle-only]
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const styles = arg('styles', '').split(',').filter(Boolean);
const label = arg('label', 'now');
const dist = arg('dist', '');
const port = Number(arg('port', '5188'));
const seed = arg('seed', '1');
const idleOnly = process.argv.includes('--idle-only'); // skip the tap curve when only comparing flicker
mkdirSync('shots/motion', { recursive: true });

const server = dist
  ? await preview({ preview: { port, strictPort: true }, build: { outDir: dist }, logLevel: 'error' })
  : await createServer({ server: { port, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
if (!dist) await server.listen();
const base = `http://localhost:${port}${server.config.base}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

async function lum(png) {
  const { data, info } = await sharp(png).resize({ width: 360 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const L = new Float32Array(info.width * info.height);
  for (let i = 0, j = 0; i < L.length; i++, j += 3) L[i] = (0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]) / 255;
  return { L, w: info.width, h: info.height };
}

async function open(style) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.clock.install({ time: 0 });
  // without a pause the fake clock also runs on real time, so every slow screenshot let seconds slip by (found 2026-12-29)
  await page.clock.pauseAt(1000);
  await page.goto(`${base}?seed=${seed}&capture=1${style ? `&style=${style}` : ''}`);
  await page.clock.runFor(60_000);
  return page;
}

const out = {};
for (const style of styles.length ? styles : ['']) {
  const name = style || label;
  // idle
  let page = await open(style);
  let prev = await lum(await page.screenshot());
  const means = [], p99s = [], flashes = [];
  for (let i = 0; i < 120; i++) {
    await page.clock.runFor(250);
    const cur = await lum(await page.screenshot());
    const d = new Float32Array(cur.L.length);
    let s = 0, f = 0;
    for (let k = 0; k < d.length; k++) { d[k] = Math.abs(cur.L[k] - prev.L[k]); s += d[k]; if (d[k] > 0.08) f++; }
    d.sort();
    means.push(s / d.length); p99s.push(d[Math.floor(d.length * 0.99)]); flashes.push(f / d.length);
    prev = cur;
  }
  await page.close();
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  if (idleOnly) {
    out[name] = { idleMeanChange: avg(means), idleP99Change: avg(p99s), idleFlashShare: avg(flashes) };
    console.log(`${name.padEnd(9)} idle Δmean ${avg(means).toFixed(4)}  Δp99 ${avg(p99s).toFixed(4)}  >0.08 ${(avg(flashes) * 100).toFixed(2)}%`);
    continue;
  }
  // tap: brightness near the tap, relative to just before
  page = await open(style);
  const cx = 720, cy = 450, r = 60;
  const near = async () => {
    const { L, w } = await lum(await page.screenshot());
    const sx = cx / 4, sy = cy / 4, sr = r / 4; // 1440 → 360
    let s = 0, n = 0;
    for (let y = Math.floor(sy - sr); y <= sy + sr; y++) for (let x = Math.floor(sx - sr); x <= sx + sr; x++) {
      if ((x - sx) ** 2 + (y - sy) ** 2 > sr * sr) continue;
      s += L[y * w + x]; n++;
    }
    return s / n;
  };
  const before = await near();
  await page.mouse.click(cx, cy);
  const curve = [];
  for (const t of [0.1, 0.4, 0.8, 1.2, 2, 3, 5, 8, 15]) {
    const now = curve.length ? curve[curve.length - 1].t : 0;
    await page.clock.runFor((t - now) * 1000);
    curve.push({ t, rise: +(await near() - before).toFixed(4) });
  }
  writeFileSync(`shots/motion/${name}-tap-3s.png`, await page.screenshot({ clip: { x: cx - 240, y: cy - 150, width: 480, height: 300 } }));
  await page.close();
  out[name] = { idleMeanChange: avg(means), idleP99Change: avg(p99s), idleFlashShare: avg(flashes), tap: curve };
  console.log(`${name.padEnd(9)} idle Δmean ${avg(means).toFixed(4)}  Δp99 ${avg(p99s).toFixed(4)}  >0.08 ${(avg(flashes) * 100).toFixed(2)}%  tap ${curve.map((c) => `${c.t}s:${c.rise}`).join(' ')}`);
}
writeFileSync(`shots/motion/${label}.json`, JSON.stringify(out, null, 2));
await browser.close();
if (dist) await new Promise((r) => server.httpServer.close(r)); else await server.close();
