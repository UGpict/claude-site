// One command that judges the piece against spec 8 and 7.3, for the improvement loop.
// Usage: npm run verify [-- --full]   (--full also collects all 12 and runs the long measurement)
// Writes verify/report.json and prints a table. Exit code 1 if any automated check fails.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer, preview, build as viteBuild } from 'vite';
import { chromium } from 'playwright';

const full = process.argv.includes('--full');
const outDir = resolve('verify');
mkdirSync(join(outDir, 'shots'), { recursive: true });
const results = [];
const add = (id, spec, pass, value, target, note = '') => {
  results.push({ id, spec, status: pass === null ? 'manual' : pass ? 'pass' : 'fail', value, target, note });
};
// one command string through the shell (npx is a .cmd on Windows); arguments here are fixed, not user input
const run = (cmd, args, env = {}) => spawnSync([cmd, ...args].join(' '), { encoding: 'utf8', shell: true, env: { ...process.env, ...env } });

// ---- static checks ----
const tsc = run('npx', ['tsc', '--noEmit']);
add('typecheck', '7.1', tsc.status === 0, tsc.status === 0 ? 'ok' : tsc.stdout.split('\n').slice(0, 3).join(' '), 'no errors');

const vt = run('npx', ['vitest', 'run', 'tests', '--reporter=json', `--outputFile=${join(outDir, 'vitest.json')}`]);
let tests = { numPassedTests: 0, numFailedTests: -1 };
try { tests = JSON.parse(readFileSync(join(outDir, 'vitest.json'), 'utf8')); } catch {}
add('unit-tests', '9', vt.status === 0 && tests.numFailedTests === 0, `${tests.numPassedTests} passed, ${tests.numFailedTests} failed`, 'all pass');

const build = join(tmpdir(), `yakou-verify-${process.pid}`);
const vb = run('npx', ['vite', 'build', '--outDir', build, '--emptyOutDir', '--logLevel', 'error']);
let jsGz = Infinity;
if (vb.status === 0) {
  jsGz = 0;
  const walk = (d) => readdirSync(d).forEach((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) jsGz += gzipSync(readFileSync(p)).length;
  });
  walk(build);
}
add('js-size', '7.3', jsGz <= 80 * 1024, `${(jsGz / 1024).toFixed(1)} KB gz`, '≤ 80 KB gz');

const mOut = join(outDir, 'measure.json');
const runs = full ? 40 : 6, minutes = full ? 30 : 10;
run('npx', ['vitest', 'run', 'measure/measure.test.ts'], { RUNS: String(runs), MINUTES: String(minutes), MEASURE_OUT: mOut });
let m = {};
try { m = JSON.parse(readFileSync(mOut, 'utf8')); } catch {}
for (const [grid, r] of Object.entries(m)) {
  add(`alive-${grid}`, '3.4', r.alive >= 0.04 && r.alive <= 0.07, `${(r.alive * 100).toFixed(1)}%`, '4–7%', `${runs}×${minutes}min`);
  add(`never-stops-${grid}`, '8.2', r.minAlive > 50, `min ${r.minAlive} cells`, '> 50 cells over the run');
}

// ---- browser checks: real GPU through the installed Chrome ----
const server = await createServer({ server: { port: 5196, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:5196${server.config.base}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors = [];

async function open(viewport, scale, query) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: scale });
  page.on('pageerror', (e) => errors.push(e.message));
  const t0 = Date.now();
  await page.goto(`${base}?${query}`);
  await page.waitForFunction(() => window.__yakou && window.__yakou.firstFrameAt() > 0);
  const first = await page.evaluate(() => window.__yakou.firstFrameAt());
  return { page, first, wall: Date.now() - t0 };
}

for (const [name, vp, scale, target] of [['desktop', { width: 1440, height: 900 }, 1, 60], ['phone', { width: 390, height: 844 }, 2, 30]]) {
  const { page, first } = await open(vp, scale, 'seed=1&debug=1');
  add(`first-light-${name}`, '7.3', first <= 1500, `${first.toFixed(0)} ms`, '≤ 1500 ms', 'navigation start → first frame');
  await page.waitForTimeout(3500);
  const fps = await page.evaluate(() => window.__yakou.fps());
  const lvl = await page.evaluate(() => window.__yakou.quality());
  add(`quality-kept-${name}`, '7.3', lvl === 0, `level ${lvl}`, 'no needless step-down');
  add(`fps-${name}`, '7.3', fps >= target * 0.95, `${fps.toFixed(0)} fps`, `≥ ${target} fps`, 'this PC only; Intel UHD and real phones need a person');
  await page.waitForTimeout(6500);
  await page.evaluate(() => { const d = document.querySelector('.debug'); if (d) d.style.visibility = 'hidden'; });
  await page.screenshot({ path: join(outDir, 'shots', `${name}-10s.png`) });
  if (name === 'desktop') {
    const latency = await page.evaluate(() => new Promise((res) => {
      const c = document.querySelector('canvas');
      const t = performance.now();
      c.dispatchEvent(new PointerEvent('pointerdown', { clientX: 700, clientY: 400, pointerId: 9, bubbles: true }));
      requestAnimationFrame(() => requestAnimationFrame(() => res(performance.now() - t)));
    }));
    await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerup', { clientX: 700, clientY: 400, pointerId: 9, bubbles: true })));
    add('tap-ripple', '8.2', latency <= 100, `${latency.toFixed(0)} ms`, '≤ 100 ms');
  }
  await page.close();
}

// collecting: one species within a minute by tapping what the detector reports (a stand-in for a first-time visitor)
{
  const { page } = await open({ width: 1440, height: 900 }, 1, 'debug=1');
  await page.evaluate(() => localStorage.clear());
  const limit = full ? 600_000 : 60_000;
  const t0 = Date.now();
  let firstAt = null;
  while (Date.now() - t0 < limit) {
    const have = await page.evaluate(() => window.__yakou.collected().length);
    if (have >= 1 && firstAt === null) firstAt = Date.now() - t0;
    if (have >= (full ? 12 : 1)) break;
    const t = (await page.evaluate(() => window.__yakou.targets()))[0];
    if (t) await page.mouse.click((t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2);
    await page.waitForTimeout(400);
  }
  const have = await page.evaluate(() => window.__yakou.collected());
  add('first-collect', '8.3', firstAt !== null && firstAt <= 60_000, firstAt === null ? 'none' : `${(firstAt / 1000).toFixed(0)} s`, '≤ 60 s', 'automated tapper, not a person');
  if (full) add('collect-all', '8.3', have.length === 12, `${have.length}/12 in ${((Date.now() - t0) / 1000).toFixed(0)} s`, '12/12');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.reload();
  await page.waitForFunction(() => window.__yakou && window.__yakou.firstFrameAt() > 0);
  const after = await page.evaluate(() => window.__yakou.collected().length);
  add('reload-keeps-dex', '8.3', after === have.length && have.length > 0, `${have.length} → ${after}`, 'same count');
  await page.close();
}
// one at a time (owner 12/31): the panel names the one being looked for, the tide brings it soon, and a find moves to the next
{
  const { page } = await open({ width: 1440, height: 900 }, 1, 'seed=3&dex=4&debug=1');
  const panel = () => page.evaluate(() => document.querySelector('.seek')?.textContent ?? '');
  const before = await panel();
  const t0 = Date.now();
  let t = null;
  while (!t && Date.now() - t0 < 15_000) {
    t = (await page.evaluate(() => window.__yakou.targets())).find((x) => x.id === 5) ?? null;
    if (!t) await page.waitForTimeout(250);
  }
  const arrived = t ? (Date.now() - t0) / 1000 : null;
  if (t) await page.mouse.click((t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2);
  await page.waitForTimeout(2500);
  const next = await page.evaluate(() => window.__yakou.seeking());
  const after = await panel();
  const ok = before.includes('5 / 12') && arrived !== null && arrived <= 12 && next === 6 && after.includes('6 / 12');
  add('one-at-a-time', '4 (12/31)', ok, `panel ${before.includes('5 / 12') ? '5/12' : '?'}, on the sea in ${arrived === null ? 'never' : `${arrived.toFixed(0)} s`}, then ${next} ${after.includes('6 / 12') ? '6/12' : '?'}`, 'named, on the sea ≤ 12 s, then the next');
  await page.close();
}
// finale: reachable from ?finale=1, shows the line and the choices, our sea alive; Esc skips straight to the choice
{
  const { page } = await open({ width: 1440, height: 900 }, 1, 'finale=1&debug=1');
  await page.waitForTimeout(13_000);
  const f = await page.evaluate(() => window.__yakou.finale());
  add('finale-runs', '5', !!f && f.line === 'この海も、ひとつの光だった。' && f.choices && f.oursAlive, f ? `line ${f.line ? 'yes' : 'no'}, choices ${f.choices}, ours ${f.oursAlive}` : 'not running', 'line + choices in ~12 s, ours alive');
  const ffps = await page.evaluate(() => window.__yakou.fps());
  add('finale-fps', '7.3', ffps >= 57, `${ffps.toFixed(0)} fps`, '≥ 60 fps', 'this PC only');
  await page.screenshot({ path: join(outDir, 'shots', 'finale-13s.png') });
  await page.click('.finale-panel button[data-c="new"]');
  await page.waitForTimeout(300);
  const gone = await page.evaluate(() => window.__yakou.finale() === null && document.querySelector('.finale-sky') === null);
  await page.goto(`${base}?finale=1&debug=1`);
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const skipped = await page.evaluate(() => window.__yakou.finale()?.choices === true);
  add('finale-skip-close', '5', gone && skipped, `close ${gone}, esc→choice ${skipped}`, 'both');
  // shown means rendered, not only the hidden attribute: a display rule once showed 沖へ before 12 (2026-12-29)
  await page.goto(`${base}?dex=12&debug=1`);
  await page.waitForTimeout(800);
  const btn = await page.evaluate(() => !document.querySelector('.offshore').hidden && getComputedStyle(document.querySelector('.offshore')).display !== 'none');
  const btn11 = await (async () => { await page.goto(`${base}?dex=11&debug=1`); await page.waitForTimeout(800); return page.evaluate(() => !document.querySelector('.offshore').hidden && getComputedStyle(document.querySelector('.offshore')).display !== 'none'); })();
  add('finale-button', '5', btn && !btn11, `12 → ${btn ? 'shown' : 'hidden'}, 11 → ${btn11 ? 'shown' : 'hidden'}`, 'only at 12');
  await page.close();
}
// first experience (v2 9): the first line after a few seconds, gone at the first touch; the shape line once, never again
{
  const { page } = await open({ width: 1440, height: 900 }, 1, 'seed=1&debug=1');
  const hintState = () => page.evaluate(() => { const h = document.getElementById('hint'); return { text: h.textContent, shown: h.classList.contains('show') }; });
  /** a spot far from every creature, so the tap plants instead of collecting */
  const emptySpot = async () => {
    const ts = await page.evaluate(() => window.__yakou.targets());
    for (let y = 200; y <= 700; y += 50) for (let x = 200; x <= 1240; x += 50)
      if (ts.every((t) => x < t.x0 - 120 || x > t.x1 + 120 || y < t.y0 - 120 || y > t.y1 + 120)) return [x, y];
    return [720, 450];
  };
  // owner 12/30: the title and one line on arrival, gone after introSeconds; the first hint follows
  await page.waitForTimeout(1500);
  const intro = await page.evaluate(() => { const e = document.getElementById('intro'); return { shown: !!e?.classList.contains('show'), text: e?.textContent ?? '' }; });
  await page.waitForTimeout(6300);
  const introGone = await page.evaluate(() => !document.getElementById('intro')?.classList.contains('show'));
  const first = await hintState();
  const [x, y] = await emptySpot();
  await page.mouse.click(x, y);
  await page.waitForTimeout(600);
  const afterTap = await hintState();
  let shape = null;
  for (let i = 0; i < 30 && !shape; i++) {
    await page.waitForTimeout(500);
    const h = await hintState();
    if (h.shown && h.text.startsWith('ふれた場所には')) shape = h;
  }
  const planted = await page.evaluate(() => window.__yakou.planted());
  await page.reload();
  await page.waitForFunction(() => window.__yakou && window.__yakou.firstFrameAt() > 0);
  await page.waitForTimeout(800);
  const [x2, y2] = await emptySpot();
  await page.mouse.click(x2, y2);
  let again = false;
  for (let i = 0; i < 16 && !again; i++) {
    await page.waitForTimeout(500);
    const h = await hintState();
    if (h.shown && h.text.startsWith('ふれた場所には')) again = true;
  }
  const ok = first.shown && first.text === '上と同じ形の光に、ふれてください。' && !afterTap.shown && planted >= 1 && !!shape && !again;
  add('intro', '9 (12/30)', intro.shown && intro.text.includes('12の光の生き物') && introGone, `at 1.5 s ${intro.shown ? 'shown' : 'hidden'}, at 7.8 s ${introGone ? 'gone' : 'still up'}`, 'says what this is, then leaves');
  add('first-hints', '9 (v2)', ok, `first ${first.shown ? 'shown' : 'hidden'}, after tap ${afterTap.shown ? 'shown' : 'gone'}, shape ${shape ? 'once' : 'never'}, after reload ${again ? 'again' : 'not again'}`, 'first line, gone at tap, shape line once');
  await page.close();
}
// a tap plants at once, and a drag never plants (v2 8.1, 8.2)
{
  const { page } = await open({ width: 1440, height: 900 }, 1, 'seed=1&debug=1&calm=1');
  const p0 = await page.evaluate(() => window.__yakou.population());
  await page.mouse.click(720, 450);
  const p1 = await page.evaluate(() => window.__yakou.population());
  await page.mouse.move(300, 300); await page.mouse.down();
  for (let i = 1; i <= 20; i++) { await page.mouse.move(300 + i * 40, 300); await page.waitForTimeout(16); }
  await page.mouse.up();
  const planted = await page.evaluate(() => window.__yakou.planted());
  add('tap-plants-drag-not', '8 (v2)', p0 === 0 && p1 > 0 && planted === 1, `tap ${p0} → ${p1} cells at once, plants after drag ${planted}`, 'tap plants now, drag never');
  await page.close();
}
// settings and sound: silent until pressed, reduce motion slows to 2 gens/s, restart clears the dex
{
  const { page } = await open({ width: 1440, height: 900 }, 1, 'dex=3&debug=1');
  const before = await page.evaluate(() => window.__yakou.audio());
  await page.click('.controls .sound');
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.__yakou.audio());
  add('sound-silent-start', '6.5', !before.created && after.created && after.on, `before ${before.created ? 'created' : 'none'}, after ${after.on ? 'on' : 'off'}`, 'no audio until pressed');
  // v2 11: the sound stops while the tab is hidden, and comes back
  const setVis = (state) => page.evaluate((v) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await setVis('hidden');
  await page.waitForTimeout(300);
  const hiddenAudio = await page.evaluate(() => window.__yakou.audio());
  await setVis('visible');
  await page.waitForTimeout(300);
  const backAudio = await page.evaluate(() => window.__yakou.audio());
  add('sound-hidden-tab', '11 (v2)', after.running && !hiddenAudio.running && backAudio.running, `on ${after.running ? 'running' : 'not running'}, hidden ${hiddenAudio.running ? 'running' : 'stopped'}, back ${backAudio.running ? 'running' : 'stopped'}`, 'stops while hidden');
  const g0 = await page.evaluate(() => window.__yakou.gensPerSecond());
  await page.click('.controls .gear');
  await page.click('.controls label');
  const g1 = await page.evaluate(() => window.__yakou.gensPerSecond());
  // v2 6 slowed the sea from 5 to 1 gen/s; reduced motion halves it again (old criterion: 5 → 2)
  add('reduce-motion', '7.5', g0 === 1 && g1 === 0.5, `${g0} → ${g1} gens/s`, '1 → 0.5');
  await page.click('.controls .restart');
  const armed = (await page.evaluate(() => window.__yakou.collected().length)) === 3;
  await page.click('.controls .restart');
  const cleared = await page.evaluate(() => window.__yakou.collected().length);
  add('restart', '6.4', armed && cleared === 0, `asks first ${armed}, dex after ${cleared}`, 'asks once, then clears');
  // keyboard: every control reachable with Tab
  const names = [];
  await page.focus('body');
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    names.push(await page.evaluate(() => document.activeElement?.className || document.activeElement?.tagName));
  }
  const ok = ['back', 'sound', 'gear'].every((n) => names.some((x) => String(x).includes(n)));
  add('keyboard', '7.5', ok, ok ? 'back, sound, settings reachable' : names.join(','), 'Tab reaches every control');
  await page.close();
}
// step-down: throttle the CPU and confirm quality drops instead of the piece stalling
{
  const { page } = await open({ width: 1440, height: 900 }, 1, 'seed=1&debug=1');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 30 });
  await page.waitForTimeout(12_000);
  const lvl = await page.evaluate(() => window.__yakou.quality());
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  add('quality-steps-down', '7.3', lvl > 0, `level ${lvl} under 30× CPU throttle`, 'drops when slow');
  await page.close();
}

// font: the subset is served from this site and actually used (6.4)
{
  const { page } = await open({ width: 1440, height: 900 }, 1, 'debug=1');
  await page.evaluate(() => document.fonts.ready);
  const used = await page.evaluate(() => [...document.fonts].some((f) => f.family.includes('Zen Kaku Gothic New') && f.status === 'loaded'));
  const kb = statSync(resolve('public/fonts/zen-kaku-gothic-new-subset.woff2')).size / 1024;
  add('font-subset', '6.4', used && kb < 120, `${used ? 'loaded' : 'not loaded'}, ${kb.toFixed(1)} KB`, 'self-hosted subset in use');
  await page.close();
}
add('page-errors', '—', errors.length === 0, errors.length ? errors.slice(0, 2).join(' / ') : 'none', 'none');

await browser.close();
await server.close();

// ---- the built page as it will be served, and the way in from the portfolio (8.4) ----
{
  const dist = join(tmpdir(), `yakou-dist-${process.pid}`);
  await viteBuild({ logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
  const pv = await preview({ preview: { port: 5192, strictPort: true }, build: { outDir: dist }, logLevel: 'error' });
  const b2 = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] });
  const page = await b2.newPage({ viewport: { width: 1440, height: 900 } });
  const bad = [];
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('favicon.svg')) bad.push(`${r.status()} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  page.on('pageerror', (e) => bad.push(e.message));
  await page.goto('http://localhost:5192/portfolio/yakou/');
  await page.waitForTimeout(2500);
  const fontOk = await page.evaluate(() => [...document.fonts].some((f) => f.family.includes('Zen Kaku') && f.status === 'loaded'));
  add('built-page', '7.1', bad.length === 0 && fontOk, bad.length ? bad.slice(0, 2).join(' / ') : `ok, font ${fontOk ? 'loaded' : 'missing'}`, 'loads under /portfolio/yakou/ with no 404');
  await b2.close();
  await new Promise((r) => pv.httpServer.close(r));
  // Phase 4: accessibility on the same build (names, focus, 44 pt targets, contrast, settings dialog)
  const ax = run('node', ['scripts/a11y.mjs', `--dist=${dist}`]);
  const axFails = (ax.stdout.match(/'FAIL'[^\n]*/g) ?? []).length;
  add('accessibility', '12 (v2)', ax.status === 0, ax.status === 0 ? 'all pass (desktop, phone)' : `${axFails} failing, see scripts/a11y.mjs`, 'names, focus, 44pt, 4.5:1');
  const portfolio = readFileSync(resolve('../public/portfolio/index.html'), 'utf8');
  const page2 = readFileSync(resolve('index.html'), 'utf8');
  add('portfolio-link', '8.4', portfolio.includes('href="/portfolio/yakou/"') && page2.includes('href="/portfolio/"'), 'portfolio → yakou → portfolio', 'both links');
}

// ---- items only a person can judge (recorded in verify/manual.json) ----
const manualPath = join(outDir, 'manual.json');
const manual = existsSync(manualPath) ? JSON.parse(readFileSync(manualPath, 'utf8')) : {};
for (const [id, spec, label] of [
  ['look-approved', '8.1', '制作者が見た目を承認した'],
  ['real-phone', '8.2', 'スマホ実機で動き、触れる'],
  ['first-timer-1min', '8.3', '初見の人が1分以内に1種を採集'],
  ['first-timer-finale', '8.4', '初見の人が10分以内に結末へ'],
  ['ios-android', '8.4', 'iPhone Safari と Android Chrome 実機'],
  ['intel-uhd-60fps', '7.3', 'Intel UHD級で60fps'],
]) add(id, spec, manual[id] === true ? true : null, manual[id] === true ? 'confirmed' : 'needs a person', label);

const report = { at: new Date().toISOString(), full, results };
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pad('check', 26)}${pad('spec', 6)}${pad('status', 8)}${pad('value', 26)}target`);
for (const r of results) console.log(`${pad(r.id, 26)}${pad(r.spec, 6)}${pad(r.status, 8)}${pad(r.value, 26)}${r.target}${r.note ? `  (${r.note})` : ''}`);
const fails = results.filter((r) => r.status === 'fail').length;
console.log(`\n${results.filter((r) => r.status === 'pass').length} pass, ${fails} fail, ${results.filter((r) => r.status === 'manual').length} need a person`);
process.exit(fails ? 1 : 0);
