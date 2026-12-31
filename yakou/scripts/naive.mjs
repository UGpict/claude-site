// A stand-in for a first-time visitor (8.3) that, unlike verify's tapper, never asks the detector where the
// creatures are. It looks at the screen only: every 1.2 s it takes a screenshot, finds the small spots that stand
// out from their surroundings (what the 12/30 emphasis is meant to make readable), and taps the strongest one it
// has not tapped lately. `--mode=random` taps anywhere on the sea instead, as a baseline.
// The debug hook is read only to know when something was collected.
// Usage: node scripts/naive.mjs [--dist=../public/portfolio/yakou] [--mode=look|random] [--seconds=120]
import { preview } from 'vite';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const dist = arg('dist', '../public/portfolio/yakou');
const mode = arg('mode', 'look');
const want = Number(arg("want", "1"));
const limit = Number(arg('seconds', '120')) * 1000;
const server = await preview({ preview: { port: 5203, strictPort: true }, build: { outDir: dist }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

const R = 3; // screenshot scale-down; one sample covers 3 css px
async function spots(page, w, h) {
  const png = await page.screenshot({ type: 'png' });
  const { data, info } = await sharp(png).resize(Math.round(w / R), Math.round(h / R)).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, at = (x, y) => data[y * W + x];
  const out = [];
  for (let y = 6; y < H - 6; y++) for (let x = 6; x < W - 6; x++) {
    const v = at(x, y);
    if (v < 60) continue;
    let max = true, ring = 0, n = 0;
    for (let dy = -6; dy <= 6 && max; dy++) for (let dx = -6; dx <= 6; dx++) {
      const u = at(x + dx, y + dy);
      if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2) { if (u > v) { max = false; break; } }
      else if (Math.abs(dx) === 6 || Math.abs(dy) === 6) { ring += u; n++; }
    }
    if (max) out.push({ x: x * R + R / 2, y: y * R + R / 2, score: v - ring / n });
  }
  return out.sort((a, b) => b.score - a.score);
}

async function trial(name, viewport, seed) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  await page.goto(`http://localhost:5203/portfolio/yakou/?seed=${seed}&debug=1`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__yakou && window.__yakou.firstFrameAt() > 0);
  await page.evaluate(() => { const d = document.querySelector('.debug'); if (d) d.style.visibility = 'hidden'; });
  await page.waitForTimeout(3000); // reads the line on arrival first
  const t0 = Date.now();
  const recent = [];
  let taps = 0, at = null; const log = [];
  while (Date.now() - t0 < limit) {
    const got = await page.evaluate(() => window.__yakou.collected().length);
    if (got > log.length) log.push(Math.round((Date.now() - t0) / 1000));
    if (got >= want) { at = Date.now() - t0; break; }
    const now = Date.now();
    while (recent.length && now - recent[0].t > 10_000) recent.shift();
    const cands = mode === 'random'
      ? [{ x: Math.random() * viewport.width, y: Math.random() * viewport.height }]
      : await spots(page, viewport.width, viewport.height);
    for (const c of cands) {
      if (recent.some((r) => Math.hypot(r.x - c.x, r.y - c.y) < 40)) continue;
      const sea = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', [c.x, c.y]);
      if (!sea) continue;
      await page.mouse.click(c.x, c.y);
      recent.push({ ...c, t: now });
      taps++;
      break;
    }
    await page.waitForTimeout(1200);
  }
  await page.close();
  return { name, seed, mode, seconds: at === null ? null : Math.round(at / 1000), taps, log };
}

const rows = [];
for (const [name, vp] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  for (const seed of arg('seeds', '1,42,123').split(',').map(Number)) {
    const r = await trial(name, vp, seed);
    rows.push(r);
    console.log(`${r.name} seed ${r.seed} ${r.mode} found at [${r.log.join(', ')}]: ${r.seconds === null ? `none in ${limit / 1000} s` : `${r.seconds} s`} (${r.taps} taps)`);
  }
}
await browser.close();
await server.close();
console.log(JSON.stringify(rows));
