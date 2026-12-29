// Phase 2 touch checks (v2 8, 13) on a fast-forwarded clock, desktop 1440×900, from t = 60 s:
//   tap    one tap on a dark spot: brightness rise near the tap (r 60 px) and outside it (no screen-wide flash) over 15 s
//   burst  10 taps on one spot, 150 ms apart: peak rise near the spot, against a single tap's peak (no pile-up)
//   drag   a slow 640 px drag over 2 s: is the fingertip dimmer than just behind it, how long the trail stays,
//          on an empty tideless sea (?calm=1); planted() and population must stay 0 (a drag must not create life)
// Usage: node scripts/touch.mjs [--style=plankton2] [--seed=1] [--label=now] → shots/touch/<label>.json and frames
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const style = arg('style', 'plankton2');
const seed = arg('seed', '1');
const label = arg('label', 'now');
const port = Number(arg('port', '5195'));
const only = arg('only', 'tap,burst,drag').split(','); // run a subset while tuning
const out = `shots/touch/${label}`;
mkdirSync(out, { recursive: true });

const server = await createServer({ server: { port, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:${port}${server.config.base}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const W = 1440, H = 900, S = 4; // analysed at 360 × 225

async function lum(page) {
  const { data, info } = await sharp(await page.screenshot()).resize({ width: W / S }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const L = new Float32Array(info.width * info.height);
  for (let i = 0, j = 0; i < L.length; i++, j += 3) L[i] = (0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]) / 255;
  return { L, w: info.width, h: info.height };
}
/** mean inside a circle (inside = true) or outside it, css px */
function region({ L, w, h }, cx, cy, r, inside = true) {
  let s = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x * S - cx, y * S - cy);
    if ((d <= r) !== inside) continue;
    s += L[y * w + x]; n++;
  }
  return s / n;
}
function box({ L, w }, x0, y0, x1, y1) {
  let s = 0, n = 0;
  for (let y = Math.floor(y0 / S); y < y1 / S; y++) for (let x = Math.floor(x0 / S); x < x1 / S; x++) { s += L[y * w + x]; n++; }
  return s / n;
}
async function open(extra = '') {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.clock.install({ time: 0 });
  // without a pause the fake clock also runs on real time, so every slow screenshot let seconds slip by (found 2026-12-29)
  await page.clock.pauseAt(1000);
  await page.goto(`${base}?seed=${seed}&capture=1&debug=1&style=${style}${extra}`);
  await page.clock.runFor(60_000);
  return page;
}
/** the darkest spot on a coarse grid, away from the edges, with no creature to collect under it */
async function darkSpot(page) {
  const img = await lum(page);
  const targets = await page.evaluate(() => window.__yakou.targets());
  let best = null;
  for (let y = 220; y <= H - 220; y += 40) for (let x = 260; x <= W - 260; x += 40) {
    if (targets.some((t) => x > t.x0 - 80 && x < t.x1 + 80 && y > t.y0 - 80 && y < t.y1 + 80)) continue;
    const v = region(img, x, y, 90);
    if (!best || v < best.v) best = { x, y, v };
  }
  return best;
}
const run = async (page, s) => page.clock.runFor(s * 1000);
const result = { style, seed };

// tap
if (only.includes('tap')) {
  const page = await open();
  const { x, y } = await darkSpot(page);
  const b = await lum(page);
  const near0 = region(b, x, y, 60), far0 = region(b, x, y, 200, false);
  writeFileSync(`${out}/tap-pre.png`, await page.screenshot({ clip: { x: x - 240, y: y - 150, width: 480, height: 300 } }));
  await page.mouse.click(x, y);
  const curve = [];
  let at = 0;
  for (const t of [0.05, 0.1, 0.2, 0.4, 0.8, 1.2, 2, 3, 5, 8, 15]) {
    await run(page, t - at); at = t;
    const img = await lum(page);
    curve.push({ t, near: +(region(img, x, y, 60) - near0).toFixed(4), far: +(region(img, x, y, 200, false) - far0).toFixed(4) });
    if ([0.1, 0.4, 1.2, 3, 8].includes(t)) writeFileSync(`${out}/tap-${t}s.png`, await page.screenshot({ clip: { x: x - 240, y: y - 150, width: 480, height: 300 } }));
  }
  result.tap = { at: [x, y], curve };
  await page.close();
}
// burst against a single tap (each on a fresh page at the same moment and spot)
if (only.includes('burst')) {
  const peak = async (n) => {
    const page = await open();
    const { x, y } = await darkSpot(page);
    const near0 = region(await lum(page), x, y, 60);
    for (let i = 0; i < n; i++) { await page.mouse.click(x, y); if (i < n - 1) await run(page, 0.15); }
    let top = 0;
    for (let i = 0; i < 12; i++) { await run(page, 0.5); top = Math.max(top, region(await lum(page), x, y, 60) - near0); }
    if (n > 1) writeFileSync(`${out}/burst-end.png`, await page.screenshot({ clip: { x: x - 240, y: y - 150, width: 480, height: 300 } }));
    await page.close();
    return +top.toFixed(4);
  };
  const one = await peak(1), ten = await peak(10);
  result.burst = { single: one, ten, ratio: +(ten / Math.max(one, 1e-4)).toFixed(2) };
}
// drag on a calm (empty, tideless) sea so only the wake is measured; planted() must stay 0
if (only.includes('drag')) {
  const page = await open('&calm=1');
  const y = 450, x0 = 400, x1 = 1040;
  const base0 = await lum(page);
  await page.mouse.move(x0, y);
  await page.mouse.down();
  const steps = 40;
  const tipVsBehind = [];
  for (let i = 1; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    await page.mouse.move(x, y);
    await run(page, 2 / steps);
    if (i % 10 === 0) {
      const img = await lum(page);
      const tip = box(img, x - 12, y - 12, x + 12, y + 12) - box(base0, x - 12, y - 12, x + 12, y + 12);
      const behind = box(img, x - 64, y - 12, x - 40, y + 12) - box(base0, x - 64, y - 12, x - 40, y + 12);
      tipVsBehind.push({ x, tip: +tip.toFixed(4), behind: +behind.toFixed(4) });
      if (i === 20) writeFileSync(`${out}/drag-mid.png`, await page.screenshot({ clip: { x: x - 360, y: y - 120, width: 480, height: 240 } }));
    }
  }
  await page.mouse.up();
  const trail = [];
  let at = 0;
  for (const t of [0, 0.5, 1, 2, 3, 4, 5, 6]) {
    await run(page, t - at); at = t;
    const img = await lum(page);
    // along the path, and just past its end (where only inertia can carry light)
    trail.push({ t, light: +(box(img, x0, y - 20, x1, y + 20) - box(base0, x0, y - 20, x1, y + 20)).toFixed(4),
      beyond: +(box(img, x1 + 10, y - 20, x1 + 110, y + 20) - box(base0, x1 + 10, y - 20, x1 + 110, y + 20)).toFixed(4) });
    if (t === 1) writeFileSync(`${out}/drag-after-1s.png`, await page.screenshot({ clip: { x: 360, y: y - 120, width: 840, height: 240 } }));
  }
  const planted = await page.evaluate(() => window.__yakou.planted?.() ?? null);
  const population = await page.evaluate(() => window.__yakou.population());
  result.drag = { calm: true, tipVsBehind, trail, planted, population };
  await page.close();
}

writeFileSync(`shots/touch/${label}.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
await server.close();
