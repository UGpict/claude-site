import { COLORS, RENDER } from '../../config';
import { compile, hexToRgb, uniforms, type Target, type Uniforms } from '../gl';
import { POINTS_FS, POINTS_VS } from '../shaders/points';

export interface GridView {
  cols: number;
  rows: number;
  cell: number;    // css px
  offsetX: number; // css px
  offsetY: number;
  cssW: number;
  cssH: number;
}

/** Pass 2 (7.2): one soft sprite per visible cell, added into a half-resolution target. */
export class PointsPass {
  private prog: WebGLProgram;
  private u: Uniforms;
  private vao: WebGLVertexArrayObject;
  private buf: WebGLBuffer;

  constructor(private gl: WebGL2RenderingContext) {
    this.prog = compile(gl, POINTS_VS, POINTS_FS);
    this.u = uniforms(gl, this.prog, [
      'uState', 'uGrid', 'uView', 'uOffset', 'uCell', 'uPhase', 'uGenPeriod', 'uBirth', 'uDeath', 'uJitter',
      'uRadius', 'uGain', 'uAfterGain', 'uAfterglow', 'uSharp',
      'uNewborn', 'uYoung', 'uMature', 'uElder', 'uAgeKnots0', 'uAgeKnots1', 'uPulse',
    ]);
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    if (!vao || !buf) throw new Error('points alloc failed');
    this.vao = vao; this.buf = buf;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'aCorner');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  draw(target: Target, state: WebGLTexture, v: GridView, phase: number, genPeriod: number, pulse: number): void {
    const gl = this.gl, u = this.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
    gl.viewport(0, 0, target.w, target.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state);
    gl.uniform1i(u.uState!, 0);
    gl.uniform2i(u.uGrid!, v.cols, v.rows);
    gl.uniform2f(u.uView!, v.cssW, v.cssH);
    gl.uniform2f(u.uOffset!, v.offsetX, v.offsetY);
    gl.uniform1f(u.uCell!, v.cell);
    gl.uniform1f(u.uPhase!, phase);
    gl.uniform1f(u.uGenPeriod!, genPeriod);
    gl.uniform1f(u.uBirth!, RENDER.birthSeconds);
    gl.uniform1f(u.uDeath!, RENDER.deathSeconds);
    gl.uniform1f(u.uJitter!, RENDER.jitter);
    gl.uniform1f(u.uRadius!, RENDER.spriteRadius);
    gl.uniform1f(u.uGain!, RENDER.pointGain);
    gl.uniform1f(u.uAfterGain!, RENDER.afterglowGain);
    gl.uniform1f(u.uSharp!, RENDER.coreSharpness);
    gl.uniform1f(u.uPulse!, pulse);
    gl.uniform3fv(u.uAfterglow!, hexToRgb(COLORS.afterglow));
    gl.uniform3fv(u.uNewborn!, hexToRgb(COLORS.newborn));
    gl.uniform3fv(u.uYoung!, hexToRgb(COLORS.young));
    gl.uniform3fv(u.uMature!, hexToRgb(COLORS.mature));
    gl.uniform3fv(u.uElder!, hexToRgb(COLORS.elder));
    const k = COLORS.ageKnots;
    gl.uniform4f(u.uAgeKnots0!, k[0], k[1], k[2], k[3]);
    gl.uniform2f(u.uAgeKnots1!, k[4], k[5]);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, v.cols * v.rows);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  dispose(): void {
    this.gl.deleteProgram(this.prog);
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.buf);
  }
}
