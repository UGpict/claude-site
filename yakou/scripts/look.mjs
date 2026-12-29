// Look analysis for the redesign (v2 spec 13): screenshots on a fast-forwarded clock, plus brightness,
// quiet-area, glow-group and motion metrics. Numbers support judgement; they are not a safety claim.
//
// Usage: node scripts/look.mjs --label=before [--styles=plankton,deep] [--seeds=1,42,123]
//          [--times=0,10,60,180,600] [--sizes=desktop,phone]
// Writes shots/look/<label>/*.png and shots/look/<label>/metrics.json. Needs sharp (from the parent repo).
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const label = arg('label', 'now');
const styles = arg('styles', '').split(',').filter(Boolean);
const seeds = arg('seeds', '1,42,123').split(',').map(Number);
const times = arg('times', '0,10,60,180,600').split(',').map(Number);
const sizes = arg('sizes', 'desktop,phone').split(',');
const out = `shots/look/${label}`;
mkdirSync(out, { recursive: true });
const SIZES = { desktop: { width: 1440, height: 900, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };

/** Luminance (0..1, Rec. 709 on sRGB values) for an RGB buffer, downsampled to keep it quick. */
async function lum(png, w) {
  const { data, info } = await sharp(png).resize({ width: w }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const L = new Float32Array(info.width * info.height);
  for (let i = 0, j = 0; i < L.length; i++, j += 3) L[i] = (0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]) / 255;
  return { L, w: info.width, h: info.height };
}

function stats({ L, w, h }) {
  const sorted = Float32Array.from(L).sort();
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  let sum = 0, bright = 0, quiet = 0;
  for (const v of L) { sum += v; if (v > 0.5) bright++; if (v < 0.15) quiet++; }
  // glow groups: connected regions above 0.22 with at least 6 pixels (at this downsampled size)
  const seen = new Uint8Array(L.length);
  let groups = 0;
  for (let i = 0; i < L.length; i++) {
    if (seen[i] || L[i] <= 0.22) continue;
    let n = 0;
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const k = stack.pop(); n++;
      const x = k % w, y = (k / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const m = ny * w + nx;
        if (!seen[m] && L[m] > 0.22) { seen[m] = 1; stack.push(m); }
      }
    }
    if (n >= 6) groups++;
  }
  return { mean: sum / L.length, p95: q(0.95), p99: q(0.99), brightArea: bright / L.length, quietArea: quiet / L.length, groups };
}

/** change over 0.5 s: mean per-pixel change, its 99th percentile (local flicker), and the change of the screen mean */
function motion(a, b) {
  let d = 0, ma = 0, mb = 0;
  const ad = new Float32Array(a.L.length);
  for (let i = 0; i < a.L.length; i++) { ad[i] = Math.abs(a.L[i] - b.L[i]); d += ad[i]; ma += a.L[i]; mb += b.L[i]; }
  ad.sort();
  return { localChange: d / a.L.length, localP99: ad[Math.floor(ad.length * 0.99)], meanChange: Math.abs(ma - mb) / a.L.length };
}

// --dist=<dir> serves a frozen build (for "before" captures while the source keeps changing)
const dist = arg('dist', '');
const port = Number(arg('port', '5191'));
const server = dist
  ? await preview({ preview: { port, strictPort: true }, build: { outDir: dist }, logLevel: 'error' })
  : await createServer({ server: { port, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
if (!dist) await server.listen();
const base = `http://localhost:${port}${server.config.base}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const rows = [];
const jobs = [];
for (const style of styles.length ? styles : ['']) for (const size of sizes) for (const seed of seeds) jobs.push({ style, size, seed });

async function run({ style, size, seed }) {
  const s = SIZES[size];
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale });
  const page = await ctx.newPage();
  await page.clock.install({ time: 0 });
  // without a pause the fake clock also runs on real time, so every slow screenshot let seconds slip by (found 2026-12-29)
  await page.clock.pauseAt(1000);
  await page.goto(`${base}?seed=${seed}&capture=1${style ? `&style=${style}` : ''}`);
  let now = 0;
  const name = `${style || label}-${size}-s${seed}`;
  for (const t of times) {
    // the first frame needs a moment of real rendering; t=0 is "just after start"
    const target = Math.max(t * 1000, 300);
    if (target > now) { await page.clock.runFor(target - now); now = target; }
    // a canvas resize (the old build's quality step) clears it until the next frame: step a frame and retake
    const shot = async () => {
      for (let i = 0; i < 5; i++) {
        const png = await page.screenshot({ timeout: 180_000 });
        const { L } = await lum(png, 64);
        if (L.reduce((x, y) => x + y, 0) / L.length > 0.01) return png;
        await page.clock.runFor(50); now += 50;
      }
      return page.screenshot({ timeout: 180_000 });
    };
    const a = await shot();
    await page.clock.runFor(500); now += 500;
    const b = await shot();
    writeFileSync(`${out}/${name}-${t}s.png`, a);
    const la = await lum(a, 360), lb = await lum(b, 360);
    rows.push({ style: style || label, size, seed, t, ...stats(la), ...motion(la, lb) });
  }
  await ctx.close();
}

// a few pages at a time: each fast-forward renders every frame on the GPU
const queue = [...jobs];
await Promise.all(Array.from({ length: Number(arg('jobs', '2')) }, async () => { while (queue.length) await run(queue.shift()); }));
await browser.close();
if (dist) await new Promise((r) => server.httpServer.close(r)); else await server.close();

rows.sort((x, y) => `${x.style}${x.size}${x.seed}`.localeCompare(`${y.style}${y.size}${y.seed}`) || x.t - y.t);
writeFileSync(`${out}/metrics.json`, JSON.stringify(rows, null, 2));
const f = (v, d = 3) => v.toFixed(d);
console.log('style       size     seed  t     mean   p95    p99    bright quiet  groups localΔ  Δp99    meanΔ');
for (const r of rows) {
  console.log(`${r.style.padEnd(11)} ${r.size.padEnd(8)} ${String(r.seed).padEnd(5)} ${String(r.t).padEnd(5)} ${f(r.mean)}  ${f(r.p95)}  ${f(r.p99)}  ${f(r.brightArea)}  ${f(r.quietArea)}  ${String(r.groups).padEnd(6)} ${f(r.localChange, 4)}  ${f(r.localP99, 4)}  ${f(r.meanChange, 4)}`);
}
