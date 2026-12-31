import { DEFAULT_STYLE, DEX, QUALITY, RENDER, RESIZE, SAVE, SEEDS, SIM, STYLES, TOUCH, type StyleName } from './config';
import { Life, gridSize } from './sim/life';
import { createRng, seedFrom } from './sim/rng';
import { SEED_PATTERNS, TAP_SEEDS, plant, populate } from './sim/seeds';
import { Tide, tideInterval } from './sim/tide';
import { createRenderer, type GridView, type Look } from './render/renderer';
import { toBoard, toShown } from './render/flow';
import { Effects } from './render/effects';
import { Quality } from './render/quality';
import { detect, type Found } from './dex/detector';
import { SPECIES } from './dex/patterns';
import { Seeker, TOTAL, carryRadius, load, save, serialize, speciesCells, type Settings } from './dex/progress';
import { Hint } from './ui/hint';
import { DexBar, flyToDex, showName } from './ui/dex-bar';
import { Seek } from './ui/seek';
import { Finale } from './scene/finale';
import { Sound } from './audio/sound';
import { Controls } from './ui/settings';

// ---- parameters (7.6) ----
const params = new URLSearchParams(location.search);
const debug = params.get('debug') === '1';
// ?debug=1&calm=1: an empty sea with no tide, so touch effects can be measured apart from the life around them (Phase 2 checks)
const calm = debug && params.get('calm') === '1';
const capture = params.get('capture') === '1';
const seedParam = params.get('seed');
const dexParam = params.get('dex');
const finaleParam = params.get('finale') === '1';
// ?style= picks one of the Phase 1 looks for comparison (v2 14)
const styleParam = params.get('style');
const style = STYLES[(styleParam && styleParam in STYLES ? styleParam : DEFAULT_STYLE) as StyleName];
const devState = seedParam !== null || dexParam !== null || finaleParam;
const seed = seedFrom(seedParam, Date.now());
const rng = createRng(seed);
if (capture) document.body.classList.add('capture');

const store = ((): Storage | null => { try { return localStorage; } catch { return null; } })();
// a dev URL starts from a known state and never overwrites the visitor's sea
const saved = devState ? null : load(store);
const settings: Settings = saved?.settings ?? { reducedMotion: null };
const collected = new Set<number>(saved?.dex ?? []);
if (dexParam !== null) {
  const n = Math.max(0, Math.min(TOTAL, Number.parseInt(dexParam, 10) || 0));
  for (let id = 1; id <= n; id++) collected.add(id);
}
const seen = new Set<number>(collected);

const osReduced = matchMedia('(prefers-reduced-motion: reduce)');
const isReduced = (): boolean => settings.reducedMotion ?? osReduced.matches;
const genPeriod = (): number => 1 / (isReduced() ? SIM.gensPerSecondReduced : SIM.gensPerSecond);

// ---- world ----
const renderer = createRenderer(document.getElementById('sea') as HTMLCanvasElement);
const canvas = renderer.canvas;
const fx = new Effects();
const layer = document.getElementById('layer')!;
const live = document.getElementById('live')!;

let cssW = innerWidth, cssH = innerHeight;
let { cols, rows, cell } = gridSize(cssW, cssH);
let life: Life;
if (saved?.board) {
  life = saved.board.w === cols && saved.board.h === rows ? saved.board : Life.resizedFrom(saved.board, cols, rows);
} else {
  life = new Life(cols, rows);
  if (!calm) populate(life, rng);
}
const tide = new Tide(rng);
let marks = new Uint8Array(cols * rows);
let found: Found[] = [];

function view(): GridView {
  return { cols, rows, cell, offsetX: (cssW - cols * cell) / 2, offsetY: (cssH - rows * cell) / 2, cssW, cssH };
}
// The current shifts where light is shown (v2 7.1). Every screen ↔ board conversion goes through it,
// so taps, labels and hit tests land where the light is, not where the cell sits on the board.
const flowStrength = (): number => style.currentStrength * (isReduced() ? 0.3 : 1);
const flowArgs = (): [number, number, number] => [time, flowStrength(), style.currentSpeed];
const toCell = (x: number, y: number): [number, number] => {
  const v = view();
  const [bx, by] = toBoard((x - v.offsetX) / cell, (y - v.offsetY) / cell, ...flowArgs());
  return [Math.floor(bx), Math.floor(by)];
};
const toCss = (cx: number, cy: number): [number, number] => {
  const v = view();
  const [sx, sy] = toShown(cx + 0.5, cy + 0.5, ...flowArgs());
  return [v.offsetX + sx * cell, v.offsetY + sy * cell];
};
/** A creature's box in css px, where its light is shown. */
const boxOf = (f: Found): { x0: number; y0: number; x1: number; y1: number } => {
  const v = view();
  const [sx, sy] = toShown((f.minX + f.maxX + 1) / 2, (f.minY + f.maxY + 1) / 2, ...flowArgs());
  const dx = sx - (f.minX + f.maxX + 1) / 2, dy = sy - (f.minY + f.maxY + 1) / 2;
  return {
    x0: v.offsetX + (f.minX + dx) * cell, y0: v.offsetY + (f.minY + dy) * cell,
    x1: v.offsetX + (f.maxX + 1 + dx) * cell, y1: v.offsetY + (f.maxY + 1 + dy) * cell,
  };
};

const quality = new Quality(matchMedia('(pointer: coarse)').matches ? QUALITY.targetTouch : QUALITY.targetDesktop);

function sizeCanvas(): void {
  const dpr = Math.min(RENDER.maxPixelRatio, devicePixelRatio || 1) * quality.current.resolution;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  renderer.resize(canvas.width, canvas.height);
}

/** The one being looked for (owner 12/31): the lowest id not collected yet, null when all are found. */
const seeking = (): number | null => SPECIES.find((s) => !collected.has(s.id))?.id ?? null;

// ---- detection (4.3) and the emphasis on the one being looked for (4.5, owner 12/31: only that one, so one thing stands out) ----
function scan(): void {
  found = detect(life);
  marks = new Uint8Array(life.w * life.h);
  const pad = 2; // a glider moves at most a cell or two before the next scan
  const want = seeking();
  for (const f of found) {
    seen.add(f.id);
    if (f.id !== want) continue;
    for (let y = f.minY - pad; y <= f.maxY + pad; y++)
      for (let x = f.minX - pad; x <= f.maxX + pad; x++) marks[life.index(x, y)] = 255;
  }
}

sizeCanvas();
renderer.setGrid(view());
scan();
renderer.upload(life, marks);

// Rebuild the grid only for real size changes; a mobile address bar resizing the height a little keeps it (3.1).
let gridW = cssW, gridH = cssH;
addEventListener('resize', () => {
  cssW = innerWidth; cssH = innerHeight;
  sizeCanvas();
  const widthChanged = Math.abs(cssW - gridW) > 1;
  const heightChanged = Math.abs(cssH - gridH) / Math.max(1, gridH) > RESIZE.ignoreHeightFraction;
  if (widthChanged || heightChanged) {
    gridW = cssW; gridH = cssH;
    ({ cols, rows, cell } = gridSize(cssW, cssH));
    if (cols !== life.w || rows !== life.h) { life = Life.resizedFrom(life, cols, rows); scan(); }
  }
  renderer.setGrid(view());
  renderer.upload(life, marks);
});

// ---- saving (7.4) ----
function persist(): void {
  if (devState) return;
  save(store, serialize(collected, settings, life));
}
setInterval(() => { if (document.visibilityState === 'visible') persist(); }, SAVE.everySeconds * 1000);

// ---- dex (4.5) ----
const ui = document.getElementById('ui')!;
const seek = new Seek(ui);
const dex = new DexBar(ui, collected);
function showTarget(): void {
  const id = seeking();
  seek.set(id, collected.size, TOTAL);
  dex.setCurrent(id);
}
showTarget();
document.documentElement.style.setProperty('--dex-rest', String(DEX.dexRestOpacity));

function collect(f: Found): void {
  const sp = SPECIES.find((s) => s.id === f.id)!;
  collected.add(f.id);
  const b = boxOf(f);
  showName(layer, sp, (b.x0 + b.x1) / 2, b.y0 - 10);
  const points = f.cells.map(([x, y]) => toCss(x, y));
  dex.light();
  flyToDex(layer, points, dex.slotCenter(f.id), isReduced()).then(() => { dex.refresh(); showTarget(); });
  seeker.reset();
  live.textContent = `${sp.ja}（${sp.name}）を見つけた。${TOTAL}種のうち${collected.size}種め。`;
  sound.collect(f.id);
  scan();
  renderer.upload(life, marks);
  persist();
  onCollected();
}
// ---- sound and settings (6.4, 6.5) ----
const sound = new Sound();
new Controls(ui, {
  isReduced,
  setReduced: (v) => { settings.reducedMotion = v === osReduced.matches ? null : v; persist(); },
  toggleSound: () => sound.toggle(),
  restart: () => {
    collected.clear();
    seen.clear();
    dex.refresh();
    showTarget();
    seeker.reset();
    life = new Life(cols, rows);
    populate(life, rng);
    scan();
    renderer.upload(life, marks);
    onCollected();
    persist();
    live.textContent = '新しい海になった。図鑑も空になった。';
  },
});

function onCollected(): void {
  dex.finaleButton.hidden = collected.size < TOTAL;
}

// ---- finale "沖へ" (5) ----
let finale: Finale | null = null;
function startFinale(): void {
  if (finale) return;
  dex.close();
  finale = new Finale(canvas, rng, isReduced(), (choice) => {
    finale = null;
    if (choice === 'new') {
      // a new sea: only the board is rebuilt; the dex stays (5)
      life = new Life(cols, rows);
      populate(life, rng);
      scan();
      renderer.upload(life, marks);
      persist();
    }
    noteInput();
    dex.finaleButton.focus();
  });
}
dex.finaleButton.addEventListener('click', startFinale);
onCollected();
if (finaleParam) startFinale();

/** Fresh detection at the moment of the tap (4.3); nearest undiscovered within the slop (4.4). */
function hitCreature(x: number, y: number, touch: boolean, wantKnown: boolean): Found | null {
  const slop = touch ? DEX.hitTouch : DEX.hitMouse;
  let best: Found | null = null, bestD = Infinity;
  for (const f of detect(life)) {
    if (collected.has(f.id) !== wantKnown) continue;
    const b = boxOf(f);
    const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1);
    const d = Math.hypot(dx, dy);
    if (d <= slop && d < bestD) { best = f; bestD = d; }
  }
  return best;
}

// ---- touch (2, v2 8): tap collects or plants, drag draws a wake, extra taps only ripple ----
const plantTimes: number[] = [];
const SHAPE_HINT_KEY = 'yakou:hint-shape';
const hint = new Hint(document.getElementById('hint')!, {
  get: () => { try { return store?.getItem(SHAPE_HINT_KEY) === '1'; } catch { return false; } },
  set: () => { try { store?.setItem(SHAPE_HINT_KEY, '1'); } catch { /* private mode: it may show again next visit */ } },
}, document.getElementById('intro') ?? undefined);
/** renderer time of the first tap that planted, for the one-time shape hint (v2 9) */
let firstPlantAt = -1;
/** taps that planted, for the debug checks: a drag must never plant (v2 8.2) */
let planted = 0;
let lastInput = performance.now();

function canPlant(now: number): boolean {
  while (plantTimes.length && now - plantTimes[0]! > 1000) plantTimes.shift();
  if (plantTimes.length >= TOUCH.maxPlantsPerSecond) return false;
  plantTimes.push(now);
  return true;
}

/**
 * A tap that plants (v2 8.1): the seed goes into the board at once, not at the next generation, so its cells start to
 * glow under the finger right away; a soft light on the press time leads the eye there and hands over to the cells.
 */
function onTap(x: number, y: number, touch: boolean, now: number, pressTime: number): void {
  const f = hitCreature(x, y, touch, false);
  if (f) { collect(f); return; }
  if (!canPlant(now)) return;
  const [cx, cy] = toCell(x, y);
  const kind = TAP_SEEDS[rng.int(TAP_SEEDS.length)]!;
  plant(life, SEED_PATTERNS[kind], cx, cy, rng.int(8), SEEDS.clearRadius);
  renderer.upload(life, marks);
  fx.glow(x, y, pressTime);
  planted++;
  if (firstPlantAt < 0) firstPlantAt = time;
}

interface Press { id: number; x: number; y: number; t: number; time: number; drag: boolean; touch: boolean }
let press: Press | null = null;
let hoverLabel: HTMLElement | null = null;
let hoverAt = 0;

function noteInput(): void {
  lastInput = performance.now();
  document.body.classList.remove('idle');
}

canvas.addEventListener('pointerdown', (e) => {
  noteInput();
  hint.dismiss();
  if (press) return;
  // capture can throw if the pointer is already gone; the tap must still count
  try { canvas.setPointerCapture(e.pointerId); } catch { /* keep going without capture */ }
  press = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), time, drag: false, touch: e.pointerType !== 'mouse' };
  fx.ripple(e.clientX, e.clientY, time);
});
canvas.addEventListener('pointermove', (e) => {
  noteInput();
  if (!press) { hover(e); return; }
  if (e.pointerId !== press.id) return;
  if (!press.drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) > TOUCH.tapSlop) {
    press.drag = true;
    fx.dragStart(press.x, press.y, time);
  }
  if (press.drag) fx.dragMove(e.clientX, e.clientY);
});
const endPress = (e: PointerEvent, cancelled: boolean): void => {
  if (!press || e.pointerId !== press.id) return;
  const now = performance.now();
  if (!cancelled && !press.drag && now - press.t <= TOUCH.tapMs) onTap(press.x, press.y, press.touch, now, press.time);
  if (press.drag) fx.dragEnd();
  press = null;
};
canvas.addEventListener('pointerup', (e) => endPress(e, false));
canvas.addEventListener('pointercancel', (e) => endPress(e, true));
canvas.addEventListener('pointerleave', () => { hoverLabel?.remove(); hoverLabel = null; });
addEventListener('keydown', noteInput);

/** Found creatures behave like water; a mouse over one shows its name small (2). */
function hover(e: PointerEvent): void {
  if (e.pointerType !== 'mouse') return;
  const now = performance.now();
  if (now - hoverAt < 120) return;
  hoverAt = now;
  const f = hitCreature(e.clientX, e.clientY, false, true);
  hoverLabel?.remove(); hoverLabel = null;
  if (f) {
    const b = boxOf(f);
    hoverLabel = showName(layer, SPECIES.find((s) => s.id === f.id)!, (b.x0 + b.x1) / 2, b.y0 - 8, true);
  }
}

// ---- one at a time (owner 12/31): the tide brings the one being looked for when it is away, and it beckons now and then ----
const seeker = new Seeker();
function seekTarget(dt: number): void {
  const want = seeking();
  if (want === null) return;
  const cells = speciesCells(want);
  const here = found.find((f) => f.id === want);
  const { launch, beckon } = seeker.update(dt, !!here, tide.runs.some((r) => r.cargo.cells === cells));
  if (launch) {
    // it lands inside the screen, so its arrival is seen
    const m = Math.min(DEX.seekMarginCells, Math.floor(Math.min(life.w, life.h) / 4));
    tide.launch({ cells, x: m + rng.int(life.w - 2 * m), y: m + rng.int(life.h - 2 * m), o: rng.int(8), clearRadius: carryRadius(want) });
  }
  if (beckon && here) {
    const b = boxOf(here);
    fx.ripple((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, time);
  }
}

// ---- loop: fixed time step, decoupled from the frame rate; never catch up after a pause (3.1) ----
let acc = 0;
let last = performance.now();
let time = 0;
let running = document.visibilityState === 'visible';
let frames = 0, fpsAt = last, fps = 0;
let firstFrameAt = -1;
let adapt = 1;
const hud = debug ? document.createElement('pre') : null;
if (hud) { hud.className = 'debug'; document.body.append(hud); }

function generation(period: number): void {
  life.step();
  if (!calm) {
    const want = seeking();
    for (const c of tide.update(period, life)) {
      // the one being looked for lands with a soft light, so the eye goes to it (owner 12/31)
      if (want !== null && c.cells === speciesCells(want)) { const [x, y] = toCss(c.x, c.y); fx.glow(x, y, time); }
    }
  }
  if (life.generation % DEX.scanEveryGens === 0) scan();
}

function frame(now: number): void {
  if (!running) return;
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  time += dt;
  acc += dt;
  const period = genPeriod();
  let steps = 0;
  while (acc >= period && steps < SIM.maxGensPerFrame) { generation(period); acc -= period; steps++; }
  if (acc >= period) acc = acc % period;
  if (steps > 0) renderer.upload(life, marks);

  if (!finale && !calm) seekTarget(dt);
  fx.distort = !isReduced();
  fx.update(dt, time);
  fx.prune(time);
  // crowding eases the exposure down (v2 6.2); the tide's arrival is shown only by the new light fading in
  const density = life.population() / (life.w * life.h);
  const excess = Math.max(0, density - RENDER.adaptDensity) / RENDER.adaptDensity;
  const target = 1 / (1 + RENDER.adaptStrength * excess);
  adapt += (target - adapt) * (1 - Math.exp(-dt / RENDER.adaptSeconds));
  const look: Look = {
    style, flowStrength: flowStrength(), flowSpeed: style.currentSpeed, adapt,
    pulse: 0.5 - 0.5 * Math.cos((time / DEX.pulseSeconds) * Math.PI * 2),
  };
  renderer.draw(time, fx, look);
  if (firstFrameAt < 0) firstFrameAt = now;
  // captures run on a fast-forwarded clock where frame times mean nothing; they keep full quality
  if (!finale && !capture && quality.frame(time, dt)) {
    const q = quality.current;
    renderer.setQuality(q.particles, q.blur);
    sizeCanvas();
  }

  hint.update(time);
  // the one-time shape hint: after the first planting tap, a creature on screen, nothing collected yet (v2 9)
  if (!hint.shapeDone && firstPlantAt >= 0 && collected.size === 0 && time - firstPlantAt >= TOUCH.shapeHintAfter
      && found.some((f) => !collected.has(f.id))) hint.offerShape(time);
  if (now - lastInput > TOUCH.idleSeconds * 1000) document.body.classList.add('idle');

  frames++;
  if (now - fpsAt >= 500) {
    fps = (frames * 1000) / (now - fpsAt); frames = 0; fpsAt = now;
    if (hud) {
      const pop = life.population();
      hud.textContent =
        `${renderer.kind}  ${fps.toFixed(0)} fps\n` +
        `seed ${seed}  grid ${life.w}×${life.h}\n` +
        `gen ${life.generation}  alive ${pop} (${((pop / (life.w * life.h)) * 100).toFixed(1)}%)  births ${life.births}\n` +
        `tide in ${(tideInterval(life.w * life.h) - tide.elapsed).toFixed(1)} s  seeking ${seeking() ?? '-'}\n` +
        `found ${found.map((f) => SPECIES[f.id - 1]!.name).join(' ') || '-'}\n` +
        `dex ${collected.size}/${TOTAL}  seen ${[...seen].sort((a, b) => a - b).join(',')}  quality ${quality.level}`;
    }
  }
  requestAnimationFrame(frame);
}

// Stop simulation and drawing while hidden (7.3); save on the way out (7.4).
document.addEventListener('visibilitychange', () => {
  const visible = document.visibilityState === 'visible';
  sound.setHidden(!visible);
  if (visible && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  else if (!visible) { running = false; persist(); }
});
addEventListener('pagehide', persist);

// ?debug=1 exposes detection results for automated checks (7.6)
if (debug) {
  (window as unknown as Record<string, unknown>).__yakou = {
    targets: () => detect(life).filter((f) => !collected.has(f.id)).map((f) => ({ id: f.id, ...boxOf(f) })),
    collected: () => [...collected].sort((a, b) => a - b),
    seeking: () => seeking(),
    population: () => life.population(),
    planted: () => planted,
    fps: () => fps,
    gensPerSecond: () => 1 / genPeriod(),
    adapt: () => adapt,
    quality: () => quality.level,
    audio: () => ({ created: sound.created, on: sound.on, running: sound.running }),
    firstFrameAt: () => firstFrameAt,
    finale: () => (finale ? { line: document.querySelector('.finale-panel .line')?.textContent ?? '', choices: !document.querySelector<HTMLElement>('.finale-panel .choices')!.hidden, oursAlive: finale.oursAlive() } : null),
  };
}

if (running) requestAnimationFrame(frame);
