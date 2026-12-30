// Phase 4 (v2 12): a save written by the build before the redesign (8398b92) opens in the current build
// with the dex and the sea intact. The old build is taken from git: see the usage line.
// Usage: git archive 8398b92 public/portfolio/yakou | tar -x -C <dir>   (from the repo root), then
//        node scripts/compat.mjs --old=<dir>/public/portfolio/yakou [--new=../public/portfolio/yakou] [--want=3]
import { preview } from 'vite';
import { chromium } from 'playwright';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const oldDir = arg('old', '');
const newDir = arg('new', '../public/portfolio/yakou');
const want = Number(arg('want', '3'));
if (!oldDir) throw new Error('--old=<dir> is required');

const serve = (outDir, port) => preview({ preview: { port, strictPort: true }, build: { outDir }, logLevel: 'error' });
const oldS = await serve(oldDir, 5201), newS = await serve(newDir, 5202);
const url = (port) => `http://localhost:${port}/portfolio/yakou/?debug=1`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

// 1. the old build: collect a few species by tapping what its detector reports, then let it save
const a = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
a.on('pageerror', (e) => errors.push(`old: ${e.message}`));
await a.goto(url(5201));
await a.evaluate(() => localStorage.clear());
await a.reload();
const t0 = Date.now();
while (Date.now() - t0 < 240_000) {
  if ((await a.evaluate(() => window.__yakou.collected())).length >= want) break;
  const t = (await a.evaluate(() => window.__yakou.targets()))[0];
  if (t) await a.mouse.click((t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2);
  await a.waitForTimeout(400);
}
const oldDex = await a.evaluate(() => window.__yakou.collected());
await a.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
});
await a.waitForTimeout(300);
const text = await a.evaluate(() => localStorage.getItem('yakou:state'));
const oldSave = JSON.parse(text ?? 'null');
await a.close();

// 2. the current build, opened with exactly that stored text
const b = await browser.newPage({ viewport: { width: 1440, height: 900 } });
b.on('pageerror', (e) => errors.push(`new: ${e.message}`));
await b.addInitScript((t) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('yakou:state', t); sessionStorage.setItem('seeded', '1'); } }, text);
await b.goto(url(5202));
await b.waitForTimeout(1500);
const newDex = await b.evaluate(() => window.__yakou.collected());
const pop = await b.evaluate(() => window.__yakou.population());
const label = await b.evaluate(() => document.querySelector('.dex .count')?.textContent ?? '');
// 3. and it keeps the same format when it saves again
await b.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
});
await b.waitForTimeout(300);
const again = JSON.parse((await b.evaluate(() => localStorage.getItem('yakou:state'))) ?? 'null');
await b.close();
await browser.close();
for (const s of [oldS, newS]) await new Promise((r) => s.httpServer.close(r));

const same = (x, y) => JSON.stringify([...x].sort()) === JSON.stringify([...y].sort());
const ok = oldDex.length >= 1 && same(oldDex, newDex) && pop > 0 && again?.v === oldSave?.v && same(again?.dex ?? [], oldDex);
console.log(JSON.stringify({
  ok, oldDex, newDex, label, oldVersion: oldSave?.v, newVersion: again?.v,
  oldBoard: oldSave?.board && `${oldSave.board.w}x${oldSave.board.h}`, newBoard: again?.board && `${again.board.w}x${again.board.h}`,
  populationAfterLoad: pop, errors,
}, null, 2));
process.exit(ok ? 0 : 1);
