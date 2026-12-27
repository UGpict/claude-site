import { RENDER, RESIZE, SEEDS, SIM, TIDE, TOUCH } from './config';
import { Life, gridSize } from './sim/life';
import { createRng, seedFrom } from './sim/rng';
import { SEED_PATTERNS, TAP_SEEDS, plant, populate } from './sim/seeds';
import { Tide, tideInterval } from './sim/tide';
import { createRenderer, type GridView } from './render/renderer';
import { Effects } from './render/effects';
import { Hint } from './ui/hint';

const params = new URLSearchParams(location.search);
const debug = params.get('debug') === '1';
const capture = params.get('capture') === '1';
const seed = seedFrom(params.get('seed'), Date.now());
const rng = createRng(seed);
if (capture) document.body.classList.add('capture');

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const isReduced = (): boolean => reducedMotion.matches;
const genPeriod = (): number => 1 / (isReduced() ? SIM.gensPerSecondReduced : SIM.gensPerSecond);

const renderer = createRenderer(document.getElementById('sea') as HTMLCanvasElement);
const canvas = renderer.canvas;
const fx = new Effects();

let cssW = innerWidth, cssH = innerHeight;
let { cols, rows, cell } = gridSize(cssW, cssH);
let life = new Life(cols, rows);
populate(life, rng);
const tide = new Tide(rng);

function view(): GridView {
  return { cols, rows, cell, offsetX: (cssW - cols * cell) / 2, offsetY: (cssH - rows * cell) / 2, cssW, cssH };
}
const toCell = (x: number, y: number): [number, number] => {
  const v = view();
  return [Math.floor((x - v.offsetX) / cell), Math.floor((y - v.offsetY) / cell)];
};
const toCss = (cx: number, cy: number): [number, number] => {
  const v = view();
  return [v.offsetX + (cx + 0.5) * cell, v.offsetY + (cy + 0.5) * cell];
};

function sizeCanvas(): void {
  const dpr = Math.min(RENDER.maxPixelRatio, devicePixelRatio || 1);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  renderer.resize(canvas.width, canvas.height);
}

sizeCanvas();
renderer.setGrid(view());
renderer.upload(life);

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
    if (cols !== life.w || rows !== life.h) life = Life.resizedFrom(life, cols, rows);
  }
  renderer.setGrid(view());
  renderer.upload(life);
});

// ---- touch (2): tap plants, drag draws a wake, extra taps only ripple ----
type Op = { x: number; y: number };
const pendingSeeds: Op[] = [];
const plantTimes: number[] = [];
const hint = new Hint(document.getElementById('hint')!);
let lastInput = performance.now();

function canPlant(now: number): boolean {
  while (plantTimes.length && now - plantTimes[0]! > 1000) plantTimes.shift();
  if (plantTimes.length >= TOUCH.maxPlantsPerSecond) return false;
  plantTimes.push(now);
  return true;
}

function onTap(x: number, y: number, now: number): void {
  if (!canPlant(now)) return;
  const [cx, cy] = toCell(x, y);
  pendingSeeds.push({ x: cx, y: cy });
}

interface Press { id: number; x: number; y: number; t: number; drag: boolean }
let press: Press | null = null;

function noteInput(): void {
  lastInput = performance.now();
  document.body.classList.remove('idle');
}

canvas.addEventListener('pointerdown', (e) => {
  noteInput();
  hint.dismiss();
  if (press) return;
  canvas.setPointerCapture(e.pointerId);
  press = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), drag: false };
  fx.ripple(e.clientX, e.clientY, time);
});
canvas.addEventListener('pointermove', (e) => {
  noteInput();
  if (!press || e.pointerId !== press.id) return;
  if (!press.drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) > TOUCH.tapSlop) {
    press.drag = true;
    fx.wakeTo(press.x, press.y, time);
  }
  if (press.drag) fx.wakeTo(e.clientX, e.clientY, time);
});
const endPress = (e: PointerEvent, cancelled: boolean): void => {
  if (!press || e.pointerId !== press.id) return;
  const now = performance.now();
  if (!cancelled && !press.drag && now - press.t <= TOUCH.tapMs) onTap(press.x, press.y, now);
  fx.endWake();
  press = null;
};
canvas.addEventListener('pointerup', (e) => endPress(e, false));
canvas.addEventListener('pointercancel', (e) => endPress(e, true));
addEventListener('keydown', noteInput);

// ---- loop: fixed time step, decoupled from the frame rate; never catch up after a pause (3.1) ----
let acc = 0;
let last = performance.now();
let time = 0;
let running = document.visibilityState === 'visible';
let frames = 0, fpsAt = last;
const hud = debug ? document.createElement('pre') : null;
if (hud) { hud.className = 'debug'; document.body.append(hud); }

function generation(period: number): void {
  life.step();
  tide.update(period, life);
  for (const op of pendingSeeds.splice(0)) {
    const kind = TAP_SEEDS[rng.int(TAP_SEEDS.length)]!;
    plant(life, SEED_PATTERNS[kind], op.x, op.y, rng.int(8), SEEDS.clearRadius);
  }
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
  if (steps > 0) renderer.upload(life);

  fx.distort = !isReduced();
  fx.prune(time);
  fx.streaks = tide.runs.map((r) => {
    const [x0, y0] = toCss(r.fromX, r.fromY);
    const [x1, y1] = toCss(r.cargo.x, r.cargo.y);
    return { x0, y0, x1, y1, p: r.t / TIDE.streakSeconds };
  });
  renderer.draw(time, acc, period, fx);

  hint.update(time);
  if (now - lastInput > TOUCH.idleSeconds * 1000) document.body.classList.add('idle');

  frames++;
  if (hud && now - fpsAt >= 500) {
    const fps = (frames * 1000) / (now - fpsAt); frames = 0; fpsAt = now;
    const pop = life.population();
    hud.textContent =
      `${renderer.kind}  ${fps.toFixed(0)} fps\n` +
      `seed ${seed}  grid ${life.w}×${life.h}\n` +
      `gen ${life.generation}  alive ${pop} (${((pop / (life.w * life.h)) * 100).toFixed(1)}%)  births ${life.births}\n` +
      `tide in ${(tideInterval(life.w * life.h) - tide.elapsed).toFixed(1)} s`;
  }
  requestAnimationFrame(frame);
}

// Stop simulation and drawing while hidden (7.3); resume where we left off.
document.addEventListener('visibilitychange', () => {
  const visible = document.visibilityState === 'visible';
  if (visible && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  else if (!visible) running = false;
});

if (running) requestAnimationFrame(frame);
