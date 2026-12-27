import { RENDER, RESIZE, SIM } from './config';
import { Life, gridSize } from './sim/life';
import { createRng, seedFrom } from './sim/rng';
import { populate } from './sim/seeds';
import { createRenderer, type GridView } from './render/renderer';

const params = new URLSearchParams(location.search);
const debug = params.get('debug') === '1';
const seed = seedFrom(params.get('seed'), Date.now());
const rng = createRng(seed);

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const genPeriod = (): number => 1 / (reducedMotion.matches ? SIM.gensPerSecondReduced : SIM.gensPerSecond);

const renderer = createRenderer(document.getElementById('sea') as HTMLCanvasElement);
const canvas = renderer.canvas;

let cssW = innerWidth, cssH = innerHeight;
let { cols, rows, cell } = gridSize(cssW, cssH);
let life = new Life(cols, rows);
populate(life, rng);

function view(): GridView {
  return { cols, rows, cell, offsetX: (cssW - cols * cell) / 2, offsetY: (cssH - rows * cell) / 2, cssW, cssH };
}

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

// Fixed time step, decoupled from the frame rate; never catch up after a pause (3.1).
let acc = 0;
let last = performance.now();
let time = 0;
let running = document.visibilityState === 'visible';
let frames = 0, fpsAt = last, fps = 0;
const hud = debug ? document.createElement('pre') : null;
if (hud) { hud.className = 'debug'; document.body.append(hud); }

function frame(now: number): void {
  if (!running) return;
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  time += dt;
  acc += dt;
  const period = genPeriod();
  let steps = 0;
  while (acc >= period && steps < SIM.maxGensPerFrame) { life.step(); acc -= period; steps++; }
  if (acc >= period) acc = acc % period;
  if (steps > 0) renderer.upload(life);
  renderer.draw(time, acc, period);

  frames++;
  if (hud && now - fpsAt >= 500) {
    fps = (frames * 1000) / (now - fpsAt); frames = 0; fpsAt = now;
    const pop = life.population();
    hud.textContent =
      `${renderer.kind}  ${fps.toFixed(0)} fps\n` +
      `seed ${seed}  grid ${life.w}×${life.h}\n` +
      `gen ${life.generation}  alive ${pop} (${((pop / (life.w * life.h)) * 100).toFixed(1)}%)  births ${life.births}`;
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
