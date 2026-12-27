import { COLORS, FX, RENDER } from '../../config';
import type { Effects } from '../effects';
import { compile, hexToRgb, uniforms, type Target, type Uniforms } from '../gl';
import { FULLSCREEN_VS } from '../shaders/common';
import { COMPOSITE_FS, MAX_RIPPLES, MAX_STREAKS, MAX_WAKE } from '../shaders/post';

/** Pass 4 (7.2): sea, motes, caustics, points and bloom; tone curve and dither. */
export class CompositePass {
  private prog: WebGLProgram;
  private u: Uniforms;
  private vao: WebGLVertexArrayObject;
  particleScale = 1;
  private ripple = new Float32Array(MAX_RIPPLES * 4);
  private wake = new Float32Array(MAX_WAKE * 4);
  private wakeAge = new Float32Array(MAX_WAKE);
  private streak = new Float32Array(MAX_STREAKS * 4);
  private streakP = new Float32Array(MAX_STREAKS);

  constructor(private gl: WebGL2RenderingContext) {
    this.prog = compile(gl, FULLSCREEN_VS, COMPOSITE_FS);
    this.u = uniforms(gl, this.prog, [
      'uPoints', 'uBloom', 'uRes', 'uTime', 'uAspect', 'uDeep', 'uSurface',
      'uBloomGain', 'uWaterLight', 'uCaustics', 'uDither', 'uExposure', 'uParticles', 'uCss',
      'uRipple', 'uRippleK', 'uRippleSeconds', 'uWake', 'uWakeAge', 'uWakeK', 'uStreak', 'uStreakP', 'uStreakLight',
    ]);
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('composite alloc failed');
    this.vao = vao;
  }

  draw(points: Target, bloom: Target, w: number, h: number, cssW: number, cssH: number, time: number, fx: Effects): void {
    const gl = this.gl, u = this.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, points.tex);
    gl.uniform1i(u.uPoints!, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloom.tex);
    gl.uniform1i(u.uBloom!, 1);
    gl.uniform2f(u.uRes!, w, h);
    gl.uniform1f(u.uTime!, time);
    gl.uniform1f(u.uAspect!, w / h);
    gl.uniform3fv(u.uDeep!, hexToRgb(COLORS.seaDeep));
    gl.uniform3fv(u.uSurface!, hexToRgb(COLORS.seaSurface));
    gl.uniform1f(u.uBloomGain!, RENDER.bloomGain);
    gl.uniform1f(u.uWaterLight!, RENDER.waterLight);
    gl.uniform1f(u.uCaustics!, RENDER.caustics);
    gl.uniform1f(u.uDither!, RENDER.dither);
    gl.uniform1f(u.uExposure!, RENDER.exposure);
    gl.uniform2f(u.uParticles!, RENDER.particles[0] * this.particleScale, RENDER.particles[1] * this.particleScale);
    gl.uniform2f(u.uCss!, cssW, cssH);
    this.effects(fx, time);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  private effects(fx: Effects, time: number): void {
    const gl = this.gl, u = this.u;
    this.ripple.fill(0);
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const r = fx.ripples[i];
      this.ripple[i * 4 + 2] = r ? (time - r.t0) / FX.rippleSeconds : 2;
      if (r) { this.ripple[i * 4] = r.x; this.ripple[i * 4 + 1] = r.y; }
    }
    gl.uniform4fv(u.uRipple!, this.ripple);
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
    for (let i = 0; i < MAX_STREAKS; i++) {
      const s = fx.streaks[i];
      this.streakP[i] = s ? s.p : -1;
      if (s) this.streak.set([s.x0, s.y0, s.x1, s.y1], i * 4);
    }
    gl.uniform4fv(u.uStreak!, this.streak);
    gl.uniform1fv(u.uStreakP!, this.streakP);
    gl.uniform1f(u.uStreakLight!, FX.tideLight);
  }

  dispose(): void {
    this.gl.deleteProgram(this.prog);
    this.gl.deleteVertexArray(this.vao);
  }
}
