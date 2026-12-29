import { COLORS, DEX, FX, RENDER, type Style } from '../config';
import type { Life } from '../sim/life';
import { compile, createTarget, deleteTarget, floatTargetsWork, hexToRgb, uniforms, type Target, type Uniforms } from './gl';
import { packState } from './state';
import { toShown } from './flow';
import { FULLSCREEN_VS } from './shaders/common';
import { COMPOSITE_FS, FIELD_BLUR_FS, GLOW_UPDATE_FS, MAX_RIPPLES, MAX_WAKE } from './shaders/field';
import type { Effects } from './effects';

export interface GridView {
  cols: number;
  rows: number;
  /** css px per cell */
  cell: number;
  /** css px of the grid origin */
  offsetX: number;
  offsetY: number;
  cssW: number;
  cssH: number;
}

/** What the frame should look like, beyond the board itself. */
export interface Look {
  style: Style;
  /** current, already scaled for reduced motion; hit tests use the same two numbers */
  flowStrength: number;
  flowSpeed: number;
  /** exposure eased by crowding (v2 6.2) */
  adapt: number;
  /** 0..1 breathing for undiscovered creatures */
  pulse: number;
}

export interface Renderer {
  readonly kind: string;
  readonly canvas: HTMLCanvasElement;
  /** canvas backing size in device px */
  resize(deviceW: number, deviceH: number): void;
  setGrid(view: GridView): void;
  /** send the board after a generation; marks flag cells of undiscovered creatures */
  upload(life: Life, marks?: Uint8Array | null): void;
  draw(time: number, fx: Effects, look: Look): void;
  /** motes and water blur from the quality level (7.3) */
  setQuality(particles: number, blur: number): void;
}

const tau = (seconds: number): number => seconds / 3; // ~95% of the way after `seconds`

/** WebGL2: glow update → density field → water field → composite, all fields at one texel per cell (v2 4.1). */
class GLRenderer implements Renderer {
  kind = 'webgl2';
  private gl: WebGL2RenderingContext;
  private float = false;
  private vao!: WebGLVertexArrayObject;
  private pUpdate!: WebGLProgram;
  private pBlur!: WebGLProgram;
  private pComp!: WebGLProgram;
  private uUpdate!: Uniforms;
  private uBlur!: Uniforms;
  private uComp!: Uniforms;
  private state: WebGLTexture | null = null;
  private glow: [Target, Target] | null = null;
  private tmp: Target | null = null;
  private field: Target | null = null;
  private water: Target | null = null;
  private view: GridView | null = null;
  private buf = new Uint8Array(0);
  private last: Life | null = null;
  private marks: Uint8Array | null = null;
  private devW = 1;
  private devH = 1;
  private lost = false;
  private lastTime = -1;
  private quality = { particles: 1, blur: 2 };
  private ripple = new Float32Array(MAX_RIPPLES * 4);
  private glowAt = new Float32Array(MAX_RIPPLES * 4);
  private wake = new Float32Array(MAX_WAKE * 4);
  private wakeAge = new Float32Array(MAX_WAKE);

  constructor(readonly canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.init();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.state = null; this.glow = null; this.tmp = null; this.field = null; this.water = null;
      this.init();
      this.resize(this.devW, this.devH);
      const v = this.view;
      this.view = null;
      if (v) this.setGrid(v);
      if (this.last) this.upload(this.last, this.marks);
    });
  }

  setQuality(particles: number, blur: number): void { this.quality = { particles, blur }; }

  private init(): void {
    const gl = this.gl;
    this.float = floatTargetsWork(gl);
    this.kind = this.float ? 'webgl2 (half float)' : 'webgl2 (8-bit)';
    this.pUpdate = compile(gl, FULLSCREEN_VS, GLOW_UPDATE_FS);
    this.pBlur = compile(gl, FULLSCREEN_VS, FIELD_BLUR_FS);
    this.pComp = compile(gl, FULLSCREEN_VS, COMPOSITE_FS);
    this.uUpdate = uniforms(gl, this.pUpdate, ['uState', 'uPrev', 'uDt', 'uBirthTau', 'uDecayTau', 'uRound', 'uSeed', 'uKnots', 'uElder']);
    this.uBlur = uniforms(gl, this.pBlur, ['uSrc', 'uDir', 'uPremul']);
    this.uComp = uniforms(gl, this.pComp, [
      'uGlow', 'uField', 'uWater', 'uGrid', 'uCss', 'uOffset', 'uCell', 'uTime',
      'uDeep', 'uMid', 'uSurface', 'uAfter', 'uNewborn', 'uYoung', 'uMature', 'uElder', 'uRare',
      'uCore', 'uCoreFade', 'uFresh', 'uSwarm', 'uWaterI', 'uSurfaceLight', 'uExposure', 'uMaxLight', 'uAdapt', 'uPulse', 'uDither',
      'uFlow', 'uMotes', 'uRipple', 'uGlowAt', 'uTapT', 'uTapR', 'uTapLight', 'uWakeHead', 'uMarkK', 'uRippleK', 'uRippleSeconds', 'uWake', 'uWakeAge', 'uWakeK',
    ]);
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('vao alloc failed');
    this.vao = vao;
  }

  resize(w: number, h: number): void { this.devW = w; this.devH = h; }

  setGrid(view: GridView): void {
    const same = this.view && this.view.cols === view.cols && this.view.rows === view.rows && this.glow;
    this.view = view;
    if (this.lost || same) return;
    const gl = this.gl;
    if (this.state) gl.deleteTexture(this.state);
    for (const t of [...(this.glow ?? []), this.tmp, this.field, this.water]) deleteTarget(gl, t);
    const tex = gl.createTexture();
    if (!tex) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, view.cols, view.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.state = tex;
    this.buf = new Uint8Array(view.cols * view.rows * 4);
    const make = (): Target => createTarget(gl, view.cols, view.rows, this.float, true);
    this.glow = [make(), make()];
    this.tmp = make(); this.field = make(); this.water = make();
    // glow starts dark; B = 0.5 means "settled"
    for (const t of this.glow) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.clearColor(0, 0, 0.5, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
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

  /** separable blur src → dst through tmp; src may equal dst */
  private blur(src: Target, dst: Target, spread: number, premul: boolean): void {
    const gl = this.gl, u = this.uBlur, v = this.view!, tmp = this.tmp!;
    gl.useProgram(this.pBlur);
    gl.uniform1i(u.uSrc!, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmp.fb);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1f(u.uPremul!, premul ? 1 : 0);
    gl.uniform2f(u.uDir!, spread / v.cols, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.bindTexture(gl.TEXTURE_2D, tmp.tex);
    gl.uniform1f(u.uPremul!, 0);
    gl.uniform2f(u.uDir!, 0, spread / v.rows);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  draw(time: number, fx: Effects, look: Look): void {
    if (this.lost || !this.state || !this.view || !this.glow) return;
    const gl = this.gl, v = this.view, st = look.style;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.25, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, v.cols, v.rows);

    // 1. glow eases toward the board
    const [prev, next] = this.glow;
    gl.useProgram(this.pUpdate);
    let u = this.uUpdate;
    gl.bindFramebuffer(gl.FRAMEBUFFER, next.fb);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.state); gl.uniform1i(u.uState!, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, prev.tex); gl.uniform1i(u.uPrev!, 1);
    gl.uniform1f(u.uDt!, dt);
    gl.uniform1f(u.uBirthTau!, tau(st.birthTime));
    gl.uniform1f(u.uDecayTau!, tau(st.decayTime));
    gl.uniform1f(u.uRound!, !this.float && RENDER.stochasticRounding ? 1 : 0);
    gl.uniform1f(u.uSeed!, (time * 7.31) % 100);
    gl.uniform4f(u.uKnots!, ...COLORS.ageKnots);
    gl.uniform3f(u.uElder!, RENDER.elderGlow, ...RENDER.elderDimAges);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    this.glow = [next, prev];

    // 2. swarm field: two blurs give sigma ≈ 2 × spread texels (the 9-tap sigma is √2)
    this.blur(next, this.field!, st.densityRadius / 2, true);
    this.blur(this.field!, this.field!, st.densityRadius / 2, false);
    // 3. water field, wider; quality may drop it to one pass
    const n = Math.max(1, this.quality.blur);
    const spread = st.bloomRadius / (Math.SQRT2 * Math.sqrt(n));
    this.blur(this.field!, this.water!, spread, false);
    for (let i = 1; i < n; i++) this.blur(this.water!, this.water!, spread, false);

    // 4. composite
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.devW, this.devH);
    gl.useProgram(this.pComp);
    u = this.uComp;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, next.tex); gl.uniform1i(u.uGlow!, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.field!.tex); gl.uniform1i(u.uField!, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.water!.tex); gl.uniform1i(u.uWater!, 2);
    gl.uniform2i(u.uGrid!, v.cols, v.rows);
    gl.uniform2f(u.uCss!, v.cssW, v.cssH);
    gl.uniform2f(u.uOffset!, v.offsetX, v.offsetY);
    gl.uniform1f(u.uCell!, v.cell);
    gl.uniform1f(u.uTime!, time);
    const c3 = (name: string, hex: string): void => gl.uniform3fv(u[name]!, hexToRgb(hex));
    c3('uDeep', COLORS.seaDeep); c3('uMid', COLORS.seaMid); c3('uSurface', COLORS.seaSurface);
    c3('uAfter', COLORS.afterglow); c3('uNewborn', COLORS.newborn); c3('uYoung', COLORS.young);
    c3('uMature', COLORS.mature); c3('uElder', COLORS.elder); c3('uRare', COLORS.rare);
    gl.uniform4f(u.uCore!, st.coreIntensity, st.coreRadius, st.coreJitter, st.coreVary);
    gl.uniform1f(u.uCoreFade!, st.coreDenseFade);
    gl.uniform1f(u.uFresh!, st.freshTint);
    gl.uniform4f(u.uSwarm!, st.glowIntensity, st.edgeLow, st.edgeHigh, st.ink);
    gl.uniform1f(u.uWaterI!, st.waterIntensity);
    gl.uniform1f(u.uSurfaceLight!, st.surfaceLight);
    gl.uniform1f(u.uExposure!, st.exposure);
    gl.uniform1f(u.uMaxLight!, st.maxLight);
    gl.uniform1f(u.uAdapt!, look.adapt);
    gl.uniform1f(u.uPulse!, look.pulse);
    gl.uniform1f(u.uDither!, RENDER.dither);
    gl.uniform2f(u.uFlow!, look.flowStrength, look.flowSpeed);
    gl.uniform2f(u.uMotes!, 0.6 * st.particleCount * this.quality.particles, st.particleSpeed);
    this.effects(fx, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (const unit of [2, 1, 0]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.bindVertexArray(null);
  }

  private effects(fx: Effects, time: number): void {
    const gl = this.gl, u = this.uComp;
    this.ripple.fill(0);
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const r = fx.ripples[i];
      this.ripple[i * 4 + 2] = r ? (time - r.t0) / FX.rippleSeconds : 2;
      if (r) { this.ripple[i * 4] = r.x; this.ripple[i * 4 + 1] = r.y; this.ripple[i * 4 + 3] = r.k; }
    }
    gl.uniform4fv(u.uRipple!, this.ripple);
    this.glowAt.fill(0);
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const g = fx.glows[i];
      if (g) this.glowAt.set([g.x, g.y, time - g.t0, g.k], i * 4);
    }
    gl.uniform4fv(u.uGlowAt!, this.glowAt);
    gl.uniform4f(u.uTapT!, FX.tapRise[0], FX.tapRise[1], FX.tapFade[0], FX.tapFade[1]);
    gl.uniform4f(u.uTapR!, FX.tapRadius[0], FX.tapRadius[1], FX.tapSpread[0], FX.tapSpread[1]);
    gl.uniform1f(u.uTapLight!, FX.tapLight);
    gl.uniform1f(u.uWakeHead!, FX.wakeHeadRise);
    gl.uniform1f(u.uMarkK!, DEX.markPulse);
    gl.uniform4f(u.uRippleK!, FX.rippleSpeed, FX.rippleWidth, fx.distort ? FX.rippleDistort : 0, FX.rippleLight);
    gl.uniform1f(u.uRippleSeconds!, FX.rippleSeconds);
    for (let i = 0; i < MAX_WAKE; i++) {
      const w = fx.wake[i];
      this.wakeAge[i] = w ? (time - w.t0) / FX.wakeSeconds : 2;
      if (w) this.wake.set([w.x, w.y, w.dx, w.dy], i * 4);
    }
    gl.uniform4fv(u.uWake!, this.wake);
    gl.uniform1fv(u.uWakeAge!, this.wakeAge);
    gl.uniform4f(u.uWakeK!, FX.wakeRadius, FX.wakeLight, FX.wakePush, FX.wakePushRadius);
  }
}

/** Canvas 2D fallback: the same eased glow, drawn as large soft sprites so swarms still merge (7.2). */
class Canvas2DRenderer implements Renderer {
  kind = 'canvas2d';
  private view: GridView | null = null;
  private life: Life | null = null;
  private glow = new Float32Array(0);
  private sprites: HTMLCanvasElement[];
  private dpr = 1;
  private lastTime = -1;

  constructor(readonly canvas: HTMLCanvasElement, private g: CanvasRenderingContext2D) {
    this.sprites = [COLORS.newborn, COLORS.young, COLORS.mature, COLORS.elder, COLORS.afterglow].map((c) => this.sprite(hexToRgb(c)));
  }

  private sprite(rgb: [number, number, number]): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    const css = (a: number): string => `rgba(${(rgb[0] * 255) | 0},${(rgb[1] * 255) | 0},${(rgb[2] * 255) | 0},${a})`;
    grd.addColorStop(0, css(0.5)); grd.addColorStop(0.35, css(0.22)); grd.addColorStop(1, css(0));
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return c;
  }

  setQuality(): void { /* nothing to drop */ }
  resize(): void { this.dpr = this.canvas.width / Math.max(1, this.canvas.clientWidth || this.canvas.width); }
  setGrid(view: GridView): void {
    if (!this.view || this.view.cols !== view.cols || this.view.rows !== view.rows) this.glow = new Float32Array(view.cols * view.rows);
    this.view = view;
  }
  upload(life: Life): void { this.life = life; }

  draw(time: number, fx: Effects, look: Look): void {
    const g = this.g, v = this.view, life = this.life, st = look.style;
    const W = this.canvas.width, H = this.canvas.height;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.25, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, COLORS.seaSurface); grd.addColorStop(0.45, COLORS.seaMid); grd.addColorStop(1, COLORS.seaDeep);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    if (!v || !life || life.w !== v.cols || this.glow.length !== life.w * life.h) return;
    const kb = 1 - Math.exp(-dt / tau(st.birthTime)), kd = 1 - Math.exp(-dt / tau(st.decayTime));
    g.globalCompositeOperation = 'lighter';
    const s = this.dpr, size = v.cell * (st.densityRadius * 2 + 2) * s;
    for (let y = 0; y < v.rows; y++) for (let x = 0; x < v.cols; x++) {
      const i = y * v.cols + x;
      const alive = life.cells[i] === 1;
      const cur = this.glow[i]!;
      const a = life.age[i]!;
      const lit = 1 + (RENDER.elderGlow - 1) * smooth(RENDER.elderDimAges[0], RENDER.elderDimAges[1], a);
      const next = cur + ((alive ? lit : 0) - cur) * (alive ? kb : kd);
      this.glow[i] = next;
      if (next < 0.01) continue;
      const sp = this.sprites[!alive ? 4 : a < 2 ? 0 : a < 15 ? 1 : a < 150 ? 2 : 3]!;
      const [sx, sy] = toShown(x + 0.5, y + 0.5, time, look.flowStrength, look.flowSpeed);
      g.globalAlpha = Math.min(1, RENDER.fallbackAlpha * next * look.adapt);
      g.drawImage(sp, (v.offsetX + sx * v.cell) * s - size / 2, (v.offsetY + sy * v.cell) * s - size / 2, size, size);
    }
    for (const t of fx.glows) {
      const age = time - t.t0;
      const env = smooth(FX.tapRise[0], FX.tapRise[1], age) * (1 - smooth(FX.tapFade[0], FX.tapFade[1], age));
      if (env <= 0) continue;
      const rad = (FX.tapRadius[0] + (FX.tapRadius[1] - FX.tapRadius[0]) * smooth(FX.tapSpread[0], FX.tapSpread[1], age)) * 2 * s;
      const grad = g.createRadialGradient(t.x * s, t.y * s, 0, t.x * s, t.y * s, rad);
      grad.addColorStop(0, COLORS.newborn);
      grad.addColorStop(1, 'rgba(121,199,189,0)');
      g.globalAlpha = Math.min(1, env * t.k * FX.tapLight * 2);
      g.fillStyle = grad;
      g.fillRect(t.x * s - rad, t.y * s - rad, rad * 2, rad * 2);
    }
    g.lineWidth = 1.2 * s;
    for (const r of fx.ripples) {
      const a = (time - r.t0) / FX.rippleSeconds;
      if (a < 0 || a > 1) continue;
      g.globalAlpha = (1 - a) * (1 - a) * 0.25 * r.k;
      g.strokeStyle = COLORS.young;
      g.beginPath();
      g.arc(r.x * s, r.y * s, a * FX.rippleSeconds * FX.rippleSpeed * s, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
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
