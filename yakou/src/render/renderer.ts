import { COLORS, DEX, FX, RENDER } from '../config';
import type { Life } from '../sim/life';
import { createTarget, deleteTarget, floatTargetsWork, hexToRgb, type Target } from './gl';
import { BloomPass } from './passes/bloom';
import { CompositePass } from './passes/composite';
import { PointsPass, type GridView } from './passes/points';
import { packState } from './state';
import type { Effects } from './effects';

export type { GridView };

export interface Renderer {
  readonly kind: string;
  readonly canvas: HTMLCanvasElement;
  /** canvas backing size in device px */
  resize(deviceW: number, deviceH: number): void;
  setGrid(view: GridView): void;
  /** send the board after a generation; marks flag cells of undiscovered creatures */
  upload(life: Life, marks?: Uint8Array | null): void;
  draw(time: number, phase: number, genPeriod: number, fx: Effects): void;
  /** motes and blur from the quality level (7.3) */
  setQuality(particles: number, blur: number): void;
}

/** WebGL2 renderer, with context-loss recovery (7.2). */
class GLRenderer implements Renderer {
  kind = 'webgl2';
  private gl: WebGL2RenderingContext;
  private float = false;
  private points!: PointsPass;
  private bloom!: BloomPass;
  private composite!: CompositePass;
  private state: WebGLTexture | null = null;
  private tPoints: Target | null = null;
  private tA: Target | null = null;
  private tB: Target | null = null;
  private view: GridView | null = null;
  private buf = new Uint8Array(0);
  private last: Life | null = null;
  private marks: Uint8Array | null = null;
  private devW = 1;
  private devH = 1;
  private lost = false;

  constructor(readonly canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.init();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.state = null; this.tPoints = null; this.tA = null; this.tB = null;
      this.init();
      this.resize(this.devW, this.devH);
      if (this.view) this.setGrid(this.view);
      if (this.last) this.upload(this.last, this.marks);
    });
  }

  private quality = { particles: 1, blur: 2 };
  setQuality(particles: number, blur: number): void {
    this.quality = { particles, blur };
    this.composite.particleScale = particles;
    this.bloom.iterations = blur;
  }

  private init(): void {
    const gl = this.gl;
    this.float = floatTargetsWork(gl);
    this.kind = this.float ? 'webgl2 (half float)' : 'webgl2 (8-bit)';
    this.points = new PointsPass(gl);
    this.bloom = new BloomPass(gl);
    this.composite = new CompositePass(gl);
    this.composite.particleScale = this.quality?.particles ?? 1;
    this.bloom.iterations = this.quality?.blur ?? 2;
  }

  resize(w: number, h: number): void {
    this.devW = w; this.devH = h;
    if (this.lost) return;
    const gl = this.gl;
    deleteTarget(gl, this.tPoints); deleteTarget(gl, this.tA); deleteTarget(gl, this.tB);
    const pw = Math.max(1, Math.round(w * RENDER.pointScale)), ph = Math.max(1, Math.round(h * RENDER.pointScale));
    const bw = Math.max(1, Math.round(w * RENDER.bloomScale)), bh = Math.max(1, Math.round(h * RENDER.bloomScale));
    this.tPoints = createTarget(gl, pw, ph, this.float);
    this.tA = createTarget(gl, bw, bh, this.float);
    this.tB = createTarget(gl, bw, bh, this.float);
  }

  setGrid(view: GridView): void {
    this.view = view;
    if (this.lost) return;
    const gl = this.gl;
    if (this.state) gl.deleteTexture(this.state);
    const tex = gl.createTexture();
    if (!tex) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, view.cols, view.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.state = tex;
    this.buf = new Uint8Array(view.cols * view.rows * 4);
  }

  upload(life: Life, marks: Uint8Array | null = null): void {
    this.last = life;
    this.marks = marks;
    if (this.lost || !this.state || !this.view) return;
    if (life.w !== this.view.cols || life.h !== this.view.rows) return;
    const gl = this.gl;
    packState(life, this.buf, marks);
    gl.bindTexture(gl.TEXTURE_2D, this.state);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, life.w, life.h, gl.RGBA, gl.UNSIGNED_BYTE, this.buf);
  }

  draw(time: number, phase: number, genPeriod: number, fx: Effects): void {
    if (this.lost || !this.state || !this.view || !this.tPoints || !this.tA || !this.tB) return;
    this.points.draw(this.tPoints, this.state, this.view, phase, genPeriod, pulse(time));
    this.bloom.draw(this.tPoints, this.tA, this.tB);
    this.composite.draw(this.tPoints, this.tA, this.devW, this.devH, this.view.cssW, this.view.cssH, time, fx);
  }
}

/** Canvas 2D fallback: points and afterglow only, so the piece stays playable (7.2). */
class Canvas2DRenderer implements Renderer {
  kind = 'canvas2d';
  private view: GridView | null = null;
  private life: Life | null = null;
  private sprites: HTMLCanvasElement[] = [];
  private afterglow: HTMLCanvasElement;
  private dpr = 1;

  constructor(readonly canvas: HTMLCanvasElement, private g: CanvasRenderingContext2D) {
    const stops: [number, string][] = [[0, COLORS.newborn], [3, COLORS.young], [20, COLORS.mature], [150, COLORS.mature], [300, COLORS.elder]];
    for (let i = 0; i < 16; i++) {
      const age = i === 15 ? 300 : (i / 15) ** 2 * 300;
      this.sprites.push(this.sprite(mixStops(stops, age)));
    }
    this.afterglow = this.sprite(hexToRgb(COLORS.afterglow));
  }

  private sprite(rgb: [number, number, number]): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    const css = (a: number): string => `rgba(${(rgb[0] * 255) | 0},${(rgb[1] * 255) | 0},${(rgb[2] * 255) | 0},${a})`;
    grd.addColorStop(0, css(1)); grd.addColorStop(0.25, css(0.55)); grd.addColorStop(1, css(0));
    g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
    return c;
  }

  setQuality(): void { /* the 2D fallback has no motes or blur to drop */ }

  resize(): void {
    this.dpr = this.canvas.width / Math.max(1, this.canvas.clientWidth || this.canvas.width);
  }
  setGrid(view: GridView): void { this.view = view; }
  upload(life: Life, marks: Uint8Array | null = null): void { this.life = life; this.marks = marks; }
  private marks: Uint8Array | null = null;

  draw(time: number, phase: number, genPeriod: number, fx: Effects): void {
    const g = this.g, v = this.view, life = this.life;
    const W = this.canvas.width, H = this.canvas.height;
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, COLORS.seaSurface); grd.addColorStop(1, COLORS.seaDeep);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    if (!v || !life || life.w !== v.cols) return;
    g.globalCompositeOperation = 'lighter';
    const s = this.dpr, size = v.cell * RENDER.spriteRadius * 2 * s;
    for (let y = 0; y < v.rows; y++) for (let x = 0; x < v.cols; x++) {
      const i = y * v.cols + x;
      const [jx, jy] = jitter(x, y);
      const px = (v.offsetX + (x + 0.5 + jx) * v.cell) * s, py = (v.offsetY + (y + 0.5 + jy) * v.cell) * s;
      if (life.cells[i]) {
        const a = life.age[i]!;
        const mark = this.marks && this.marks[i] ? pulse(time) : 0;
        g.globalAlpha = Math.min(1, RENDER.fallbackAlpha * (a === 0 ? Math.min(1, phase / RENDER.birthSeconds) : 1) * (1 + mark));
        const sp = this.sprites[Math.min(15, Math.round(Math.sqrt(Math.min(a, 300) / 300) * 15))]!;
        g.drawImage(sp, px - size / 2, py - size / 2, size, size);
      } else {
        const d = life.dead[i]!;
        if (d > 250) continue;
        const k = ((d - 1) * genPeriod + phase) / RENDER.deathSeconds;
        if (k >= 1) continue;
        g.globalAlpha = (1 - k) * (1 - k) * 0.6;
        g.drawImage(this.afterglow, px - size / 2, py - size / 2, size, size);
      }
    }
    // ripples as thin rings; no refraction in the fallback
    g.lineWidth = 1.5 * s;
    for (const r of fx.ripples) {
      const a = (time - r.t0) / FX.rippleSeconds;
      if (a < 0 || a > 1) continue;
      g.globalAlpha = (1 - a) * (1 - a) * 0.5;
      g.strokeStyle = COLORS.young;
      g.beginPath();
      g.arc(r.x * s, r.y * s, a * FX.rippleSeconds * FX.rippleSpeed * s, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}

/** 0..1 breathing on DEX.pulseSeconds (4.5). */
function pulse(time: number): number {
  return 0.5 - 0.5 * Math.cos((time / DEX.pulseSeconds) * Math.PI * 2);
}

function mixStops(stops: [number, string][], age: number): [number, number, number] {
  for (let i = 1; i < stops.length; i++) {
    const [a1, c1] = stops[i]!, [a0, c0] = stops[i - 1]!;
    if (age <= a1) {
      const t = a1 === a0 ? 1 : (age - a0) / (a1 - a0);
      const x = hexToRgb(c0), y = hexToRgb(c1);
      return [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
    }
  }
  return hexToRgb(stops[stops.length - 1]![1]);
}

/** Same per-cell jitter as the shader's hash2, so both renderers place points alike. */
function jitter(x: number, y: number): [number, number] {
  const fr = (v: number): number => v - Math.floor(v);
  const hx = fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
  const hy = fr(Math.sin(x * 269.5 + y * 183.3) * 43758.5453);
  return [(hx - 0.5) * 2 * RENDER.jitter, (hy - 0.5) * 2 * RENDER.jitter];
}

export function createRenderer(canvas: HTMLCanvasElement, forceFallback = false): Renderer {
  if (!forceFallback) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (gl) {
      try { return new GLRenderer(canvas, gl); } catch (e) { console.warn('yakou: WebGL2 failed, using Canvas 2D', e); }
    }
  }
  // a canvas that already handed out a webgl2 context cannot give 2d; swap in a fresh one
  let c = canvas;
  let g = c.getContext('2d');
  if (!g) {
    c = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(c);
    g = c.getContext('2d');
  }
  if (!g) throw new Error('no 2d context');
  return new Canvas2DRenderer(c, g);
}
